-- Foundation part 2: credit notes.
-- A credit note is issued against an invoice (goods returned, discount after billing, overcharge corrected).
-- It has its own number series, reduces what the customer owes on that invoice, and like invoices
-- is never deleted — only cancelled. Safe to run more than once.

-- ---------------------------------------------------------------- allow the new type and status
do $$
declare r record;
begin
  -- drop the old "quotation or invoice only" checks on drafts, counters and documents
  for r in
    select c.conrelid::regclass::text as tbl, c.conname
    from pg_constraint c
    where c.contype = 'c' and c.conrelid in ('public.drafts'::regclass, 'public.counters'::regclass, 'public.documents'::regclass)
      and (pg_get_constraintdef(c.oid) ilike '%doc_type%' or pg_get_constraintdef(c.oid) ilike '%status%superseded%')
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

alter table public.drafts    add constraint drafts_doc_type_check    check (doc_type in ('quotation','invoice','credit_note'));
alter table public.counters  add constraint counters_doc_type_check  check (doc_type in ('quotation','invoice','credit_note'));
alter table public.documents add constraint documents_doc_type_check check (doc_type in ('quotation','invoice','credit_note'));
alter table public.documents add constraint documents_status_check check (status in
  ('issued','sent','accepted','rejected','converted','partially_paid','paid','credited','cancelled','superseded'));

-- Total of (not cancelled) credit notes against an invoice.
alter table public.documents add column if not exists credited numeric(14,2) not null default 0;
create index if not exists documents_source on public.documents(source_doc_id) where source_doc_id is not null;

-- An invoice's status from payments and credit notes.
create or replace function public.settle_status(p_paid numeric, p_credited numeric, p_total numeric) returns text
language sql immutable as $$
  select case
    when p_credited > 0 and p_credited + 0.005 >= p_total then 'credited'
    when p_paid + p_credited + 0.005 >= p_total and p_paid > 0 then 'paid'
    when p_paid > 0 then 'partially_paid'
    else 'issued' end;
$$;

-- ---------------------------------------------------------------- issue (adds credit notes)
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
  v_last int; v_used int; v_seq int; v_no text; v_id uuid; v_src record; v_old record; v_room numeric;
