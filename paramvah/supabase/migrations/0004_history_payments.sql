-- Phase 4: history, conversions, revisions, cancellations and payments.
-- Run in Supabase → SQL Editor after 0003. Safe to run again.

set client_min_messages = warning;

-- Due / valid-until date as its own column (for overdue lists). Filled for older documents from their snapshot.
alter table public.documents add column if not exists due_date date;
update public.documents set due_date = nullif(snapshot->'draft'->>'dueDate', '')::date
  where due_date is null and coalesce(snapshot->'draft'->>'dueDate', '') <> '';

-- Payments are only changed through the functions below, so the invoice's "paid" total can never drift.
revoke insert, update, delete on public.payments from authenticated;
drop policy if exists own_delete on public.payments;
drop policy if exists own_update on public.payments;
drop policy if exists own_insert on public.payments;
create index if not exists payments_doc on public.payments(document_id, pay_date);

-- Works out an invoice's status from what has been paid.
create or replace function public.payment_status(p_paid numeric, p_total numeric) returns text
language sql immutable as $$
  select case when p_paid <= 0 then 'issued' when p_paid + 0.005 >= p_total then 'paid' else 'partially_paid' end;
$$;

-- ---------- issue (replaces the Phase 2 version: adds conversion & revision in the same transaction) ----------
drop function if exists public.issue_document(text, date, jsonb, uuid, text, numeric, numeric, numeric, jsonb, uuid, int, uuid);
create or replace function public.issue_document(
  p_doc_type      text,
  p_doc_date      date,
  p_series        jsonb,
  p_customer_id   uuid,
  p_customer_name text,
  p_subtotal      numeric,
  p_tax_total     numeric,
  p_grand_total   numeric,
  p_snapshot      jsonb,
  p_letterhead_id uuid,
  p_layout_version int,
  p_draft_id      uuid,
  p_source_doc_id uuid default null,   -- quotation being converted into this invoice
  p_revision_of   uuid default null    -- invoice this one replaces
) returns table (id uuid, doc_no text, seq int, fy text)
language plpgsql security invoker as $$
declare
  v_fy text := public.fy_label(p_doc_date);
  v_prefix text := coalesce(p_series->>'prefix', '');
  v_pattern text := coalesce(p_series->>'pattern', '{PREFIX}/{FY}/{SEQ}');
  v_pad int := greatest(1, least(8, coalesce((p_series->>'padding')::int, 4)));
  v_last int; v_used int; v_seq int; v_no text; v_id uuid;
  v_src record; v_old record;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if p_doc_type not in ('quotation','invoice') then raise exception 'Unknown document type.'; end if;
  if p_doc_date is null then raise exception 'The document needs a date.'; end if;
  if v_prefix !~ '^[A-Za-z0-9]{0,8}$' or position('{SEQ}' in v_pattern) = 0 then raise exception 'Invalid number format. Check Settings → Numbering.'; end if;
  if coalesce(trim(p_customer_name), '') = '' then raise exception 'Choose or enter a customer.'; end if;
  if p_grand_total is null or p_grand_total < 0 then raise exception 'The total is not valid.'; end if;
  if p_snapshot is null or p_snapshot->>'schema' is null then raise exception 'Document data is missing.'; end if;

  -- linked documents are locked and checked before anything is written
  if p_source_doc_id is not null then
    if p_doc_type <> 'invoice' then raise exception 'Only an invoice can be made from a quotation.'; end if;
    select d.doc_type, d.status, d.doc_no into v_src from public.documents d where d.id = p_source_doc_id and d.owner_id = auth.uid() for update;
    if not found or v_src.doc_type <> 'quotation' then raise exception 'The quotation to convert was not found.'; end if;
    if v_src.status in ('converted','cancelled','superseded') then raise exception 'Quotation % is already %.', v_src.doc_no, v_src.status; end if;
  end if;
  if p_revision_of is not null then
    if p_doc_type <> 'invoice' then raise exception 'Only invoices can be revised.'; end if;
    select d.doc_type, d.status, d.doc_no, d.paid into v_old from public.documents d where d.id = p_revision_of and d.owner_id = auth.uid() for update;
    if not found or v_old.doc_type <> 'invoice' then raise exception 'The invoice to revise was not found.'; end if;
    if v_old.status in ('cancelled','superseded') then raise exception 'Invoice % is already %.', v_old.doc_no, v_old.status; end if;
    if v_old.paid > 0 then raise exception 'Invoice % has payments recorded. Remove them first, then record them on the revised invoice.', v_old.doc_no; end if;
  end if;

  -- number: lock the series counter for this financial year
  insert into public.counters(owner_id, doc_type, fy, last_number) values (auth.uid(), p_doc_type, v_fy, 0) on conflict do nothing;
  select c.last_number into v_last from public.counters c
    where c.owner_id = auth.uid() and c.doc_type = p_doc_type and c.fy = v_fy for update;
  select coalesce(max(d.seq), 0) into v_used from public.documents d
    where d.owner_id = auth.uid() and d.doc_type = p_doc_type and d.fy = v_fy;
  v_seq := greatest(v_last, v_used) + 1;
  v_no := replace(replace(replace(replace(v_pattern, '{PREFIX}', upper(v_prefix)), '{FYL}', '20' || v_fy), '{FY}', v_fy),
                  '{SEQ}', lpad(v_seq::text, v_pad, '0'));
  if v_no !~ '^[A-Za-z0-9/-]+$' then raise exception 'Invalid characters in document number %.', v_no; end if;
  if p_doc_type = 'invoice' and length(v_no) > 16 then
    raise exception 'Invoice number % is longer than 16 characters (GST rule). Shorten the prefix in Settings → Numbering.', v_no;
  end if;

  insert into public.documents(doc_type, doc_no, fy, seq, doc_date, due_date, customer_id, customer_name,
                               subtotal, tax_total, grand_total, status, snapshot, letterhead_id, layout_version,
                               source_doc_id, revision_of)
  values (p_doc_type, v_no, v_fy, v_seq, p_doc_date, nullif(p_snapshot->'draft'->>'dueDate', '')::date, p_customer_id, trim(p_customer_name),
          round(p_subtotal, 2), round(p_tax_total, 2), round(p_grand_total, 2), 'issued',
          p_snapshot || jsonb_build_object('docNo', v_no), p_letterhead_id, p_layout_version,
          p_source_doc_id, p_revision_of)
  returning documents.id into v_id;

  update public.counters set last_number = v_seq where owner_id = auth.uid() and doc_type = p_doc_type and counters.fy = v_fy;

  if p_source_doc_id is not null then
    update public.documents set status = 'converted' where documents.id = p_source_doc_id;
    insert into public.audit_log(action, entity, entity_id, details) values ('document.convert', 'documents', p_source_doc_id::text, jsonb_build_object('invoice', v_no));
  end if;
  if p_revision_of is not null then
    update public.documents set status = 'superseded' where documents.id = p_revision_of;
    insert into public.audit_log(action, entity, entity_id, details) values ('document.supersede', 'documents', p_revision_of::text, jsonb_build_object('by', v_no));
  end if;
  insert into public.audit_log(action, entity, entity_id, details)
    values ('document.issue', 'documents', v_id::text, jsonb_build_object('docNo', v_no, 'total', p_grand_total));
  if p_draft_id is not null then delete from public.drafts where drafts.id = p_draft_id and owner_id = auth.uid(); end if;

  return query select v_id, v_no, v_seq, v_fy;
