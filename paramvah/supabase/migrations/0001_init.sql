-- Paramvah Billing: database schema (Phase 1 creates everything later phases need).
-- Run once in Supabase: Dashboard → SQL Editor → paste this file → Run.
-- Every row belongs to the signed-in owner; Row Level Security blocks everyone else.

set client_min_messages = warning;

create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- ---------- settings (one row per section) ----------
create table if not exists public.settings (
  owner_id   uuid not null default auth.uid() references auth.users on delete cascade,
  section    text not null check (section in ('business','bank','gst','numbering','terms','appearance')),
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, section)
);

-- ---------- letterheads (versioned; never deleted) ----------
create table if not exists public.letterheads (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  version     int  not null,
  label       text not null,
  source_type text not null check (source_type in ('pdf','images')),
  file_path   text not null,            -- storage path of the background PDF
  page        jsonb not null,           -- {"width":595.28,"height":841.89} in points
  margins     jsonb not null,           -- {"top":62,"bottom":44,"left":19,"right":19} in mm
  is_active   boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (owner_id, version)
);
create unique index if not exists letterheads_one_active on public.letterheads(owner_id) where is_active;

-- ---------- layouts (Phase 3; versioned per document type) ----------
create table if not exists public.layouts (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users on delete cascade,
  doc_type   text not null check (doc_type in ('quotation','invoice')),
  version    int  not null,
  data       jsonb not null,
  is_active  boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_id, doc_type, version)
);
create unique index if not exists layouts_one_active on public.layouts(owner_id, doc_type) where is_active;

-- ---------- number counters: one per type per financial year ----------
create table if not exists public.counters (
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  doc_type    text not null check (doc_type in ('quotation','invoice')),
  fy          text not null check (fy ~ '^\d{2}-\d{2}$'),
  last_number int  not null default 0 check (last_number >= 0),
  updated_at  timestamptz not null default now(),
  primary key (owner_id, doc_type, fy)
);