begin
  if p_doc_type not in ('quotation','invoice','credit_note') then raise exception 'Unknown document type.'; end if;
  if p_doc_type = 'invoice' then perform public.require_role(p_org, array['owner','admin','accountant'], 'issue invoices');
  elsif p_doc_type = 'credit_note' then perform public.require_role(p_org, array['owner','admin','accountant'], 'issue credit notes');
  else perform public.require_role(p_org, array['owner','admin','accountant','sales'], 'issue quotations'); end if;
  if p_doc_date is null then raise exception 'The document needs a date.'; end if;
  if v_prefix !~ '^[A-Za-z0-9]{0,8}$' or position('{SEQ}' in v_pattern) = 0 then raise exception 'Invalid number format. Check Settings → Numbering.'; end if;
  if coalesce(trim(p_customer_name), '') = '' then raise exception 'Choose or enter a customer.'; end if;
  if p_grand_total is null or p_grand_total < 0 then raise exception 'The total is not valid.'; end if;
  if p_snapshot is null or p_snapshot->>'schema' is null then raise exception 'Document data is missing.'; end if;
  if p_customer_id is not null and not exists (select 1 from public.customers c where c.id = p_customer_id and c.org_id = p_org) then raise exception 'Customer not found.'; end if;
  if p_letterhead_id is not null and not exists (select 1 from public.letterheads l where l.id = p_letterhead_id and l.org_id = p_org) then raise exception 'Letterhead not found.'; end if;

  if p_doc_type = 'credit_note' then
    if p_source_doc_id is null then raise exception 'A credit note must be made against an invoice.'; end if;
    if p_revision_of is not null then raise exception 'Credit notes can''t be revised.'; end if;
    if p_grand_total <= 0 then raise exception 'The credit amount must be more than zero.'; end if;
    select d.doc_type, d.status, d.doc_no, d.doc_date, d.grand_total, d.credited into v_src
      from public.documents d where d.id = p_source_doc_id and d.org_id = p_org for update;
    if not found or v_src.doc_type <> 'invoice' then raise exception 'The invoice for this credit note was not found.'; end if;
    if v_src.status in ('cancelled','superseded') then raise exception 'Invoice % is %; a credit note can''t be made against it.', v_src.doc_no, v_src.status; end if;
    if p_doc_date < v_src.doc_date then raise exception 'The credit note date can''t be before the invoice date (%).', to_char(v_src.doc_date, 'DD-MM-YYYY'); end if;
    v_room := v_src.grand_total - v_src.credited;
    if round(p_grand_total, 2) > v_room + 0.005 then
      raise exception 'That is more than can still be credited on invoice % (₹%).', v_src.doc_no, to_char(v_room, 'FM99999999990.00');
    end if;
  elsif p_source_doc_id is not null then
    if p_doc_type <> 'invoice' then raise exception 'Only an invoice can be made from a quotation.'; end if;
    select d.doc_type, d.status, d.doc_no into v_src from public.documents d where d.id = p_source_doc_id and d.org_id = p_org for update;
    if not found or v_src.doc_type <> 'quotation' then raise exception 'The quotation to convert was not found.'; end if;
    if v_src.status in ('converted','cancelled','superseded') then raise exception 'Quotation % is already %.', v_src.doc_no, v_src.status; end if;
  end if;
  if p_revision_of is not null then
    if p_doc_type <> 'invoice' then raise exception 'Only invoices can be revised.'; end if;
    select d.doc_type, d.status, d.doc_no, d.paid, d.credited into v_old from public.documents d where d.id = p_revision_of and d.org_id = p_org for update;
    if not found or v_old.doc_type <> 'invoice' then raise exception 'The invoice to revise was not found.'; end if;
    if v_old.status in ('cancelled','superseded') then raise exception 'Invoice % is already %.', v_old.doc_no, v_old.status; end if;
    if v_old.paid > 0 then raise exception 'Invoice % has payments recorded. Remove them first, then record them on the revised invoice.', v_old.doc_no; end if;
    if v_old.credited > 0 then raise exception 'Invoice % has credit notes. Cancel them first, or keep the invoice and use credit notes instead.', v_old.doc_no; end if;
  end if;

  insert into public.counters(org_id, owner_id, doc_type, fy, last_number) values (p_org, auth.uid(), p_doc_type, v_fy, 0) on conflict do nothing;
  select c.last_number into v_last from public.counters c where c.org_id = p_org and c.doc_type = p_doc_type and c.fy = v_fy for update;
  select coalesce(max(d.seq), 0) into v_used from public.documents d where d.org_id = p_org and d.doc_type = p_doc_type and d.fy = v_fy;
  v_seq := greatest(v_last, v_used) + 1;
  v_no := replace(replace(replace(replace(v_pattern, '{PREFIX}', upper(v_prefix)), '{FYL}', '20' || v_fy), '{FY}', v_fy), '{SEQ}', lpad(v_seq::text, v_pad, '0'));
  if v_no !~ '^[A-Za-z0-9/-]+$' then raise exception 'Invalid characters in document number %.', v_no; end if;
  if p_doc_type in ('invoice','credit_note') and length(v_no) > 16 then
    raise exception 'Number % is longer than 16 characters (GST rule). Shorten the prefix in Settings → Numbering.', v_no;
  end if;
  if exists (select 1 from public.documents d where d.org_id = p_org and d.doc_no = v_no) then
    raise exception 'Number % is already used by another document. Use a different prefix for each document type.', v_no;
  end if;

  insert into public.documents(org_id, owner_id, doc_type, doc_no, fy, seq, doc_date, due_date, customer_id, customer_name,
                               subtotal, tax_total, grand_total, status, snapshot, letterhead_id, layout_version, source_doc_id, revision_of)
  values (p_org, auth.uid(), p_doc_type, v_no, v_fy, v_seq, p_doc_date,
          case when p_doc_type = 'credit_note' then null else nullif(p_snapshot->'draft'->>'dueDate', '')::date end,
          p_customer_id, trim(p_customer_name),
          round(p_subtotal, 2), round(p_tax_total, 2), round(p_grand_total, 2), 'issued',
          p_snapshot || jsonb_build_object('docNo', v_no), p_letterhead_id, p_layout_version, p_source_doc_id, p_revision_of)
  returning documents.id into v_id;

  update public.counters set last_number = v_seq where org_id = p_org and doc_type = p_doc_type and counters.fy = v_fy;
  if p_doc_type = 'credit_note' then
    update public.documents d set credited = d.credited + round(p_grand_total, 2),
           status = public.settle_status(d.paid, d.credited + round(p_grand_total, 2), d.grand_total)
      where d.id = p_source_doc_id;
    insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (p_org, auth.uid(), 'document.credit', 'documents', p_source_doc_id::text, jsonb_build_object('creditNote', v_no, 'amount', p_grand_total));
  elsif p_source_doc_id is not null then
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

