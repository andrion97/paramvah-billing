"use client";
import { fyOf, todayIso } from "../dates";
import { formatDocNo, layoutTypeOf, type DocType, type LayoutType } from "../numbering";
import type { DocDraft } from "../document";
import { defaultLayout, validateLayout, type Layout } from "../layout";
import { validateCustomer, validateItem, type Customer, type Item } from "../records";
import { mergeSettings, SECTIONS, validateSection, type SectionKey } from "../settings";
import { getSupabase } from "../supabase/client";
import { validateMargins, type Checklist, type DocRecord, type DraftRecord, type Invite, type Letterhead, type Member, type Payment, type Role, type Store, type Workspace } from "./types";

/** Live store: your Supabase project. Row Level Security limits every query to your own rows. */

type LhRow = {
  id: string; version: number; label: string; source_type: "pdf" | "images"; file_path: string;
  page: Letterhead["page"]; margins: Letterhead["margins"]; is_active: boolean; created_at: string;
};
const toLh = (r: LhRow): Letterhead => ({
  id: r.id, version: r.version, label: r.label, sourceType: r.source_type, filePath: r.file_path,
  page: r.page, margins: r.margins, isActive: r.is_active, createdAt: r.created_at,
});

type CustRow = { id: string; name: string; contact_person: string; gstin: string; state_code: string; billing_address: string; shipping_address: string; email: string; phone: string; notes: string; archived: boolean; updated_at: string };
const toCustomer = (r: CustRow): Customer => ({
  id: r.id, name: r.name, contactPerson: r.contact_person, gstin: r.gstin, stateCode: r.state_code, billingAddress: r.billing_address,
  shippingAddress: r.shipping_address, email: r.email, phone: r.phone, notes: r.notes, archived: r.archived, updatedAt: r.updated_at,
});
const fromCustomer = (c: Omit<Customer, "id" | "updatedAt">) => ({
  name: c.name, contact_person: c.contactPerson, gstin: c.gstin, state_code: c.stateCode, billing_address: c.billingAddress,
  shipping_address: c.shippingAddress, email: c.email, phone: c.phone, notes: c.notes,
});
type ItemRow = { id: string; name: string; description: string; hsn_sac: string; unit: string; rate: number | string; gst_rate: number | string | null; archived: boolean; updated_at: string };
const toItem = (r: ItemRow): Item => ({
  id: r.id, name: r.name, description: r.description, hsnSac: r.hsn_sac, unit: r.unit, rate: Number(r.rate),
  gstRate: r.gst_rate === null ? null : Number(r.gst_rate), archived: r.archived, updatedAt: r.updated_at,
});
type DocRow = { id: string; doc_type: DocRecord["docType"]; doc_no: string; fy: string; seq: number; doc_date: string; customer_id: string | null; customer_name: string;
  subtotal: number | string; tax_total: number | string; grand_total: number | string; paid: number | string; status: DocRecord["status"]; pdf_path: string | null; created_at: string; snapshot?: DocRecord["snapshot"];
  due_date: string | null; cancel_reason: string | null; source_doc_id: string | null; revision_of: string | null; credited?: number | string | null };
const DOC_COLS = "id, doc_type, doc_no, fy, seq, doc_date, due_date, customer_id, customer_name, subtotal, tax_total, grand_total, paid, credited, status, pdf_path, created_at, cancel_reason, source_doc_id, revision_of";
const toDoc = (r: DocRow): DocRecord => ({
  id: r.id, docType: r.doc_type, docNo: r.doc_no, fy: r.fy, seq: r.seq, date: r.doc_date, customerId: r.customer_id, customerName: r.customer_name,
  subtotal: Number(r.subtotal), taxTotal: Number(r.tax_total), grandTotal: Number(r.grand_total), paid: Number(r.paid), credited: Number(r.credited ?? 0), status: r.status,
  pdfPath: r.pdf_path, createdAt: r.created_at, snapshot: r.snapshot,
  dueDate: r.due_date ?? null, cancelReason: r.cancel_reason ?? null, sourceDocId: r.source_doc_id ?? null, revisionOf: r.revision_of ?? null,
});
type PayRow = { id: string; document_id: string; pay_date: string; amount: number | string; mode: string; reference: string; note: string; created_at: string };
const toPayment = (r: PayRow): Payment => ({ id: r.id, docId: r.document_id, date: r.pay_date, amount: Number(r.amount), mode: r.mode, reference: r.reference, note: r.note, createdAt: r.created_at });