end $$;

-- ---------- payments ----------
create or replace function public.record_payment(p_doc uuid, p_date date, p_amount numeric, p_mode text, p_reference text, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare d record; v_id uuid; v_paid numeric;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  select * into d from documents where id = p_doc and owner_id = auth.uid() for update;
  if not found then raise exception 'Invoice not found.'; end if;
  if d.doc_type <> 'invoice' then raise exception 'Payments can only be recorded against invoices.'; end if;
  if d.status in ('cancelled','superseded') then raise exception 'Invoice % is %; payments can''t be added.', d.doc_no, d.status; end if;
  if p_date is null then raise exception 'Enter the payment date.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero.'; end if;
  p_amount := round(p_amount, 2);
  if d.paid + p_amount > d.grand_total + 0.005 then
    raise exception 'That is more than the balance of ₹%.', to_char(d.grand_total - d.paid, 'FM99999999990.00');
  end if;
  insert into payments(owner_id, document_id, pay_date, amount, mode, reference, note)
    values (auth.uid(), p_doc, p_date, p_amount, left(coalesce(p_mode, ''), 40), left(coalesce(p_reference, ''), 120), left(coalesce(p_note, ''), 500))
    returning id into v_id;
  v_paid := d.paid + p_amount;
  update documents set paid = v_paid, status = payment_status(v_paid, d.grand_total) where id = p_doc;
  insert into audit_log(owner_id, action, entity, entity_id, details)
    values (auth.uid(), 'payment.add', 'documents', p_doc::text, jsonb_build_object('amount', p_amount, 'payment', v_id));
  return v_id;
end $$;

create or replace function public.delete_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pay record; d record; v_paid numeric;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  select * into pay from payments where id = p_payment and owner_id = auth.uid();
  if not found then raise exception 'Payment not found.'; end if;
  select * into d from documents where id = pay.document_id and owner_id = auth.uid() for update;
  if d.status in ('cancelled','superseded') then raise exception 'Invoice % is %.', d.doc_no, d.status; end if;
  delete from payments where id = p_payment;
  select coalesce(sum(amount), 0) into v_paid from payments where document_id = d.id;
  update documents set paid = v_paid, status = payment_status(v_paid, d.grand_total) where id = d.id;
  insert into audit_log(owner_id, action, entity, entity_id, details)
    values (auth.uid(), 'payment.delete', 'documents', d.id::text, jsonb_build_object('amount', pay.amount, 'date', pay.pay_date));
end $$;

-- ---------- cancel & quotation status ----------
create or replace function public.cancel_document(p_doc uuid, p_reason text) returns void
language plpgsql security invoker as $$
declare d record;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason for cancelling.'; end if;
  select * into d from public.documents where id = p_doc and owner_id = auth.uid() for update;
  if not found then raise exception 'Document not found.'; end if;
  if d.status in ('cancelled','superseded') then raise exception '% is already %.', d.doc_no, d.status; end if;
  if d.paid > 0 then raise exception '% has payments recorded. Remove them before cancelling.', d.doc_no; end if;
  update public.documents set status = 'cancelled', cancel_reason = left(trim(p_reason), 500) where id = p_doc;
  insert into public.audit_log(action, entity, entity_id, details) values ('document.cancel', 'documents', p_doc::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.set_quotation_status(p_doc uuid, p_status text) returns void
language plpgsql security invoker as $$
declare d record;
begin
  if p_status not in ('issued','sent','accepted','rejected') then raise exception 'Unknown status.'; end if;
  select * into d from public.documents where id = p_doc and owner_id = auth.uid() for update;
  if not found or d.doc_type <> 'quotation' then raise exception 'Quotation not found.'; end if;
  if d.status in ('converted','cancelled','superseded') then raise exception '% is % and can''t be changed.', d.doc_no, d.status; end if;
  update public.documents set status = p_status where id = p_doc;
  insert into public.audit_log(action, entity, entity_id, details) values ('quotation.status', 'documents', p_doc::text, jsonb_build_object('status', p_status));
end $$;

grant execute on function
  public.payment_status(numeric, numeric),
  public.issue_document(text, date, jsonb, uuid, text, numeric, numeric, numeric, jsonb, uuid, int, uuid, uuid, uuid),
  public.record_payment(uuid, date, numeric, text, text, text),
  public.delete_payment(uuid),
  public.cancel_document(uuid, text),
  public.set_quotation_status(uuid, text)
to authenticated;
revoke execute on function
  public.issue_document(text, date, jsonb, uuid, text, numeric, numeric, numeric, jsonb, uuid, int, uuid, uuid, uuid),
  public.record_payment(uuid, date, numeric, text, text, text),
  public.delete_payment(uuid),
  public.cancel_document(uuid, text),
  public.set_quotation_status(uuid, text)
from anon, public;
