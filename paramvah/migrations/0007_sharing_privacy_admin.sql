-- Foundation part 3: share links, data deletion, platform admin, keep-alive.
-- Safe to run more than once.

-- ---------------------------------------------------------------- 1. a user's account never takes workspace data with it
-- Before: rows remembered who created them with "on delete cascade", so deleting a team member's account
-- would have tried to delete the documents they made. Now the link is simply cleared.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass::text as tbl, c.conname, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
      and c.connamespace = 'public'::regnamespace
      and a.attname in ('owner_id', 'created_by')
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s alter column %I drop not null', r.tbl, r.col);
    execute format('alter table %s add constraint %I foreign key (%I) references auth.users on delete set null', r.tbl, r.conname, r.col);
  end loop;
end $$;

-- The documents guard compared owner_id; clearing it (account deleted) must be allowed, and so must
-- deleting a whole workspace through delete_workspace() below.
create or replace function public.protect_documents() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if current_setting('app.deleting_org', true) = old.org_id::text then return old; end if;
    raise exception 'Issued documents cannot be deleted. Cancel or revise them instead.';
  end if;
  if new.snapshot is distinct from old.snapshot or new.doc_no <> old.doc_no or new.seq <> old.seq
     or new.fy <> old.fy or new.doc_type <> old.doc_type or new.grand_total <> old.grand_total
     or new.doc_date <> old.doc_date or (new.owner_id is distinct from old.owner_id and new.owner_id is not null) then
    raise exception 'An issued document cannot be edited. Revise it instead.';
  end if;
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'A cancelled document cannot be reopened.';
  end if;
  if old.pdf_path is not null and new.pdf_path is distinct from old.pdf_path then
    raise exception 'The PDF of an issued document cannot be replaced.';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- 2. suspended workspaces (set by the platform admin)
alter table public.organizations add column if not exists suspended_at timestamptz;
alter table public.organizations add column if not exists suspended_reason text;

-- A suspended workspace's data is closed to its members (every policy goes through these helpers).
create or replace function public.role_in(p_org uuid) returns text
language sql stable security definer set search_path = public as $$
  select m.role from public.memberships m join public.organizations o on o.id = m.org_id
  where m.org_id = p_org and m.user_id = auth.uid() and o.suspended_at is null;
$$;
create or replace function public.has_role(p_org uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.role_in(p_org) = any(p_roles), false);
$$;
create or replace function public.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.role_in(p_org) is not null;
$$;

-- Members can still see their workspace's name and that it is suspended.
drop policy if exists member_read on public.organizations;
create policy member_read on public.organizations for select to authenticated
  using (exists (select 1 from public.memberships m where m.org_id = organizations.id and m.user_id = auth.uid()));

-- ---------------------------------------------------------------- 3. share links
create table if not exists public.share_links (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations on delete cascade,
  document_id    uuid not null references public.documents on delete cascade,
  token_hash     text not null unique,
  created_by     uuid default auth.uid() references auth.users on delete set null,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  revoked_at     timestamptz,
  views          int not null default 0,
  last_viewed_at timestamptz
);
create index if not exists share_links_doc on public.share_links(document_id);
alter table public.share_links enable row level security;
drop policy if exists member_read on public.share_links;
create policy member_read on public.share_links for select to authenticated using (public.is_member(org_id));
revoke all on public.share_links from anon, authenticated;
grant select on public.share_links to authenticated;

-- Makes a link; returns the secret part of it once (only its hash is stored).
create or replace function public.create_share_link(p_doc uuid, p_days int) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare d record; v_token text;
begin
  select id, org_id, doc_no into d from public.documents where id = p_doc;
  if not found or not public.is_member(d.org_id) then raise exception 'Document not found.'; end if;
  if p_days is null or p_days < 1 or p_days > 180 then raise exception 'Choose how long the link should work (1 to 180 days).'; end if;
  if (select count(*) from public.share_links where document_id = p_doc and revoked_at is null and expires_at > now()) >= 10 then
    raise exception 'This document already has 10 active links. Turn some off first.';
  end if;
  v_token := translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_');
  insert into public.share_links(org_id, document_id, token_hash, expires_at)
    values (d.org_id, p_doc, encode(digest(v_token, 'sha256'), 'hex'), now() + make_interval(days => p_days));
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details)
    values (d.org_id, auth.uid(), 'document.share', 'documents', p_doc::text, jsonb_build_object('days', p_days));
  return v_token;
end $$;

