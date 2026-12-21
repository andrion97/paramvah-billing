-- Foundation part 1: workspaces (companies), team roles and invites.
-- Run in Supabase → SQL Editor after 0004. Safe to run again.
--
-- What changes:
--   • Every record now belongs to a WORKSPACE (organizations.id), not to one user.
--   • People join a workspace with a role: owner, admin, accountant or sales.
--   • Existing data is moved into a new workspace per existing user (your Paramvah data → "Paramvah Constructions").
--   • Important actions go through functions that check the caller's role.
--
-- Roles at a glance:
--   owner       everything, incl. team & workspace settings
--   admin       everything except changing/removing the owner
--   accountant  invoices, payments, cancel/revise, customers & items (no settings, no team)
--   sales       customers & items, drafts, quotations (no invoices, payments, settings or team)

set client_min_messages = warning;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables
create table if not exists public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 120),
  created_by uuid not null default auth.uid() references auth.users on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  org_id     uuid not null references public.organizations on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  role       text not null check (role in ('owner','admin','accountant','sales')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists memberships_user on public.memberships(user_id);

create table if not exists public.invites (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations on delete cascade,
  email       text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        text not null check (role in ('admin','accountant','sales')),
  token_hash  text not null unique,
  invited_by  uuid not null default auth.uid() references auth.users on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users on delete set null,
  revoked_at  timestamptz
);
create index if not exists invites_org on public.invites(org_id, created_at desc);

-- ---------------------------------------------------------------- role helpers
create or replace function public.role_in(p_org uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.memberships where org_id = p_org and user_id = auth.uid();
$$;
create or replace function public.has_role(p_org uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.memberships where org_id = p_org and user_id = auth.uid()) = any(p_roles), false);
$$;
create or replace function public.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships where org_id = p_org and user_id = auth.uid());
$$;
create or replace function public.require_role(p_org uuid, p_roles text[], p_what text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if not public.has_role(p_org, p_roles) then
    raise exception 'Your role in this workspace doesn''t allow you to %.', p_what using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------- org_id everywhere + move existing data
do $$ declare t text; begin
  foreach t in array array['settings','letterheads','layouts','counters','customers','items','documents','drafts','payments','audit_log'] loop
    execute format('alter table public.%I add column if not exists org_id uuid references public.organizations on delete cascade', t);
  end loop;
end $$;

do $$
declare u uuid; o uuid; nm text;
begin
  for u in
    select distinct owner_id from (
      select owner_id from public.settings where org_id is null union
      select owner_id from public.letterheads where org_id is null union
      select owner_id from public.layouts where org_id is null union
      select owner_id from public.counters where org_id is null union
      select owner_id from public.customers where org_id is null union
      select owner_id from public.items where org_id is null union
      select owner_id from public.documents where org_id is null union
      select owner_id from public.drafts where org_id is null union
      select owner_id from public.payments where org_id is null union
      select owner_id from public.audit_log where org_id is null
    ) x where owner_id is not null
  loop
    select nullif(trim(coalesce(value->>'tradeName', value->>'legalName')), '') into nm
      from public.settings where owner_id = u and section = 'business';
    insert into public.organizations(name, created_by) values (coalesce(nm, 'My business'), u) returning id into o;
    insert into public.memberships(org_id, user_id, role) values (o, u, 'owner');
    update public.settings    set org_id = o where owner_id = u and org_id is null;
    update public.letterheads set org_id = o where owner_id = u and org_id is null;
    update public.layouts     set org_id = o where owner_id = u and org_id is null;
    update public.counters    set org_id = o where owner_id = u and org_id is null;
    update public.customers   set org_id = o where owner_id = u and org_id is null;
    update public.items       set org_id = o where owner_id = u and org_id is null;
    -- documents have a trigger that blocks edits; org_id is not a protected column, so this is allowed
    update public.documents   set org_id = o where owner_id = u and org_id is null;
    update public.drafts      set org_id = o where owner_id = u and org_id is null;
    update public.payments    set org_id = o where owner_id = u and org_id is null;
    update public.audit_log   set org_id = o where owner_id = u and org_id is null;
  end loop;
end $$;

do $$ declare t text; begin
  foreach t in array array['settings','letterheads','layouts','counters','customers','items','documents','drafts','payments','audit_log'] loop
    execute format('alter table public.%I alter column org_id set not null', t);
    execute format('create index if not exists %I on public.%I(org_id)', t || '_org', t);
  end loop;
end $$;

-- keys were per user; they are now per workspace
alter table public.settings drop constraint if exists settings_pkey;
alter table public.settings add primary key (org_id, section);
alter table public.counters drop constraint if exists counters_pkey;
alter table public.counters add primary key (org_id, doc_type, fy);
alter table public.letterheads drop constraint if exists letterheads_owner_id_version_key;
alter table public.letterheads drop constraint if exists letterheads_org_version;
alter table public.letterheads add constraint letterheads_org_version unique (org_id, version);
drop index if exists public.letterheads_one_active;
create unique index if not exists letterheads_org_one_active on public.letterheads(org_id) where is_active;
alter table public.layouts drop constraint if exists layouts_owner_id_doc_type_version_key;
alter table public.layouts drop constraint if exists layouts_org_type_version;
alter table public.layouts add constraint layouts_org_type_version unique (org_id, doc_type, version);
drop index if exists public.layouts_one_active;
create unique index if not exists layouts_org_one_active on public.layouts(org_id, doc_type) where is_active;
alter table public.documents drop constraint if exists documents_owner_id_doc_type_fy_seq_revision_key;
alter table public.documents drop constraint if exists documents_owner_id_doc_no_key;
alter table public.documents drop constraint if exists documents_org_seq;
alter table public.documents drop constraint if exists documents_org_no;
alter table public.documents add constraint documents_org_seq unique (org_id, doc_type, fy, seq, revision);
alter table public.documents add constraint documents_org_no unique (org_id, doc_no);
create index if not exists documents_org_recent on public.documents(org_id, created_at desc);

-- letterheads made by the built-in letterhead builder
alter table public.letterheads drop constraint if exists letterheads_source_type_check;
alter table public.letterheads add constraint letterheads_source_type_check check (source_type in ('pdf','images','builder'));

-- a workspace can't lose its organisation-wide data by a user being deleted
alter table public.documents alter column owner_id drop not null;

-- ---------------------------------------------------------------- row level security (by workspace & role)
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.invites enable row level security;

do $$ declare t text; p record; begin
  foreach t in array array['settings','letterheads','layouts','counters','customers','items','documents','drafts','payments','audit_log','organizations','memberships','invites'] loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;
  end loop;
end $$;

-- everyone in a workspace can read its records (audit log: owner/admin only)
do $$ declare t text; begin
  foreach t in array array['settings','letterheads','layouts','counters','customers','items','documents','drafts','payments'] loop
    execute format('create policy member_read on public.%I for select to authenticated using (public.is_member(org_id))', t);
  end loop;
end $$;
create policy admin_read on public.audit_log for select to authenticated using (public.has_role(org_id, array['owner','admin']));
create policy member_write on public.audit_log for insert to authenticated with check (public.is_member(org_id) and owner_id = auth.uid());

-- workspace setup: owner/admin
do $$ declare t text; begin
  foreach t in array array['settings','letterheads','layouts'] loop
    execute format('create policy admin_insert on public.%I for insert to authenticated with check (public.has_role(org_id, array[''owner'',''admin'']))', t);
    execute format('create policy admin_update on public.%I for update to authenticated using (public.has_role(org_id, array[''owner'',''admin''])) with check (public.has_role(org_id, array[''owner'',''admin'']))', t);
  end loop;
end $$;
create policy numbering_insert on public.counters for insert to authenticated with check (public.has_role(org_id, array['owner','admin']));
create policy numbering_update on public.counters for update to authenticated using (public.has_role(org_id, array['owner','admin'])) with check (public.has_role(org_id, array['owner','admin']));

-- customers & items: every role
do $$ declare t text; begin
  foreach t in array array['customers','items'] loop
    execute format('create policy team_insert on public.%I for insert to authenticated with check (public.is_member(org_id))', t);
    execute format('create policy team_update on public.%I for update to authenticated using (public.is_member(org_id)) with check (public.is_member(org_id))', t);
  end loop;
end $$;

-- drafts: every role
create policy team_insert on public.drafts for insert to authenticated with check (public.is_member(org_id));
create policy team_update on public.drafts for update to authenticated using (public.is_member(org_id)) with check (public.is_member(org_id));
create policy team_delete on public.drafts for delete to authenticated using (public.is_member(org_id));

-- documents & payments: only through the functions below
revoke insert, update, delete on public.documents, public.payments from authenticated;

-- organizations / memberships / invites
create policy member_read on public.organizations for select to authenticated using (public.is_member(id));
create policy admin_update on public.organizations for update to authenticated using (public.has_role(id, array['owner','admin'])) with check (public.has_role(id, array['owner','admin']));
create policy member_read on public.memberships for select to authenticated using (user_id = auth.uid() or public.is_member(org_id));
create policy admin_read on public.invites for select to authenticated using (public.has_role(org_id, array['owner','admin']));
revoke insert, delete on public.organizations from authenticated;
revoke insert, update, delete on public.memberships, public.invites from authenticated;
revoke update on public.organizations from authenticated;
grant select on public.organizations, public.memberships, public.invites to authenticated;
grant update (name) on public.organizations to authenticated;   -- only the name can be edited directly
revoke all on public.organizations, public.memberships, public.invites from anon;

-- ---------------------------------------------------------------- storage: files live under <workspace id>/…
create or replace function public.can_use_folder(p_folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    p_folder = auth.uid()::text                                                   -- your own old files
    or exists (select 1 from public.memberships m where m.org_id::text = p_folder and m.user_id = auth.uid())
    or exists (                                                                     -- files uploaded before workspaces by someone in your workspace
      select 1 from public.memberships a join public.memberships b on a.org_id = b.org_id
      where a.user_id = auth.uid() and b.user_id::text = p_folder)
  );
$$;
drop policy if exists "own files read" on storage.objects;
drop policy if exists "own files write" on storage.objects;
drop policy if exists "workspace files read" on storage.objects;
drop policy if exists "workspace files write" on storage.objects;
create policy "workspace files read" on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.can_use_folder((storage.foldername(name))[1]));
create policy "workspace files write" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and exists (select 1 from public.memberships m
    where m.org_id::text = (storage.foldername(name))[1] and m.user_id = auth.uid()));