/** Turns database/network errors into plain messages. */
function friendly(e: { message?: string; code?: string } | null, fallback: string): Error {
  const m = e?.message ?? "";
  if (/JWT|auth|not authenticated/i.test(m)) return new Error("Your session has expired. Please sign in again.");
  if (/Failed to fetch|NetworkError/i.test(m)) return new Error("Can't reach the server. Check your connection. (If you haven't used the app for a week, your free Supabase project may be paused — restore it in the Supabase dashboard.)");
  if (m && !/^[A-Z0-9]{5}$/.test(m)) return new Error(m);
  return new Error(fallback);
}

async function audit(org: string, action: string, entity = "", entityId = "", details: Record<string, unknown> = {}) {
  await getSupabase().from("audit_log").insert({ org_id: org, action, entity, entity_id: entityId, details });
}

export function createLiveStore(ws: Workspace): Store {
  const sb = () => getSupabase();
  const org = ws.id;

  const store: Store = {
    mode: "live",
    basePath: "/app",
    async userLabel() {
      const { data } = await sb().auth.getUser();
      return data.user?.email ?? "";
    },
    async getSettings() {
      const { data, error } = await sb().from("settings").select("section, value").eq("org_id", org);
      if (error) throw friendly(error, "Could not load settings.");
      const stored: Record<string, unknown> = {};
      (data ?? []).forEach((r: { section: string; value: unknown }) => (stored[r.section] = r.value));
      return mergeSettings(stored);
    },
    async saveSettings<K extends SectionKey>(section: K, value: unknown) {
      if (!SECTIONS.includes(section)) throw new Error("Unknown settings section.");
      const clean = validateSection(section, value);
      const { error } = await sb().from("settings").upsert({ org_id: org, section, value: clean }, { onConflict: "org_id,section" });
      if (error) throw friendly(error, "Could not save settings.");
      await audit(org, "settings.save", "settings", section);
      return store.getSettings();
    },
    async nextNumber(docType: DocType, isoDate: string) {
      const fy = fyOf(isoDate || todayIso());
      const [{ data, error }, settings] = await Promise.all([
        sb().rpc("next_number", { p_org: org, p_doc_type: docType, p_fy: fy.short }),
        store.getSettings(),
      ]);
      if (error) throw friendly(error, "Could not read the next number.");
      const seq = Number(data) || 1;
      return { docNo: formatDocNo(settings.numbering[docType], fy, seq), seq, fy: fy.short };
    },
    async setNextNumber(docType: DocType, next: number, isoDate: string) {
      const fy = fyOf(isoDate || todayIso());
      const { error } = await sb().rpc("set_next_number", { p_org: org, p_doc_type: docType, p_fy: fy.short, p_next: next });
      if (error) throw friendly(error, "Could not set the number.");
      return store.nextNumber(docType, isoDate);
    },
    async listLetterheads() {
      const { data, error } = await sb().from("letterheads").select("*").eq("org_id", org).order("version", { ascending: false });
      if (error) throw friendly(error, "Could not load letterheads.");
      return (data as LhRow[]).map(toLh);
    },
    async addLetterhead(input) {
      const margins = validateMargins(input.margins, input.page);
      const { data: maxRow } = await sb().from("letterheads").select("version").eq("org_id", org).order("version", { ascending: false }).limit(1);
      const version = ((maxRow?.[0]?.version as number | undefined) ?? 0) + 1;
      const path = `${org}/letterheads/v${version}-${crypto.randomUUID()}.pdf`;
      // 1) upload the file  2) only then write the record. A failed upload leaves no record behind.
      const up = await sb().storage.from("files").upload(path, new Blob([input.pdf as BlobPart], { type: "application/pdf" }), {
        contentType: "application/pdf", upsert: false,
      });
      if (up.error) throw friendly(up.error, "Upload failed. Nothing was saved.");
      const { data, error } = await sb().from("letterheads").insert({
        org_id: org, version, label: input.label || `Letterhead v${version}`, source_type: input.sourceType, file_path: path,
        page: input.page, margins, is_active: false,
      }).select("*").single();
      if (error) throw friendly(error, "Could not save the letterhead. Nothing was saved.");
      const lh = toLh(data as LhRow);
      const { count } = await sb().from("letterheads").select("id", { count: "exact", head: true }).eq("org_id", org).eq("is_active", true);
      if (input.makeActive || !count) { await store.activateLetterhead(lh.id); lh.isActive = true; }
      await audit(org, "letterhead.add", "letterheads", lh.id, { version });
      return lh;
    },
    async updateLetterheadMargins(id, margins) {
      const { data: cur, error: e1 } = await sb().from("letterheads").select("*").eq("id", id).single();
      if (e1 || !cur) throw friendly(e1, "Letterhead not found.");
      const clean = validateMargins(margins, (cur as LhRow).page);
      const { data, error } = await sb().from("letterheads").update({ margins: clean }).eq("id", id).select("*").single();
      if (error) throw friendly(error, "Could not save margins.");
      await audit(org, "letterhead.margins", "letterheads", id, clean);
      return toLh(data as LhRow);
    },
    async activateLetterhead(id) {
      const { error } = await sb().rpc("activate_letterhead", { p_id: id });
      if (error) throw friendly(error, "Could not switch letterhead.");
    },
    async letterheadBytes(lh) {
      const { data, error } = await sb().storage.from("files").download(lh.filePath);
      if (error || !data) throw friendly(error, "Could not download the letterhead file.");
      return new Uint8Array(await data.arrayBuffer());
    },
    async logEvent(action, details = {}) { await audit(org, action, "", "", details); },
    async checklist(): Promise<Checklist> {
      const [s, lh, t] = await Promise.all([
        store.getSettings(),
        sb().from("letterheads").select("id", { count: "exact", head: true }).eq("org_id", org).eq("is_active", true),
        sb().from("audit_log").select("id", { count: "exact", head: true }).eq("org_id", org).eq("action", "letterhead.tested"),
      ]);
      return {
        business: !!(s.business.legalName && s.business.gstin),
        bank: !!(s.bank.accountNumber && s.bank.ifsc),
        letterhead: (lh.count ?? 0) > 0,
        tested: (t.count ?? 0) > 0,
      };
    },
    async signOut() { await sb().auth.signOut(); },

    // ---- workspace & team ----
    workspace: ws,
    async renameWorkspace(name) {
      const n = name.trim();
      if (!n) throw new Error("Enter a name.");
      const { error } = await sb().from("organizations").update({ name: n.slice(0, 120) }).eq("id", org);
      if (error) throw friendly(error, "Could not rename the workspace.");
    },
    async listMembers() {
      const { data, error } = await sb().rpc("workspace_members", { p_org: org });
      if (error) throw friendly(error, "Could not load the team.");
      return (data as { user_id: string; email: string; role: Role; joined_at: string; is_me: boolean }[])
        .map((r): Member => ({ userId: r.user_id, email: r.email, role: r.role, joinedAt: r.joined_at, isMe: r.is_me }));
    },
    async listInvites() {
      const { data, error } = await sb().from("invites").select("id, email, role, created_at, expires_at, accepted_at, revoked_at").eq("org_id", org).order("created_at", { ascending: false }).limit(50);
      if (error) throw friendly(error, "Could not load invites.");
      const now = Date.now();
      return (data as { id: string; email: string; role: Role; created_at: string; expires_at: string; accepted_at: string | null; revoked_at: string | null }[]).map((r): Invite => ({
        id: r.id, email: r.email, role: r.role, createdAt: r.created_at, expiresAt: r.expires_at,
        status: r.accepted_at ? "accepted" : r.revoked_at ? "revoked" : Date.parse(r.expires_at) < now ? "expired" : "pending",
      }));
    },
    async createInvite(email, role) {
      const { data, error } = await sb().rpc("create_invite", { p_org: org, p_email: email, p_role: role });
      if (error) throw friendly(error, "Could not create the invite.");
      return `${window.location.origin}/invite/${data as string}`;
    },
    async revokeInvite(id) {
      const { error } = await sb().rpc("revoke_invite", { p_invite: id });
      if (error) throw friendly(error, "Could not cancel the invite.");
    },
    async changeRole(userId, role) {
      const { error } = await sb().rpc("change_member_role", { p_org: org, p_user: userId, p_role: role });
      if (error) throw friendly(error, "Could not change the role.");
    },
    async removeMember(userId) {
      const { error } = await sb().rpc("remove_member", { p_org: org, p_user: userId });
      if (error) throw friendly(error, "Could not remove this person.");
    },
    async uploadLogo(png) {
      const path = `${org}/brand/logo-${Date.now()}.png`;
      const up = await sb().storage.from("files").upload(path, new Blob([png as BlobPart], { type: "image/png" }), { contentType: "image/png", upsert: false });
      if (up.error) throw friendly(up.error, "Could not upload the logo.");
      return path;
    },
    async fileBytes(path) {
      const { data, error } = await sb().storage.from("files").download(path);
      if (error || !data) throw friendly(error, "Could not load the file.");
      return new Uint8Array(await data.arrayBuffer());
    },

    // ---- customers & items ----
    async listCustomers(includeArchived = false) {
      let q = sb().from("customers").select("*").eq("org_id", org).order("name");
      if (!includeArchived) q = q.eq("archived", false);
      const { data, error } = await q;
      if (error) throw friendly(error, "Could not load customers.");
      return (data as CustRow[]).map(toCustomer);
    },
    async saveCustomer(c) {
      const clean = validateCustomer(c);
      const q = c.id
        ? sb().from("customers").update(fromCustomer(clean)).eq("id", c.id).select("*").single()
        : sb().from("customers").insert({ ...fromCustomer(clean), org_id: org }).select("*").single();
      const { data, error } = await q;
      if (error) throw friendly(error, "Could not save the customer.");
      return toCustomer(data as CustRow);
    },
    async setCustomerArchived(cid, archived) {
      const { error } = await sb().from("customers").update({ archived }).eq("id", cid);
      if (error) throw friendly(error, "Could not update the customer.");
    },
    async listItems(includeArchived = false) {
      let q = sb().from("items").select("*").eq("org_id", org).order("name");
      if (!includeArchived) q = q.eq("archived", false);
      const { data, error } = await q;
      if (error) throw friendly(error, "Could not load items.");
      return (data as ItemRow[]).map(toItem);
    },
    async saveItem(it) {
      const settings = await store.getSettings();
      const v = validateItem(it, settings.gst.rates);
      const row = { name: v.name, description: v.description, hsn_sac: v.hsnSac, unit: v.unit, rate: v.rate, gst_rate: v.gstRate };
      const q = it.id ? sb().from("items").update(row).eq("id", it.id).select("*").single() : sb().from("items").insert({ ...row, org_id: org }).select("*").single();
      const { data, error } = await q;
      if (error) throw friendly(error, "Could not save the item.");
      return toItem(data as ItemRow);
    },
    async importCustomers(rows) {
      if (!rows.length) return 0;
      const { error } = await sb().from("customers").insert(rows.map((r) => ({ ...fromCustomer(validateCustomer(r)), org_id: org })));
      if (error) throw friendly(error, "Could not import customers. Nothing was added.");
      await audit(org, "customers.import", "customers", "", { count: rows.length });
      return rows.length;
    },
    async importItems(rows) {
      if (!rows.length) return 0;
      const settings = await store.getSettings();
      const { error } = await sb().from("items").insert(rows.map((r) => {
        const v = validateItem(r, settings.gst.rates);
        return { name: v.name, description: v.description, hsn_sac: v.hsnSac, unit: v.unit, rate: v.rate, gst_rate: v.gstRate, org_id: org };
      }));
      if (error) throw friendly(error, "Could not import items. Nothing was added.");
      await audit(org, "items.import", "items", "", { count: rows.length });
      return rows.length;
    },
    async setItemArchived(iid, archived) {
      const { error } = await sb().from("items").update({ archived }).eq("id", iid);
      if (error) throw friendly(error, "Could not update the item.");
    },

    // ---- layouts & drafts ----
    async getLayout(docType) {
      const lt = layoutTypeOf(docType);
      const { data, error } = await sb().from("layouts").select("data, version").eq("org_id", org).eq("doc_type", lt).eq("is_active", true).maybeSingle();
      if (error) throw friendly(error, "Could not load the layout.");
      return data ? ({ ...(data.data as Layout), version: data.version as number }) : defaultLayout(lt);
    },
    async saveLayout(docType, layout) {
      const errs = validateLayout(layout);
      if (errs.length) throw new Error(errs.join(" "));
      const { data, error } = await sb().rpc("save_layout", { p_org: org, p_doc_type: docType, p_data: layout });
      if (error) throw friendly(error, "Could not save the layout. Nothing was changed.");
      return { ...layout, version: Number(data) };
    },
    async listDrafts() {
      const { data, error } = await sb().from("drafts").select("*").eq("org_id", org).order("updated_at", { ascending: false });
      if (error) throw friendly(error, "Could not load drafts.");
      return (data as { id: string; doc_type: DraftRecord["docType"]; data: DocDraft; updated_at: string }[])
        .map((r) => ({ id: r.id, docType: r.doc_type, data: { ...r.data, draftId: r.id }, updatedAt: r.updated_at }));
    },
    async getDraft(did) {
      const { data, error } = await sb().from("drafts").select("*").eq("id", did).maybeSingle();
      if (error) throw friendly(error, "Could not load the draft.");
      if (!data) throw new Error("Draft not found. It may have been issued or deleted.");
      return { id: data.id, docType: data.doc_type, data: { ...(data.data as DocDraft), draftId: data.id }, updatedAt: data.updated_at };
    },
    async saveDraft(d) {
      if (d.draftId) {
        const { data, error } = await sb().from("drafts").update({ data: d, doc_type: d.docType }).eq("id", d.draftId).select("id");
        if (error) throw friendly(error, "Could not save the draft.");
        if (data?.length) return d.draftId;
      }
      const { data, error } = await sb().from("drafts").insert({ org_id: org, doc_type: d.docType, data: { ...d, draftId: null } }).select("id").single();
      if (error) throw friendly(error, "Could not save the draft.");
      return data.id as string;
    },
    async deleteDraft(did) {
      const { error } = await sb().from("drafts").delete().eq("id", did);
      if (error) throw friendly(error, "Could not delete the draft.");
    },

    // ---- documents ----
    async issueDocument(snap) {
      const settings = await store.getSettings();
      const d = snap.draft;
      const { data, error } = await sb().rpc("issue_document", {
        p_org: org,
        p_doc_type: d.docType, p_doc_date: d.date, p_series: settings.numbering[d.docType],
        p_customer_id: d.customerId, p_customer_name: d.billTo.name, p_subtotal: snap.computed.subtotal,
        p_tax_total: snap.computed.taxTotal, p_grand_total: snap.computed.grandTotal,
        p_snapshot: { schema: 1, ...snap, draft: { ...d, draftId: null } },
        p_letterhead_id: snap.letterhead?.id ?? null, p_layout_version: snap.layout.version, p_draft_id: d.draftId ?? null,
        p_source_doc_id: d.links?.sourceDocId ?? null, p_revision_of: d.links?.revisionOfId ?? null,
      });
      if (error) throw friendly(error, "Could not save the document. Nothing was saved and no number was used.");
      const issued = (data as { id: string }[])[0];
      return store.getDocument(issued.id);
    },
    async attachPdf(doc, pdf) {
      const safe = doc.docNo.replace(/[^A-Za-z0-9-]+/g, "-");
      const path = `${org}/documents/${doc.fy}/${doc.docType}s/${safe}-${doc.id.slice(0, 8)}.pdf`;
      const up = await sb().storage.from("files").upload(path, new Blob([pdf as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
      if (up.error && !/exists/i.test(up.error.message)) throw friendly(up.error, "The document is saved, but uploading its PDF failed. Use “Make PDF” to try again.");
      const { error } = await sb().rpc("attach_document_pdf", { p_id: doc.id, p_path: path });
      if (error) throw friendly(error, "The document is saved, but its PDF could not be linked. Try again.");
      return { ...doc, pdfPath: path };
    },
    async listDocuments(opts = {}) {
      let q = sb().from("documents").select(DOC_COLS).eq("org_id", org).order("created_at", { ascending: false }).limit(opts.limit ?? 1000);
      if (opts.docType) q = q.eq("doc_type", opts.docType);
      if (opts.sourceDocId) q = q.eq("source_doc_id", opts.sourceDocId);
      const { data, error } = await q;
      if (error) throw friendly(error, "Could not load documents.");
      return (data as DocRow[]).map(toDoc);
    },
    async getDocument(did) {
      const { data, error } = await sb().from("documents").select("*").eq("id", did).single();
      if (error || !data) throw friendly(error, "Document not found.");
      return toDoc(data as DocRow);
    },
    async listPayments(docId) {
      let q = sb().from("payments").select("*").eq("org_id", org).order("pay_date", { ascending: false }).order("created_at", { ascending: false });
      if (docId) q = q.eq("document_id", docId);
      const { data, error } = await q;
      if (error) throw friendly(error, "Could not load payments.");
      return (data as PayRow[]).map(toPayment);
    },
    async recordPayment(docId, p) {
      const { error } = await sb().rpc("record_payment", { p_doc: docId, p_date: p.date, p_amount: p.amount, p_mode: p.mode, p_reference: p.reference, p_note: p.note });
      if (error) throw friendly(error, "Could not record the payment.");
      return store.getDocument(docId);
    },
    async deletePayment(paymentId) {
      const { data: pay } = await sb().from("payments").select("document_id").eq("id", paymentId).maybeSingle();
      const { error } = await sb().rpc("delete_payment", { p_payment: paymentId });
      if (error) throw friendly(error, "Could not remove the payment.");
      return store.getDocument(pay?.document_id as string);
    },
    async cancelDocument(docId, reason) {
      const { error } = await sb().rpc("cancel_document", { p_doc: docId, p_reason: reason });
      if (error) throw friendly(error, "Could not cancel the document.");
      return store.getDocument(docId);
    },
    async setQuotationStatus(docId, status) {
      const { error } = await sb().rpc("set_quotation_status", { p_doc: docId, p_status: status });
      if (error) throw friendly(error, "Could not update the quotation.");
      return store.getDocument(docId);
    },
    // ---- sharing, export, deletion ----
    async listShareLinks(docId) {
      const { data, error } = await sb().from("share_links").select("id, created_at, expires_at, revoked_at, views, last_viewed_at").eq("document_id", docId).order("created_at", { ascending: false });
      if (error) throw friendly(error, "Could not load share links.");
      return (data as { id: string; created_at: string; expires_at: string; revoked_at: string | null; views: number; last_viewed_at: string | null }[])
        .map((r) => ({ id: r.id, createdAt: r.created_at, expiresAt: r.expires_at, revokedAt: r.revoked_at, views: r.views, lastViewedAt: r.last_viewed_at }));
    },
    async createShareLink(docId, days) {
      const { data, error } = await sb().rpc("create_share_link", { p_doc: docId, p_days: days });
      if (error) throw friendly(error, "Could not create the link.");
      return `${window.location.origin}/d/${data as string}`;
    },
    async revokeShareLink(lid) {
      const { error } = await sb().rpc("revoke_share_link", { p_id: lid });
      if (error) throw friendly(error, "Could not turn the link off.");
    },
    async exportRecords() {
      const all = async <T,>(table: string, cols = "*"): Promise<T[]> => {
        const out: T[] = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await sb().from(table).select(cols).eq("org_id", org).order("created_at").range(from, from + 999);
          if (error) throw friendly(error, `Could not read ${table}.`);
          out.push(...((data ?? []) as T[]));
          if (!data || data.length < 1000) break;
        }
        return out;
      };
      const [settings, customers, items, docs, pays, lhs, layouts] = await Promise.all([
        store.getSettings(), all<CustRow>("customers"), all<ItemRow>("items"), all<DocRow>("documents"), all<PayRow>("payments"),
        store.listLetterheads(), all<{ doc_type: LayoutType; version: number; is_active: boolean; data: Layout }>("layouts"),
      ]);
      return {
        exportedAt: new Date().toISOString(), workspace: { id: org, name: ws.name }, settings,
        customers: customers.map(toCustomer), items: items.map(toItem), documents: docs.map(toDoc), payments: pays.map(toPayment), letterheads: lhs,
        layouts: layouts.map((l) => ({ docType: l.doc_type, version: l.version, isActive: l.is_active, data: l.data })),
      };
    },
    async deleteWorkspace(confirm) {
      const res = await fetch("/api/workspace/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orgId: org, confirm }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Could not delete the workspace.");
      return { filesLeft: !!j.filesLeft };
    },
    async deleteAccount() {
      const res = await fetch("/api/account/delete", { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Could not delete your account.");
      await sb().auth.signOut().catch(() => {});
    },
    async documentPdf(doc) {
      if (!doc.pdfPath) throw new Error("This document has no PDF yet.");
      const { data, error } = await sb().storage.from("files").download(doc.pdfPath);
      if (error || !data) throw friendly(error, "Could not download the PDF.");
      return new Uint8Array(await data.arrayBuffer());
    },
  };
  return store;
}