create or replace function public.revoke_share_link(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l record;
begin
  select * into l from public.share_links where id = p_id;
  if not found or not public.is_member(l.org_id) then raise exception 'Link not found.'; end if;
  update public.share_links set revoked_at = coalesce(revoked_at, now()) where id = p_id;
end $$;

-- Used only by the server (secret key): looks a link up by its hash, optionally counting a view.
create or replace function public.open_share_link(p_token_hash text, p_count boolean default true)
returns table (link_id uuid, document_id uuid, org_id uuid, status text, expires_at timestamptz, suspended boolean)
language plpgsql security definer set search_path = public as $$
declare l record;
begin
  select s.*, o.suspended_at is not null as susp into l
  from public.share_links s join public.organizations o on o.id = s.org_id where s.token_hash = p_token_hash;
  if not found then return query select null::uuid, null::uuid, null::uuid, 'invalid'::text, null::timestamptz, false; return; end if;
  if l.revoked_at is not null then return query select l.id, null::uuid, null::uuid, 'revoked'::text, l.expires_at, l.susp; return; end if;
  if l.expires_at < now() then return query select l.id, null::uuid, null::uuid, 'expired'::text, l.expires_at, l.susp; return; end if;
  if l.susp then return query select l.id, null::uuid, null::uuid, 'unavailable'::text, l.expires_at, true; return; end if;
  if p_count then update public.share_links set views = views + 1, last_viewed_at = now() where id = l.id; end if;
  return query select l.id, l.document_id, l.org_id, 'valid'::text, l.expires_at, false;
end $$;

-- ---------------------------------------------------------------- 4. deleting a workspace (owner only)
-- Returns the stored file paths so the server can remove the files too.
create or replace function public.delete_workspace(p_org uuid, p_confirm text) returns text[]
language plpgsql security definer set search_path = public as $$
declare o record; v_paths text[];
begin
  perform public.require_role(p_org, array['owner'], 'delete the workspace');
  select * into o from public.organizations where id = p_org for update;
  if coalesce(trim(p_confirm), '') <> trim(o.name) then raise exception 'Type the workspace name exactly to confirm.'; end if;
  select array_agg(distinct p) into v_paths from (
    select pdf_path as p from public.documents where org_id = p_org and pdf_path is not null
    union select file_path from public.letterheads where org_id = p_org and file_path is not null
    union select value->>'logoPath' from public.settings where org_id = p_org and section = 'appearance' and coalesce(value->>'logoPath', '') <> ''
  ) x;
  perform set_config('app.deleting_org', p_org::text, true);
  delete from public.payments where org_id = p_org;
  delete from public.share_links where org_id = p_org;
  delete from public.documents where org_id = p_org;
  delete from public.organizations where id = p_org;   -- everything else goes with it
  perform set_config('app.deleting_org', '', true);
  return coalesce(v_paths, '{}');
end $$;

-- ---------------------------------------------------------------- 5. platform admin (you, as the app's operator)
create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'workspaces', (select count(*) from public.organizations),
    'suspended', (select count(*) from public.organizations where suspended_at is not null),
    'users', (select count(*) from auth.users),
    'usersLast30', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'documents', (select count(*) from public.documents),
    'documentsLast30', (select count(*) from public.documents where created_at > now() - interval '30 days'),
    'invoicedLast30', (select coalesce(sum(grand_total), 0) from public.documents where doc_type = 'invoice' and status not in ('cancelled','superseded') and created_at > now() - interval '30 days'),
    'shareViewsLast30', (select coalesce(sum(views), 0) from public.share_links where last_viewed_at > now() - interval '30 days'),
    'storageBytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where bucket_id = 'files'),
    'signupsByWeek', (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'count', n) order by w), '[]'::jsonb) from (
        select to_char(date_trunc('week', created_at), 'YYYY-MM-DD') w, count(*) n from auth.users
        where created_at > now() - interval '12 weeks' group by 1) s)
  );
end $$;

create or replace function public.admin_workspaces()
returns table (id uuid, name text, created_at timestamptz, owner_email text, members bigint, documents bigint,
               last_document_at timestamptz, invoiced numeric, suspended_at timestamptz, suspended_reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  return query
  select o.id, o.name, o.created_at,
    (select u.email::text from public.memberships m join auth.users u on u.id = m.user_id where m.org_id = o.id and m.role = 'owner' limit 1),
    (select count(*) from public.memberships m where m.org_id = o.id),
    (select count(*) from public.documents d where d.org_id = o.id),
    (select max(d.created_at) from public.documents d where d.org_id = o.id),
    (select coalesce(sum(d.grand_total), 0) from public.documents d where d.org_id = o.id and d.doc_type = 'invoice' and d.status not in ('cancelled','superseded')),
    o.suspended_at, o.suspended_reason
  from public.organizations o
  order by o.created_at desc;
end $$;

create or replace function public.admin_set_suspended(p_org uuid, p_suspend boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  if p_suspend and coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason; the workspace''s members will see it.'; end if;
  update public.organizations set suspended_at = case when p_suspend then now() else null end,
         suspended_reason = case when p_suspend then left(trim(p_reason), 300) else null end
  where id = p_org;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details)
    values (p_org, auth.uid(), case when p_suspend then 'admin.suspend' else 'admin.unsuspend' end, 'organizations', p_org::text, jsonb_build_object('reason', p_reason));
end $$;

-- ---------------------------------------------------------------- 6. keep-alive for the free plan
create or replace function public.ping() returns timestamptz
language sql stable security definer set search_path = public as $$
  select now() where (select count(*) from public.organizations) >= 0;
$$;

-- ---------------------------------------------------------------- permissions on functions
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.invite_info(text) to anon;
grant execute on function public.ping() to anon;
-- Only the server (secret key) may open share links.
revoke execute on function public.open_share_link(text, boolean) from authenticated;
grant execute on function public.open_share_link(text, boolean) to service_role;
