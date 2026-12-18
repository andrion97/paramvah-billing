-- Phase 2: issuing quotations & invoices.
-- Run in Supabase → SQL Editor after 0001_init.sql. Safe to run again.

set client_min_messages = warning;

-- Financial year label (April–March) for a date, e.g. 2026-12-17 -> '26-27'.
create or replace function public.fy_label(d date) returns text
language sql immutable as $$
  select to_char(make_date(case when extract(month from d) >= 4 then extract(year from d)::int else extract(year from d)::int - 1 end, 1, 1), 'YY')
      || '-' ||
         to_char(make_date(case when extract(month from d) >= 4 then extract(year from d)::int + 1 else extract(year from d)::int end, 1, 1), 'YY');
$$;

-- Issues a document in ONE transaction:
--   lock the counter → take the next number → insert the document → log it → remove the draft.
-- If anything fails, nothing is saved and no number is used.
create or replace function public.issue_document(
  p_doc_type      text,
  p_doc_date      date,
  p_series        jsonb,      -- {"prefix":"INV","pattern":"{PREFIX}/{FY}/{SEQ}","padding":4}
  p_customer_id   uuid,
  p_customer_name text,
  p_subtotal      numeric,
  p_tax_total     numeric,
  p_grand_total   numeric,
  p_snapshot      jsonb,
  p_letterhead_id uuid,
  p_layout_version int,
  p_draft_id      uuid
) returns table (id uuid, doc_no text, seq int, fy text)
language plpgsql security invoker as $$
declare
  v_fy text := public.fy_label(p_doc_date);
  v_prefix text := coalesce(p_series->>'prefix', '');
  v_pattern text := coalesce(p_series->>'pattern', '{PREFIX}/{FY}/{SEQ}');
  v_pad int := greatest(1, least(8, coalesce((p_series->>'padding')::int, 4)));
  v_last int; v_used int; v_seq int; v_no text; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if p_doc_type not in ('quotation','invoice') then raise exception 'Unknown document type.'; end if;
  if p_doc_date is null then raise exception 'The document needs a date.'; end if;
  if v_prefix !~ '^[A-Za-z0-9]{0,8}$' or position('{SEQ}' in v_pattern) = 0 then raise exception 'Invalid number format. Check Settings → Numbering.'; end if;
  if coalesce(trim(p_customer_name), '') = '' then raise exception 'Choose or enter a customer.'; end if;
  if p_grand_total is null or p_grand_total < 0 then raise exception 'The total is not valid.'; end if;
  if p_snapshot is null or p_snapshot->>'schema' is null then raise exception 'Document data is missing.'; end if;

  -- 1) lock this series for this financial year (other saves wait here)
  insert into public.counters(owner_id, doc_type, fy, last_number) values (auth.uid(), p_doc_type, v_fy, 0)
    on conflict do nothing;
  select c.last_number into v_last from public.counters c
    where c.owner_id = auth.uid() and c.doc_type = p_doc_type and c.fy = v_fy for update;
  select coalesce(max(d.seq), 0) into v_used from public.documents d
    where d.owner_id = auth.uid() and d.doc_type = p_doc_type and d.fy = v_fy;
  v_seq := greatest(v_last, v_used) + 1;

  -- 2) format the number
  v_no := replace(replace(replace(replace(v_pattern, '{PREFIX}', upper(v_prefix)), '{FYL}', '20' || v_fy), '{FY}', v_fy),
                  '{SEQ}', lpad(v_seq::text, v_pad, '0'));
  if v_no !~ '^[A-Za-z0-9/-]+$' then raise exception 'Invalid characters in document number %.', v_no; end if;
  if p_doc_type = 'invoice' and length(v_no) > 16 then
    raise exception 'Invoice number % is longer than 16 characters (GST rule). Shorten the prefix in Settings → Numbering.', v_no;
  end if;

  -- 3) save
  insert into public.documents(doc_type, doc_no, fy, seq, doc_date, customer_id, customer_name,
                               subtotal, tax_total, grand_total, status, snapshot, letterhead_id, layout_version)
  values (p_doc_type, v_no, v_fy, v_seq, p_doc_date, p_customer_id, trim(p_customer_name),
          round(p_subtotal, 2), round(p_tax_total, 2), round(p_grand_total, 2), 'issued',
          p_snapshot || jsonb_build_object('docNo', v_no), p_letterhead_id, p_layout_version)
  returning documents.id into v_id;

  update public.counters set last_number = v_seq
    where owner_id = auth.uid() and doc_type = p_doc_type and counters.fy = v_fy;

  insert into public.audit_log(action, entity, entity_id, details)
    values ('document.issue', 'documents', v_id::text, jsonb_build_object('docNo', v_no, 'total', p_grand_total));

  if p_draft_id is not null then
    delete from public.drafts where drafts.id = p_draft_id and owner_id = auth.uid();
  end if;

  return query select v_id, v_no, v_seq, v_fy;
end $$;

-- Records where the PDF was stored. Allowed once; the trigger in 0001 blocks replacing it.
create or replace function public.attach_document_pdf(p_id uuid, p_path text) returns void
language plpgsql security invoker as $$
begin
  if p_path is null or split_part(p_path, '/', 1) <> auth.uid()::text then raise exception 'Invalid file path.'; end if;
  update public.documents set pdf_path = p_path where id = p_id and owner_id = auth.uid() and pdf_path is null;
  if not found then raise exception 'This document already has a PDF, or was not found.'; end if;
  insert into public.audit_log(action, entity, entity_id) values ('document.pdf', 'documents', p_id::text);
end $$;

grant execute on function public.fy_label(date), public.issue_document(text, date, jsonb, uuid, text, numeric, numeric, numeric, jsonb, uuid, int, uuid),
  public.attach_document_pdf(uuid, text) to authenticated;
revoke execute on function public.issue_document(text, date, jsonb, uuid, text, numeric, numeric, numeric, jsonb, uuid, int, uuid),
  public.attach_document_pdf(uuid, text) from anon, public;

create index if not exists customers_owner_name on public.customers(owner_id, lower(name));
create index if not exists items_owner_name on public.items(owner_id, lower(name));
create index if not exists drafts_owner_updated on public.drafts(owner_id, updated_at desc);