-- ---------- customers & items ----------
create table if not exists public.customers (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null default auth.uid() references auth.users on delete cascade,
  name             text not null,
  contact_person   text not null default '',
  gstin            text not null default '',
  state_code       text not null default '',
  billing_address  text not null default '',
  shipping_address text not null default '',
  email            text not null default '',
  phone            text not null default '',
  notes            text not null default '',
  archived         boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.items (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null,
  description text not null default '',
  hsn_sac     text not null default '',
  unit        text not null default '',
  rate        numeric(14,2) not null default 0,
  gst_rate    numeric(5,2),
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------- documents (issued quotations & invoices) ----------
create table if not exists public.documents (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users on delete cascade,
  doc_type      text not null check (doc_type in ('quotation','invoice')),
  doc_no        text not null,
  fy            text not null,
  seq           int  not null check (seq > 0),
  revision      int  not null default 0,
  doc_date      date not null,
  customer_id   uuid references public.customers,
  customer_name text not null default '',
  subtotal      numeric(14,2) not null default 0,
  tax_total     numeric(14,2) not null default 0,
  grand_total   numeric(14,2) not null default 0,
  paid          numeric(14,2) not null default 0,
  status        text not null default 'issued'
                check (status in ('issued','sent','accepted','rejected','converted','partially_paid','paid','cancelled','superseded')),
  cancel_reason text,
  source_doc_id uuid references public.documents,
  revision_of   uuid references public.documents,
  letterhead_id uuid references public.letterheads,
  layout_version int,
  snapshot      jsonb not null,          -- everything needed to reproduce the document exactly
  pdf_path      text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (owner_id, doc_type, fy, seq, revision),
  unique (owner_id, doc_no)
);
create index if not exists documents_recent on public.documents(owner_id, created_at desc);

-- Issued documents are never deleted, and their content never changes.
create or replace function public.protect_documents() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Issued documents cannot be deleted. Cancel or revise them instead.';
  end if;
  if new.snapshot is distinct from old.snapshot or new.doc_no <> old.doc_no or new.seq <> old.seq
     or new.fy <> old.fy or new.doc_type <> old.doc_type or new.grand_total <> old.grand_total
     or new.doc_date <> old.doc_date or new.owner_id <> old.owner_id then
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
drop trigger if exists documents_protect on public.documents;
create trigger documents_protect before update or delete on public.documents
  for each row execute function public.protect_documents();

-- ---------- drafts, payments, audit ----------
create table if not exists public.drafts (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users on delete cascade,
  doc_type   text not null check (doc_type in ('quotation','invoice')),
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  document_id uuid not null references public.documents,
  pay_date    date not null,
  amount      numeric(14,2) not null check (amount > 0),
  mode        text not null default '',
  reference   text not null default '',
  note        text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.audit_log (
  id        bigint generated always as identity primary key,
  owner_id  uuid not null default auth.uid() references auth.users on delete cascade,
  at        timestamptz not null default now(),
  action    text not null,
  entity    text not null default '',
  entity_id text not null default '',
  details   jsonb not null default '{}'::jsonb
);

-- ---------- updated_at triggers ----------
do $$ declare t text; begin
  foreach t in array array['settings','counters','customers','items','documents','drafts'] loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------- Row Level Security ----------
do $$ declare t text; begin
  foreach t in array array['settings','letterheads','layouts','counters','customers','items','documents','drafts','payments','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_select on public.%I', t);
    execute format('drop policy if exists own_insert on public.%I', t);
    execute format('drop policy if exists own_update on public.%I', t);
    execute format('drop policy if exists own_delete on public.%I', t);
    execute format('create policy own_select on public.%I for select to authenticated using (owner_id = auth.uid())', t);
    execute format('create policy own_insert on public.%I for insert to authenticated with check (owner_id = auth.uid())', t);
  end loop;
  -- updates: everything except the audit log
  foreach t in array array['settings','letterheads','layouts','counters','customers','items','documents','drafts','payments'] loop
    execute format('create policy own_update on public.%I for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
  end loop;
  -- deletes: only drafts and payments (documents, letterheads, layouts, customers, items are archived, never deleted)
  foreach t in array array['drafts','payments'] loop
    execute format('create policy own_delete on public.%I for delete to authenticated using (owner_id = auth.uid())', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant delete on public.drafts, public.payments to authenticated;

-- ---------- numbering functions ----------
-- Next number for a series (read-only preview).
create or replace function public.next_number(p_doc_type text, p_fy text) returns int
language sql stable security invoker as $$
  select coalesce((select last_number from public.counters
                   where owner_id = auth.uid() and doc_type = p_doc_type and fy = p_fy), 0) + 1;
$$;

-- Start a series at a chosen number (e.g. continuing a paper invoice book). Forward only.
create or replace function public.set_next_number(p_doc_type text, p_fy text, p_next int) returns int
language plpgsql security invoker as $$
declare cur int; used int;
begin
  if p_next is null or p_next < 1 or p_next > 9999999 then raise exception 'Enter a whole number of 1 or more.'; end if;
  insert into public.counters(owner_id, doc_type, fy, last_number) values (auth.uid(), p_doc_type, p_fy, 0)
    on conflict do nothing;
  select last_number into cur from public.counters
    where owner_id = auth.uid() and doc_type = p_doc_type and fy = p_fy for update;  -- row lock
  select coalesce(max(seq), 0) into used from public.documents
    where owner_id = auth.uid() and doc_type = p_doc_type and fy = p_fy;
  if p_next <= greatest(cur, used) then
    raise exception 'Number % is already used. The next number must be % or higher.', greatest(cur, used), greatest(cur, used) + 1;
  end if;
  update public.counters set last_number = p_next - 1
    where owner_id = auth.uid() and doc_type = p_doc_type and fy = p_fy;
  insert into public.audit_log(action, entity, entity_id, details)
    values ('counter.set', 'counters', p_doc_type || '|' || p_fy, jsonb_build_object('next', p_next));
  return p_next;
end $$;

-- Switch the active letterhead in one transaction.
create or replace function public.activate_letterhead(p_id uuid) returns void
language plpgsql security invoker as $$
begin
  if not exists (select 1 from public.letterheads where id = p_id and owner_id = auth.uid()) then
    raise exception 'Letterhead not found.';
  end if;
  update public.letterheads set is_active = false where owner_id = auth.uid() and is_active and id <> p_id;
  update public.letterheads set is_active = true where id = p_id;
  insert into public.audit_log(action, entity, entity_id) values ('letterhead.activate', 'letterheads', p_id::text);
end $$;

grant execute on function public.next_number(text, text), public.set_next_number(text, text, int),
  public.activate_letterhead(uuid) to authenticated;
revoke execute on function public.next_number(text, text), public.set_next_number(text, text, int),
  public.activate_letterhead(uuid) from anon, public;

-- ---------- file storage (private bucket; each user only sees their own folder) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('files', 'files', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "own files read" on storage.objects;
drop policy if exists "own files write" on storage.objects;
create policy "own files read" on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files write" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
-- No update/delete policy: uploaded letterheads and PDFs can't be overwritten or removed from the app.