-- ---------------------------------------------------------------- payments count credit notes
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
  if d.paid + d.credited + p_amount > d.grand_total + 0.005 then
    raise exception 'That is more than the balance of ₹%.', to_char(greatest(d.grand_total - d.paid - d.credited, 0), 'FM99999999990.00');
  end if;
  insert into public.payments(org_id, owner_id, document_id, pay_date, amount, mode, reference, note)
    values (d.org_id, auth.uid(), p_doc, p_date, p_amount, left(coalesce(p_mode, ''), 40), left(coalesce(p_reference, ''), 120), left(coalesce(p_note, ''), 500))
    returning id into v_id;
  v_paid := d.paid + p_amount;
  update public.documents set paid = v_paid, status = public.settle_status(v_paid, d.credited, d.grand_total) where id = p_doc;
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
  update public.documents set paid = v_paid, status = public.settle_status(v_paid, d.credited, d.grand_total) where id = d.id;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (d.org_id, auth.uid(), 'payment.delete', 'documents', d.id::text, jsonb_build_object('amount', pay.amount, 'date', pay.pay_date));
end $$;

-- ---------------------------------------------------------------- cancelling
create or replace function public.cancel_document(p_doc uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare d record; inv record;
begin
  select * into d from public.documents where id = p_doc for update;
  if not found or not public.is_member(d.org_id) then raise exception 'Document not found.'; end if;
  perform public.require_role(d.org_id, array['owner','admin','accountant'], 'cancel documents');
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason for cancelling.'; end if;
  if d.status in ('cancelled','superseded') then raise exception '% is already %.', d.doc_no, d.status; end if;
  if d.paid > 0 then raise exception '% has payments recorded. Remove them before cancelling.', d.doc_no; end if;
  if d.doc_type = 'invoice' and d.credited > 0 then raise exception '% has credit notes. Cancel those first.', d.doc_no; end if;
  update public.documents set status = 'cancelled', cancel_reason = left(trim(p_reason), 500) where id = p_doc;
  if d.doc_type = 'credit_note' and d.source_doc_id is not null then
    select * into inv from public.documents where id = d.source_doc_id for update;
    update public.documents set credited = greatest(inv.credited - d.grand_total, 0),
           status = case when inv.status in ('cancelled','superseded') then inv.status
                         else public.settle_status(inv.paid, greatest(inv.credited - d.grand_total, 0), inv.grand_total) end
      where id = inv.id;
  end if;
  insert into public.audit_log(org_id, owner_id, action, entity, entity_id, details) values (d.org_id, auth.uid(), 'document.cancel', 'documents', p_doc::text, jsonb_build_object('reason', p_reason));
end $$;

-- ---------------------------------------------------------------- permissions on functions
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.invite_info(text) to anon;