-- ---------------------------------------------------------------- workspace & team functions
create or replace function public.create_workspace(p_name text, p_settings jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare o uuid; k text;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Enter your business name.'; end if;
  if (select count(*) from public.memberships where user_id = auth.uid() and role = 'owner') >= 5 then
    raise exception 'You can own up to 5 workspaces.';
  end if;
  insert into public.organizations(name, created_by) values (left(trim(p_name), 120), auth.uid()) returning id into o;
  insert into public.memberships(org_id, user_id, role) values (o, auth.uid(), 'owner');
  for k in select jsonb_object_keys(coalesce(p_settings, '{}'::jsonb)) loop
    if k in ('business','bank','gst','numbering','terms','appearance') then
      insert into public.settings(org_id, owner_id, section, value) values (o, auth.uid(), k, p_settings->k);
    end if;
  end loop;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id) values (o, auth.uid(), 'workspace.create', 'organizations', o::text);
  return o;
end $$;

create or replace function public.workspace_members(p_org uuid)
returns table (user_id uuid, email text, role text, joined_at timestamptz, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member(p_org) then raise exception 'Workspace not found.'; end if;
  return query select m.user_id, u.email::text, m.role, m.created_at, m.user_id = auth.uid()
    from public.memberships m join auth.users u on u.id = m.user_id
    where m.org_id = p_org order by case m.role when 'owner' then 0 when 'admin' then 1 when 'accountant' then 2 else 3 end, u.email;
end $$;

-- Returns the invite TOKEN once (only its hash is stored). Share the link it makes.
create or replace function public.create_invite(p_org uuid, p_email text, p_role text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_token text; v_email text := lower(trim(p_email));
begin
  perform public.require_role(p_org, array['owner','admin'], 'invite people');
  if p_role not in ('admin','accountant','sales') then raise exception 'Choose a role.'; end if;
  if p_role = 'admin' and public.role_in(p_org) <> 'owner' then raise exception 'Only the owner can invite admins.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  if exists (select 1 from public.memberships m join auth.users u on u.id = m.user_id where m.org_id = p_org and lower(u.email) = v_email) then
    raise exception '% is already in this workspace.', v_email;
  end if;
  if (select count(*) from public.invites where org_id = p_org and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Too many invites today. Try again tomorrow.';
  end if;
  update public.invites set revoked_at = now() where org_id = p_org and lower(email) = v_email and accepted_at is null and revoked_at is null;
  v_token := encode(gen_random_bytes(24), 'hex');
  insert into public.invites(org_id, email, role, token_hash) values (p_org, v_email, p_role, encode(digest(v_token, 'sha256'), 'hex'));
  insert into public.audit_log(org_id, owner_id, action, entity, details) values (p_org, auth.uid(), 'team.invite', 'invites', jsonb_build_object('email', v_email, 'role', p_role));
  return v_token;
end $$;

create or replace function public.revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select org_id into v_org from public.invites where id = p_invite;
  if v_org is null then raise exception 'Invite not found.'; end if;
  perform public.require_role(v_org, array['owner','admin'], 'manage invites');
  update public.invites set revoked_at = now() where id = p_invite and accepted_at is null;
end $$;

-- What an invite link is for (shown before signing in). Reveals only the workspace name and role.
create or replace function public.invite_info(p_token text)
returns table (workspace text, role text, email text, status text)
language plpgsql stable security definer set search_path = public, extensions as $$
declare i record;
begin
  select v.*, o.name as org_name into i from public.invites v join public.organizations o on o.id = v.org_id
    where v.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if not found then return query select null::text, null::text, null::text, 'invalid'::text; return; end if;
  return query select i.org_name, i.role,
    regexp_replace(i.email, '^(.).*(@.*)$', '\1•••\2'),
    case when i.accepted_at is not null then 'used' when i.revoked_at is not null then 'revoked' when i.expires_at < now() then 'expired' else 'valid' end;
end $$;

create or replace function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare i record; v_email text;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  select * into i from public.invites where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') for update;
  if not found or i.revoked_at is not null then raise exception 'This invite link is not valid. Ask for a new one.'; end if;
  if i.accepted_at is not null then raise exception 'This invite has already been used.'; end if;
  if i.expires_at < now() then raise exception 'This invite has expired. Ask for a new one.'; end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is distinct from lower(i.email) then
    raise exception 'This invite is for a different email address. Sign in with the invited email.';
  end if;
  insert into public.memberships(org_id, user_id, role) values (i.org_id, auth.uid(), i.role) on conflict (org_id, user_id) do nothing;
  update public.invites set accepted_at = now(), accepted_by = auth.uid() where id = i.id;
  insert into public.audit_log(org_id, owner_id, action, entity, details) values (i.org_id, auth.uid(), 'team.join', 'memberships', jsonb_build_object('role', i.role));
  return i.org_id;
end $$;

create or replace function public.change_member_role(p_org uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; mine text := public.role_in(p_org);
begin
  if mine not in ('owner','admin') then raise exception 'Only the owner or an admin can change roles.'; end if;
  if p_role not in ('admin','accountant','sales') then raise exception 'Choose admin, accountant or sales.'; end if;
  select role into cur from public.memberships where org_id = p_org and user_id = p_user for update;
  if cur is null then raise exception 'Member not found.'; end if;
  if cur = 'owner' then raise exception 'The owner''s role can''t be changed.'; end if;
  if mine = 'admin' and (cur = 'admin' or p_role = 'admin') then raise exception 'Only the owner can add or change admins.'; end if;
  update public.memberships set role = p_role where org_id = p_org and user_id = p_user;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (p_org, auth.uid(), 'team.role', 'memberships', p_user::text, jsonb_build_object('role', p_role));
end $$;

create or replace function public.remove_member(p_org uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare cur text; mine text := public.role_in(p_org);
begin
  select role into cur from public.memberships where org_id = p_org and user_id = p_user for update;
  if cur is null then raise exception 'Member not found.'; end if;
  if cur = 'owner' then raise exception 'The owner can''t be removed.'; end if;
  if p_user <> auth.uid() then   -- leaving yourself is always allowed (except the owner)
    if mine not in ('owner','admin') then raise exception 'Only the owner or an admin can remove people.'; end if;
    if mine = 'admin' and cur = 'admin' then raise exception 'Only the owner can remove an admin.'; end if;
  end if;
  delete from public.memberships where org_id = p_org and user_id = p_user;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id) values (p_org, auth.uid(), 'team.remove', 'memberships', p_user::text);
end $$;

-- ---------------------------------------------------------------- document functions, now per workspace
drop function if exists public.next_number(text, text);
drop function if exists public.set_next_number(text, text, int);
drop function if exists public.save_layout(text, jsonb);
drop function if exists public.issue_document(text, date, jsonb, uuid, text, numeric, numeric, numeric, jsonb, uuid, int, uuid, uuid, uuid);

create or replace function public.next_number(p_org uuid, p_doc_type text, p_fy text) returns int
language sql stable security invoker as $$
  select greatest(
    coalesce((select last_number from public.counters where org_id = p_org and doc_type = p_doc_type and fy = p_fy), 0),
    coalesce((select max(seq) from public.documents where org_id = p_org and doc_type = p_doc_type and fy = p_fy), 0)) + 1;
$$;

create or replace function public.set_next_number(p_org uuid, p_doc_type text, p_fy text, p_next int) returns int
language plpgsql security definer set search_path = public as $$
declare cur int; used int;
begin
  perform public.require_role(p_org, array['owner','admin'], 'change numbering');
  if p_next is null or p_next < 1 or p_next > 9999999 then raise exception 'Enter a whole number of 1 or more.'; end if;
  insert into public.counters(org_id, owner_id, doc_type, fy, last_number) values (p_org, auth.uid(), p_doc_type, p_fy, 0) on conflict do nothing;
  select last_number into cur from public.counters where org_id = p_org and doc_type = p_doc_type and fy = p_fy for update;
  select coalesce(max(seq), 0) into used from public.documents where org_id = p_org and doc_type = p_doc_type and fy = p_fy;
  if p_next <= greatest(cur, used) then
    raise exception 'Number % is already used. The next number must be % or higher.', greatest(cur, used), greatest(cur, used) + 1;
  end if;
  update public.counters set last_number = p_next - 1 where org_id = p_org and doc_type = p_doc_type and fy = p_fy;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details)
    values (p_org, auth.uid(), 'counter.set', 'counters', p_doc_type || '|' || p_fy, jsonb_build_object('next', p_next));
  return p_next;
end $$;

create or replace function public.activate_letterhead(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select org_id into v_org from public.letterheads where id = p_id;
  if v_org is null then raise exception 'Letterhead not found.'; end if;
  perform public.require_role(v_org, array['owner','admin'], 'change the letterhead');
  update public.letterheads set is_active = false where org_id = v_org and is_active and id <> p_id;
  update public.letterheads set is_active = true where id = p_id;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id) values (v_org, auth.uid(), 'letterhead.activate', 'letterheads', p_id::text);
end $$;

create or replace function public.save_layout(p_org uuid, p_doc_type text, p_data jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  perform public.require_role(p_org, array['owner','admin'], 'change layouts');
  if p_doc_type not in ('quotation','invoice') then raise exception 'Unknown document type.'; end if;
  if p_data is null or jsonb_typeof(p_data->'columns') <> 'array' or jsonb_array_length(p_data->'columns') = 0 then raise exception 'A layout needs at least one column.'; end if;
  if jsonb_array_length(p_data->'columns') > 16 then raise exception 'At most 16 columns fit on a page.'; end if;
  if coalesce(p_data->>'totalsColumn', '') = '' then raise exception 'Choose which column feeds the totals.'; end if;
  if pg_column_size(p_data) > 200000 then raise exception 'Layout is too large.'; end if;
  perform pg_advisory_xact_lock(hashtext(p_org::text || ':layout:' || p_doc_type));
  select coalesce(max(version), 0) + 1 into v from public.layouts where org_id = p_org and doc_type = p_doc_type;
  update public.layouts set is_active = false where org_id = p_org and doc_type = p_doc_type and is_active;
  insert into public.layouts(org_id, owner_id, doc_type, version, data, is_active) values (p_org, auth.uid(), p_doc_type, v, p_data || jsonb_build_object('version', v), true);
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (p_org, auth.uid(), 'layout.save', 'layouts', p_doc_type, jsonb_build_object('version', v));
  return v;
end $$;

create or replace function public.issue_document(
  p_org uuid, p_doc_type text, p_doc_date date, p_series jsonb, p_customer_id uuid, p_customer_name text,
  p_subtotal numeric, p_tax_total numeric, p_grand_total numeric, p_snapshot jsonb, p_letterhead_id uuid,
  p_layout_version int, p_draft_id uuid, p_source_doc_id uuid default null, p_revision_of uuid default null
) returns table (id uuid, doc_no text, seq int, fy text)
language plpgsql security definer set search_path = public as $$
declare
  v_fy text := public.fy_label(p_doc_date);
  v_prefix text := coalesce(p_series->>'prefix', '');
  v_pattern text := coalesce(p_series->>'pattern', '{PREFIX}/{FY}/{SEQ}');
  v_pad int := greatest(1, least(8, coalesce((p_series->>'padding')::int, 4)));
  v_last int; v_used int; v_seq int; v_no text; v_id uuid; v_src record; v_old record;
begin
  if p_doc_type = 'invoice' then perform public.require_role(p_org, array['owner','admin','accountant'], 'issue invoices');
  else perform public.require_role(p_org, array['owner','admin','accountant','sales'], 'issue quotations'); end if;
  if p_doc_type not in ('quotation','invoice') then raise exception 'Unknown document type.'; end if;
  if p_doc_date is null then raise exception 'The document needs a date.'; end if;
  if v_prefix !~ '^[A-Za-z0-9]{0,8}$' or position('{SEQ}' in v_pattern) = 0 then raise exception 'Invalid number format. Check Settings → Numbering.'; end if;
  if coalesce(trim(p_customer_name), '') = '' then raise exception 'Choose or enter a customer.'; end if;
  if p_grand_total is null or p_grand_total < 0 then raise exception 'The total is not valid.'; end if;
  if p_snapshot is null or p_snapshot->>'schema' is null then raise exception 'Document data is missing.'; end if;
  if p_customer_id is not null and not exists (select 1 from public.customers c where c.id = p_customer_id and c.org_id = p_org) then raise exception 'Customer not found.'; end if;
  if p_letterhead_id is not null and not exists (select 1 from public.letterheads l where l.id = p_letterhead_id and l.org_id = p_org) then raise exception 'Letterhead not found.'; end if;

  if p_source_doc_id is not null then
    if p_doc_type <> 'invoice' then raise exception 'Only an invoice can be made from a quotation.'; end if;
    select d.doc_type, d.status, d.doc_no into v_src from public.documents d where d.id = p_source_doc_id and d.org_id = p_org for update;
    if not found or v_src.doc_type <> 'quotation' then raise exception 'The quotation to convert was not found.'; end if;
    if v_src.status in ('converted','cancelled','superseded') then raise exception 'Quotation % is already %.', v_src.doc_no, v_src.status; end if;
  end if;
  if p_revision_of is not null then
    if p_doc_type <> 'invoice' then raise exception 'Only invoices can be revised.'; end if;
    select d.doc_type, d.status, d.doc_no, d.paid into v_old from public.documents d where d.id = p_revision_of and d.org_id = p_org for update;
    if not found or v_old.doc_type <> 'invoice' then raise exception 'The invoice to revise was not found.'; end if;
    if v_old.status in ('cancelled','superseded') then raise exception 'Invoice % is already %.', v_old.doc_no, v_old.status; end if;
    if v_old.paid > 0 then raise exception 'Invoice % has payments recorded. Remove them first, then record them on the revised invoice.', v_old.doc_no; end if;
  end if;

  insert into public.counters(org_id, owner_id, doc_type, fy, last_number) values (p_org, auth.uid(), p_doc_type, v_fy, 0) on conflict do nothing;
  select c.last_number into v_last from public.counters c where c.org_id = p_org and c.doc_type = p_doc_type and c.fy = v_fy for update;
  select coalesce(max(d.seq), 0) into v_used from public.documents d where d.org_id = p_org and d.doc_type = p_doc_type and d.fy = v_fy;
  v_seq := greatest(v_last, v_used) + 1;
  v_no := replace(replace(replace(replace(v_pattern, '{PREFIX}', upper(v_prefix)), '{FYL}', '20' || v_fy), '{FY}', v_fy), '{SEQ}', lpad(v_seq::text, v_pad, '0'));
  if v_no !~ '^[A-Za-z0-9/-]+$' then raise exception 'Invalid characters in document number %.', v_no; end if;
  if p_doc_type = 'invoice' and length(v_no) > 16 then
    raise exception 'Invoice number % is longer than 16 characters (GST rule). Shorten the prefix in Settings → Numbering.', v_no;
  end if;

  insert into public.documents(org_id, owner_id, doc_type, doc_no, fy, seq, doc_date, due_date, customer_id, customer_name,
                               subtotal, tax_total, grand_total, status, snapshot, letterhead_id, layout_version, source_doc_id, revision_of)
  values (p_org, auth.uid(), p_doc_type, v_no, v_fy, v_seq, p_doc_date, nullif(p_snapshot->'draft'->>'dueDate', '')::date, p_customer_id, trim(p_customer_name),
          round(p_subtotal, 2), round(p_tax_total, 2), round(p_grand_total, 2), 'issued',
          p_snapshot || jsonb_build_object('docNo', v_no), p_letterhead_id, p_layout_version, p_source_doc_id, p_revision_of)
  returning documents.id into v_id;

  update public.counters set last_number = v_seq where org_id = p_org and doc_type = p_doc_type and counters.fy = v_fy;
  if p_source_doc_id is not null then
    update public.documents set status = 'converted' where documents.id = p_source_doc_id;
    insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (p_org, auth.uid(), 'document.convert', 'documents', p_source_doc_id::text, jsonb_build_object('invoice', v_no));
  end if;
  if p_revision_of is not null then
    update public.documents set status = 'superseded' where documents.id = p_revision_of;
    insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (p_org, auth.uid(), 'document.supersede', 'documents', p_revision_of::text, jsonb_build_object('by', v_no));
  end if;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (p_org, auth.uid(), 'document.issue', 'documents', v_id::text, jsonb_build_object('docNo', v_no, 'total', p_grand_total));
  if p_draft_id is not null then delete from public.drafts where drafts.id = p_draft_id and org_id = p_org; end if;
  return query select v_id, v_no, v_seq, v_fy;
end $$;

create or replace function public.attach_document_pdf(p_id uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select org_id into v_org from public.documents where id = p_id;
  if v_org is null or not public.is_member(v_org) then raise exception 'Document not found.'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> v_org::text then raise exception 'Invalid file path.'; end if;
  update public.documents set pdf_path = p_path where id = p_id and pdf_path is null;
  if not found then raise exception 'This document already has a PDF.'; end if;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id) values (v_org, auth.uid(), 'document.pdf', 'documents', p_id::text);
end $$;

create or replace function public.record_payment(p_doc uuid, p_date date, p_amount numeric, p_mode text, p_reference text, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare d record; v_id uuid; v_paid numeric;
begin
  select * into d from public.documents where id = p_doc for update;
  if not found or not public.is_member(d.org_id) then raise exception 'Invoice not found.'; end if;
  perform public.require_role(d.org_id, array['owner','admin','accountant'], 'record payments');
  if d.doc_type <> 'invoice' then raise exception 'Payments can only be recorded against invoices.'; end if;
  if d.status in ('cancelled','superseded') then raise exception 'Invoice % is %; payments can''t be added.', d.doc_no, d.status; end if;
  if p_date is null then raise exception 'Enter the payment date.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero.'; end if;
  p_amount := round(p_amount, 2);
  if d.paid + p_amount > d.grand_total + 0.005 then raise exception 'That is more than the balance of ₹%.', to_char(d.grand_total - d.paid, 'FM99999999990.00'); end if;
  insert into public.payments(org_id, owner_id, document_id, pay_date, amount, mode, reference, note)
    values (d.org_id, auth.uid(), p_doc, p_date, p_amount, left(coalesce(p_mode, ''), 40), left(coalesce(p_reference, ''), 120), left(coalesce(p_note, ''), 500))
    returning id into v_id;
  v_paid := d.paid + p_amount;
  update public.documents set paid = v_paid, status = public.payment_status(v_paid, d.grand_total) where id = p_doc;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (d.org_id, auth.uid(), 'payment.add', 'documents', p_doc::text, jsonb_build_object('amount', p_amount, 'payment', v_id));
  return v_id;
end $$;

create or replace function public.delete_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pay record; d record; v_paid numeric;
begin
  select * into pay from public.payments where id = p_payment;
  if not found or not public.is_member(pay.org_id) then raise exception 'Payment not found.'; end if;
  perform public.require_role(pay.org_id, array['owner','admin','accountant'], 'remove payments');
  select * into d from public.documents where id = pay.document_id for update;
  if d.status in ('cancelled','superseded') then raise exception 'Invoice % is %.', d.doc_no, d.status; end if;
  delete from public.payments where id = p_payment;
  select coalesce(sum(amount), 0) into v_paid from public.payments where document_id = d.id;
  update public.documents set paid = v_paid, status = public.payment_status(v_paid, d.grand_total) where id = d.id;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (d.org_id, auth.uid(), 'payment.delete', 'documents', d.id::text, jsonb_build_object('amount', pay.amount, 'date', pay.pay_date));
end $$;

create or replace function public.cancel_document(p_doc uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare d record;
begin
  select * into d from public.documents where id = p_doc for update;
  if not found or not public.is_member(d.org_id) then raise exception 'Document not found.'; end if;
  perform public.require_role(d.org_id, array['owner','admin','accountant'], 'cancel documents');
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason for cancelling.'; end if;
  if d.status in ('cancelled','superseded') then raise exception '% is already %.', d.doc_no, d.status; end if;
  if d.paid > 0 then raise exception '% has payments recorded. Remove them before cancelling.', d.doc_no; end if;
  update public.documents set status = 'cancelled', cancel_reason = left(trim(p_reason), 500) where id = p_doc;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (d.org_id, auth.uid(), 'document.cancel', 'documents', p_doc::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.set_quotation_status(p_doc uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare d record;
begin
  if p_status not in ('issued','sent','accepted','rejected') then raise exception 'Unknown status.'; end if;
  select * into d from public.documents where id = p_doc for update;
  if not found or not public.is_member(d.org_id) or d.doc_type <> 'quotation' then raise exception 'Quotation not found.'; end if;
  if d.status in ('converted','cancelled','superseded') then raise exception '% is % and can''t be changed.', d.doc_no, d.status; end if;
  update public.documents set status = p_status where id = p_doc;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (d.org_id, auth.uid(), 'quotation.status', 'documents', p_doc::text, jsonb_build_object('status', p_status));
end $$;

-- ---------------------------------------------------------------- permissions on functions
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.invite_info(text) to anon;
