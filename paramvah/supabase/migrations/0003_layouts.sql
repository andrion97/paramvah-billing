-- Phase 3: saving customised layouts.
-- Run in Supabase → SQL Editor after 0002. Safe to run again.

set client_min_messages = warning;

-- Saves a layout as a NEW version and makes it the active one, in one transaction.
-- Old versions are kept (documents already store their own copy of the layout they used).
create or replace function public.save_layout(p_doc_type text, p_data jsonb) returns int
language plpgsql security invoker as $$
declare v int;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if p_doc_type not in ('quotation','invoice') then raise exception 'Unknown document type.'; end if;
  if p_data is null or jsonb_typeof(p_data->'columns') <> 'array' or jsonb_array_length(p_data->'columns') = 0 then
    raise exception 'A layout needs at least one column.';
  end if;
  if jsonb_array_length(p_data->'columns') > 16 then raise exception 'At most 16 columns fit on a page.'; end if;
  if coalesce(p_data->>'totalsColumn', '') = '' then raise exception 'Choose which column feeds the totals.'; end if;
  if pg_column_size(p_data) > 200000 then raise exception 'Layout is too large.'; end if;

  -- one save at a time per document type
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || ':layout:' || p_doc_type));
  select coalesce(max(version), 0) + 1 into v from public.layouts where owner_id = auth.uid() and doc_type = p_doc_type;
  update public.layouts set is_active = false where owner_id = auth.uid() and doc_type = p_doc_type and is_active;
  insert into public.layouts(doc_type, version, data, is_active)
    values (p_doc_type, v, p_data || jsonb_build_object('version', v), true);
  insert into public.audit_log(action, entity, entity_id, details)
    values ('layout.save', 'layouts', p_doc_type, jsonb_build_object('version', v));
  return v;
end $$;

grant execute on function public.save_layout(text, jsonb) to authenticated;
revoke execute on function public.save_layout(text, jsonb) from anon, public;
