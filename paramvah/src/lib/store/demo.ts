"use client";
import { fyOf, todayIso } from "../dates";
import type { DocDraft } from "../document";
import { defaultLayout, validateLayout, type Layout } from "../layout";
import { formatDocNo, layoutTypeOf, type DocType, type LayoutType } from "../numbering";
import { A4 } from "../pdf/model";
import { validateCustomer, validateItem, type Customer, type Item } from "../records";
import { demoSettings, SECTIONS, validateSection, type SectionKey, type Settings } from "../settings";
import { idbClear, idbGet, idbSet } from "./idb";
import { round2 } from "../money";
import { validateMargins, type Checklist, type DocRecord, type DraftRecord, type Invite, type Letterhead, type Member, type Payment, type Store, type ShareLink } from "./types";

/**
 * Demo store: everything lives in this browser (localStorage + IndexedDB).
 * Nothing is sent to a server, so visitors can try every feature safely.
 */
const KEY = "paramvah-demo-v1";
type DemoState = {
  settings: Settings;
  letterheads: Letterhead[];
  counters: Record<string, number>;
  log: { at: string; action: string; details?: Record<string, unknown> }[];
  customers: Customer[];
  items: Item[];
  drafts: DraftRecord[];
  documents: DocRecord[];
  layouts: Partial<Record<LayoutType, Layout>>;
  payments: Payment[];
  workspaceName?: string;
  members: Member[];
  invites: Invite[];
  shareLinks?: (ShareLink & { docId: string })[];
};

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms)); // makes loading states visible, like the real app
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function sampleCustomers(): Customer[] {
  const c = (name: string, gstin: string, stateCode: string, billingAddress: string, contactPerson = "", phone = ""): Customer =>
    ({ id: id(), name, contactPerson, gstin, stateCode, billingAddress, shippingAddress: "", email: "", phone, notes: "", archived: false, updatedAt: now() });
  return [
    c("Coastal Homes Pvt Ltd", "29AAGCC1234K1ZN", "29", "3rd Floor, Bunts Hostel Road\nMangaluru 575003", "Ravi Shetty", "+91 98450 11111"),
    c("Sunrise Hospital Trust", "", "29", "NH 66, Surathkal\nMangaluru 575014", "Admin Office"),
    c("Malabar Retail LLP", "32AAQFM4321P1ZY", "32", "MG Road, Kasaragod\nKerala 671121", "Anil K"),
  ];
}
function sampleItems(): Item[] {
  const i = (name: string, unit: string, rate: number, hsnSac = "9954", gstRate: number | null = 18): Item =>
    ({ id: id(), name, description: "", hsnSac, unit, rate, gstRate, archived: false, updatedAt: now() });
  return [
    i("Earthwork excavation in ordinary soil", "cum", 420), i("PCC 1:4:8 below footings", "cum", 5200),
    i("RCC M20 incl. shuttering", "cum", 7850), i("Steel reinforcement Fe500D", "kg", 78),
    i("Solid block masonry 200 mm", "sqm", 980), i("Internal plastering 12 mm", "sqm", 310),
    i("Vitrified tiles 600 × 600", "sqm", 1150), i("Terrace waterproofing", "sqm", 640), i("Labour – mason", "day", 1100),
  ];
}

function load(): DemoState {
  let s: Partial<DemoState> = {};
  try { const raw = localStorage.getItem(KEY); if (raw) s = JSON.parse(raw); } catch { /* start fresh */ }
  return {
    settings: s.settings ?? demoSettings(), letterheads: s.letterheads ?? [], counters: s.counters ?? {}, log: s.log ?? [],
    customers: s.customers ?? sampleCustomers(), items: s.items ?? sampleItems(), drafts: s.drafts ?? [], documents: s.documents ?? [],
    layouts: s.layouts ?? {},
    payments: s.payments ?? [],
    workspaceName: s.workspaceName,
    members: s.members ?? [
      { userId: "demo-you", email: "you@demo.example", role: "owner", joinedAt: now(), isMe: true },
      { userId: "demo-acct", email: "accounts@northwind.example", role: "accountant", joinedAt: now(), isMe: false },
      { userId: "demo-sales", email: "sales@northwind.example", role: "sales", joinedAt: now(), isMe: false },
    ],
    invites: s.invites ?? [],
    // documents saved by earlier versions of the demo lack these fields
    ...(s.documents ? { documents: s.documents.map((d) => Object.assign({ dueDate: d.snapshot?.draft.dueDate || null, cancelReason: null, sourceDocId: null, revisionOf: null, credited: 0 }, d) as DocRecord) } : {}),
  };
}
function save(s: DemoState) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); }
  catch { throw new Error("This browser's storage for the demo is full. Use “Reset demo” on the dashboard."); }
}

async function ensureSeed(): Promise<DemoState> {
  const s = load();
  if (s.letterheads.length === 0) {
    const res = await fetch("/demo/northwind-letterhead.pdf");
    const bytes = new Uint8Array(await res.arrayBuffer());
    const lid = "demo-lh-1";
    await idbSet(lid, bytes);
    s.letterheads.push({
      id: lid, version: 1, label: "Northwind letterhead (sample)", sourceType: "pdf", filePath: lid,
      page: A4, margins: { top: 50, bottom: 20, left: 16, right: 16 }, isActive: true, createdAt: now(),
    });
    save(s);
  }
  return s;
}

const strip = (d: DocRecord): DocRecord => { const { snapshot: _s, ...rest } = d; void _s; return rest; };

/** Same rule as the database's settle_status(). */
function settleStatus(paid: number, credited: number, total: number): DocRecord["status"] {
  if (credited > 0 && credited + 0.005 >= total) return "credited";
  if (paid > 0 && paid + credited + 0.005 >= total) return "paid";
  return paid > 0 ? "partially_paid" : "issued";
}

export function createDemoStore(): Store {
  const store: Store = {
    mode: "demo",
    basePath: "/demo",
    async userLabel() { return "Your changes stay in this browser."; },
    async getSettings() { await delay(60); return (await ensureSeed()).settings; },
    async saveSettings<K extends SectionKey>(section: K, value: unknown) {
      await delay();
      if (!SECTIONS.includes(section)) throw new Error("Unknown settings section.");
      const s = await ensureSeed();
      s.settings = { ...s.settings, [section]: validateSection(section, value) };
      s.log.push({ at: now(), action: "settings.save", details: { section } });
      save(s);
      return s.settings;
    },
    async nextNumber(docType: DocType, isoDate: string) {
      const s = await ensureSeed();
      const fy = fyOf(isoDate || todayIso());
      const seq = (s.counters[`${docType}|${fy.short}`] ?? 0) + 1;
      return { docNo: formatDocNo(s.settings.numbering[docType], fy, seq), seq, fy: fy.short };
    },
    async setNextNumber(docType: DocType, next: number, isoDate: string) {
      await delay();
      const s = await ensureSeed();
      const fy = fyOf(isoDate || todayIso());
      const key = `${docType}|${fy.short}`;
      const cur = s.counters[key] ?? 0;
      if (!Number.isInteger(next) || next < 1) throw new Error("Enter a whole number of 1 or more.");
      if (next <= cur) throw new Error(`Number ${cur} is already used. The next number must be ${cur + 1} or higher.`);
      s.counters[key] = next - 1;
      save(s);
      return store.nextNumber(docType, isoDate);
    },
    async listLetterheads() { return [...(await ensureSeed()).letterheads].sort((a, b) => b.version - a.version); },
    async addLetterhead(input) {
      await delay();
      const s = await ensureSeed();
      const version = s.letterheads.reduce((m, l) => Math.max(m, l.version), 0) + 1;
      const lid = `demo-lh-${version}-${Date.now()}`;
      const margins = validateMargins(input.margins, input.page);
      await idbSet(lid, input.pdf); // file first; the record is written only if this succeeds
      const lh: Letterhead = {
        id: lid, version, label: input.label || `Letterhead v${version}`, sourceType: input.sourceType, filePath: lid,
        page: input.page, margins, isActive: false, createdAt: now(),
      };
      s.letterheads.push(lh);
      if (input.makeActive || !s.letterheads.some((l) => l.isActive)) s.letterheads.forEach((l) => (l.isActive = l.id === lid));
      save(s);
      return { ...lh, isActive: s.letterheads.find((l) => l.id === lid)!.isActive };
    },
    async updateLetterheadMargins(lid, margins) {
      await delay();
      const s = await ensureSeed();
      const lh = s.letterheads.find((l) => l.id === lid);
      if (!lh) throw new Error("Letterhead not found.");
      lh.margins = validateMargins(margins, lh.page);
      save(s);
      return lh;
    },
    async activateLetterhead(lid) {
      await delay();
      const s = await ensureSeed();
      if (!s.letterheads.some((l) => l.id === lid)) throw new Error("Letterhead not found.");
      s.letterheads.forEach((l) => (l.isActive = l.id === lid));
      save(s);
    },
    async letterheadBytes(lh) {
      const b = await idbGet(lh.filePath);
      if (!b) throw new Error("Letterhead file missing in this browser. Use “Reset demo” to restore the sample.");
      return b;
    },
    async logEvent(action, details) {
      const s = load();
      s.log.push({ at: now(), action, details });
      save(s);
    },
    async checklist(): Promise<Checklist> {
      const s = await ensureSeed();
      return {
        business: !!(s.settings.business.legalName && s.settings.business.gstin),
        bank: !!(s.settings.bank.accountNumber && s.settings.bank.ifsc),
        letterhead: s.letterheads.some((l) => l.isActive),
        tested: s.log.some((e) => e.action === "letterhead.tested"),
      };
    },
    async signOut() { /* nothing to sign out of */ },
    async reset() { localStorage.removeItem(KEY); await idbClear(); },

    // ---- customers & items ----
    async listCustomers(includeArchived = false) {
      await delay(60);
      return load().customers.filter((c) => includeArchived || !c.archived).sort((a, b) => a.name.localeCompare(b.name));
    },
    async saveCustomer(c) {
      await delay();
      const s = load();
      const clean = validateCustomer(c);
      if (c.id) {
        const i = s.customers.findIndex((x) => x.id === c.id);
        if (i < 0) throw new Error("Customer not found.");
        s.customers[i] = { ...s.customers[i], ...clean, archived: s.customers[i].archived, updatedAt: now() };
        save(s); return s.customers[i];
      }
      const rec = { ...clean, id: id(), updatedAt: now() };
      s.customers.push(rec); save(s); return rec;
    },
    async setCustomerArchived(cid, archived) {
      await delay();
      const s = load(); const c = s.customers.find((x) => x.id === cid);
      if (!c) throw new Error("Customer not found.");
      c.archived = archived; save(s);
    },
    async listItems(includeArchived = false) {
      await delay(60);
      return load().items.filter((c) => includeArchived || !c.archived).sort((a, b) => a.name.localeCompare(b.name));
    },
    async importCustomers(rows) {
      await delay(200);
      const s = load();
      const clean = rows.map((r) => ({ ...validateCustomer(r), id: id(), updatedAt: now() }));
      s.customers.push(...clean); save(s);
      return clean.length;
    },
    async importItems(rows) {
      await delay(200);
      const s = load();
      const clean = rows.map((r) => ({ ...validateItem(r, s.settings.gst.rates), id: id(), updatedAt: now() }));
      s.items.push(...clean); save(s);
      return clean.length;
    },
    async saveItem(it) {
      await delay();
      const s = load();
      const clean = validateItem(it, s.settings.gst.rates);
      if (it.id) {
        const i = s.items.findIndex((x) => x.id === it.id);
        if (i < 0) throw new Error("Item not found.");
        s.items[i] = { ...s.items[i], ...clean, archived: s.items[i].archived, updatedAt: now() };
        save(s); return s.items[i];
      }
      const rec = { ...clean, id: id(), updatedAt: now() };
      s.items.push(rec); save(s); return rec;
    },
    async setItemArchived(iid, archived) {
      await delay();
      const s = load(); const c = s.items.find((x) => x.id === iid);
      if (!c) throw new Error("Item not found.");
      c.archived = archived; save(s);
    },

    // ---- layouts & drafts ----
    async getLayout(docType) { const lt = layoutTypeOf(docType); return load().layouts[lt] ?? defaultLayout(lt); },
    async saveLayout(docType, layout) {
      await delay();
      const errs = validateLayout(layout);
      if (errs.length) throw new Error(errs.join(" "));
      const s = load();
      const saved = { ...layout, version: (s.layouts[docType]?.version ?? 0) + 1 };
      s.layouts[docType] = saved;
      s.log.push({ at: now(), action: "layout.save", details: { docType, version: saved.version } });
      save(s);
      return saved;
    },
    async listDrafts() { return [...load().drafts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); },
    async getDraft(did) {
      const d = load().drafts.find((x) => x.id === did);
      if (!d) throw new Error("Draft not found. It may have been issued or deleted.");
      return d;
    },
    async saveDraft(d: DocDraft) {
      const s = load();
      const did = d.draftId || id();
      const rec: DraftRecord = { id: did, docType: d.docType, data: { ...d, draftId: did }, updatedAt: now() };
      const i = s.drafts.findIndex((x) => x.id === did);
      if (i >= 0) s.drafts[i] = rec; else s.drafts.push(rec);
      save(s);
      return did;
    },
    async deleteDraft(did) { const s = load(); s.drafts = s.drafts.filter((x) => x.id !== did); save(s); },

    // ---- documents ----
    async issueDocument(snap) {
      await delay(250);
      const s = load(); // work on a copy; written once at the end, so a failure saves nothing
      const d = snap.draft;
      const src = d.links?.sourceDocId ? s.documents.find((x) => x.id === d.links!.sourceDocId) : undefined;
      if (d.docType === "credit_note") {
        if (!src || src.docType !== "invoice") throw new Error("The invoice for this credit note was not found.");
        if (["cancelled", "superseded"].includes(src.status)) throw new Error(`Invoice ${src.docNo} is ${src.status}; a credit note can't be made against it.`);
        if (d.date < src.date) throw new Error(`The credit note date can't be before the invoice date (${src.date.split("-").reverse().join("-")}).`);
        const room = round2(src.grandTotal - (src.credited ?? 0));
        if (snap.computed.grandTotal <= 0) throw new Error("The credit amount must be more than zero.");
        if (snap.computed.grandTotal > room + 0.005) throw new Error(`That is more than can still be credited on invoice ${src.docNo} (₹${room.toFixed(2)}).`);
      } else if (d.links?.sourceDocId) {
        if (!src || src.docType !== "quotation") throw new Error("The quotation to convert was not found.");
        if (["converted", "cancelled", "superseded"].includes(src.status)) throw new Error(`Quotation ${src.docNo} is already ${src.status}.`);
      }
      const old = d.links?.revisionOfId ? s.documents.find((x) => x.id === d.links!.revisionOfId) : undefined;
      if (d.links?.revisionOfId) {
        if (!old || old.docType !== "invoice") throw new Error("The invoice to revise was not found.");
        if (["cancelled", "superseded"].includes(old.status)) throw new Error(`Invoice ${old.docNo} is already ${old.status}.`);
        if (old.paid > 0) throw new Error(`Invoice ${old.docNo} has payments recorded. Remove them first, then record them on the revised invoice.`);
        if ((old.credited ?? 0) > 0) throw new Error(`Invoice ${old.docNo} has credit notes. Cancel them first, or keep the invoice and use credit notes instead.`);
      }
      const fy = fyOf(d.date);
      const key = `${d.docType}|${fy.short}`;
      const used = Math.max(s.counters[key] ?? 0, ...s.documents.filter((x) => x.docType === d.docType && x.fy === fy.short).map((x) => x.seq));
      const seq = used + 1;
      const docNo = formatDocNo(s.settings.numbering[d.docType], fy, seq);
      if (s.documents.some((x) => x.docNo === docNo)) throw new Error(`Number ${docNo} is already used by another document. Use a different prefix for each document type.`);
      const rec: DocRecord = {
        id: id(), docType: d.docType, docNo, fy: fy.short, seq, date: d.date, customerId: d.customerId, customerName: d.billTo.name.trim(),
        subtotal: snap.computed.subtotal, taxTotal: snap.computed.taxTotal, grandTotal: snap.computed.grandTotal, paid: 0, credited: 0,
        status: "issued", pdfPath: null, createdAt: now(), snapshot: { schema: 1, ...snap, draft: { ...d, draftId: null } },
        dueDate: d.docType === "credit_note" ? null : d.dueDate || null, cancelReason: null, sourceDocId: src?.id ?? null, revisionOf: old?.id ?? null,
      };
      s.documents.push(rec);
      if (src && d.docType === "credit_note") {
        src.credited = round2((src.credited ?? 0) + rec.grandTotal);
        src.status = settleStatus(src.paid, src.credited, src.grandTotal);
      } else if (src) src.status = "converted";
      if (old) old.status = "superseded";
      s.counters[key] = seq;
      if (d.draftId) s.drafts = s.drafts.filter((x) => x.id !== d.draftId);
      s.log.push({ at: now(), action: "document.issue", details: { docNo } });
      save(s);
      return rec;
    },
    async attachPdf(doc, pdf) {
      const s = load();
      const rec = s.documents.find((x) => x.id === doc.id);
      if (!rec) throw new Error("Document not found.");
      if (rec.pdfPath) throw new Error("This document already has a PDF.");
      const path = `doc-pdf-${doc.id}`;
      await idbSet(path, pdf);
      rec.pdfPath = path; save(s);
      return rec;
    },
    async listDocuments(opts = {}) {
      await delay(60);
      return load().documents.filter((d) => (!opts.docType || d.docType === opts.docType) && (!opts.sourceDocId || d.sourceDocId === opts.sourceDocId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, opts.limit ?? 1000).map(strip);
    },
    async getDocument(did) {
      const d = load().documents.find((x) => x.id === did);
      if (!d) throw new Error("Document not found.");
      return d;
    },
    async listPayments(docId) {
      await delay(60);
      return load().payments.filter((p) => !docId || p.docId === docId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    },
    async recordPayment(docId, p) {
      await delay();
      const s = load();
      const d = s.documents.find((x) => x.id === docId);
      if (!d || d.docType !== "invoice") throw new Error("Invoice not found.");
      if (["cancelled", "superseded"].includes(d.status)) throw new Error(`Invoice ${d.docNo} is ${d.status}; payments can't be added.`);
      const amount = round2(Number(p.amount));
      if (!p.date) throw new Error("Enter the payment date.");
      if (!(amount > 0)) throw new Error("Enter an amount greater than zero.");
      if (d.paid + (d.credited ?? 0) + amount > d.grandTotal + 0.005) throw new Error(`That is more than the balance of ₹${Math.max(0, d.grandTotal - d.paid - (d.credited ?? 0)).toFixed(2)}.`);
      s.payments.push({ id: id(), docId, date: p.date, amount, mode: p.mode, reference: p.reference, note: p.note, createdAt: now() });
      d.paid = round2(d.paid + amount);
      d.status = settleStatus(d.paid, d.credited ?? 0, d.grandTotal);
      save(s); return d;
    },
    async deletePayment(pid) {
      await delay();
      const s = load();
      const pay = s.payments.find((x) => x.id === pid);
      if (!pay) throw new Error("Payment not found.");
      const d = s.documents.find((x) => x.id === pay.docId)!;
      if (["cancelled", "superseded"].includes(d.status)) throw new Error(`Invoice ${d.docNo} is ${d.status}.`);
      s.payments = s.payments.filter((x) => x.id !== pid);
      d.paid = round2(s.payments.filter((x) => x.docId === d.id).reduce((a, x) => a + x.amount, 0));
      d.status = settleStatus(d.paid, d.credited ?? 0, d.grandTotal);
      save(s); return d;
    },
    async cancelDocument(docId, reason) {
      await delay();
      const s = load();
      const d = s.documents.find((x) => x.id === docId);
      if (!d) throw new Error("Document not found.");
      if (!reason.trim()) throw new Error("Please give a reason for cancelling.");
      if (["cancelled", "superseded"].includes(d.status)) throw new Error(`${d.docNo} is already ${d.status}.`);
      if (d.paid > 0) throw new Error(`${d.docNo} has payments recorded. Remove them before cancelling.`);
      if (d.docType === "invoice" && (d.credited ?? 0) > 0) throw new Error(`${d.docNo} has credit notes. Cancel those first.`);
      d.status = "cancelled"; d.cancelReason = reason.trim();
      const inv = d.docType === "credit_note" && d.sourceDocId ? s.documents.find((x) => x.id === d.sourceDocId) : undefined;
      if (inv) {
        inv.credited = Math.max(0, round2((inv.credited ?? 0) - d.grandTotal));
        if (!["cancelled", "superseded"].includes(inv.status)) inv.status = settleStatus(inv.paid, inv.credited, inv.grandTotal);
      }
      save(s); return d;
    },
    async setQuotationStatus(docId, status) {
      await delay();
      const s = load();
      const d = s.documents.find((x) => x.id === docId);
      if (!d || d.docType !== "quotation") throw new Error("Quotation not found.");
      if (["converted", "cancelled", "superseded"].includes(d.status)) throw new Error(`${d.docNo} is ${d.status} and can't be changed.`);
      d.status = status; save(s); return d;
    },
    // ---- workspace & team (simulated in the demo) ----
    workspace: { id: "demo", name: load().workspaceName ?? "Northwind Builders", role: "owner" },
    async renameWorkspace(name) { const s = load(); s.workspaceName = name.trim() || s.workspaceName; save(s); },
    async listMembers() { await delay(60); return load().members; },
    async listInvites() { await delay(60); return load().invites; },
    async createInvite(email, role) {
      await delay();
      const s = load();
      const e = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error("Enter a valid email address.");
      if (s.members.some((m) => m.email.toLowerCase() === e)) throw new Error(`${e} is already in this workspace.`);
      s.invites = s.invites.map((i) => (i.email === e && i.status === "pending" ? { ...i, status: "revoked" } : i));
      s.invites.unshift({ id: id(), email: e, role, createdAt: now(), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), status: "pending" });
      save(s);
      return `${window.location.origin}/invite/demo-${id().slice(0, 8)}`;
    },
    async revokeInvite(iid) { const s = load(); s.invites = s.invites.map((i) => (i.id === iid ? { ...i, status: "revoked" } : i)); save(s); },
    async changeRole(userId, role) {
      await delay(); const s = load();
      const m = s.members.find((x) => x.userId === userId);
      if (!m) throw new Error("Member not found.");
      if (m.role === "owner") throw new Error("The owner's role can't be changed.");
      m.role = role; save(s);
    },
    async removeMember(userId) {
      await delay(); const s = load();
      const m = s.members.find((x) => x.userId === userId);
      if (m?.role === "owner") throw new Error("The owner can't be removed.");
      s.members = s.members.filter((x) => x.userId !== userId); save(s);
    },
    async uploadLogo(png) { const key = `demo-logo-${Date.now()}`; await idbSet(key, png); return key; },
    async fileBytes(path) { const b = await idbGet(path); if (!b) throw new Error("File not found in this browser."); return b; },

    // ---- sharing, export, deletion (simulated) ----
    async listShareLinks(docId) { return (load().shareLinks ?? []).filter((l) => l.docId === docId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
    async createShareLink(docId, days) {
      await delay();
      if (!(days >= 1 && days <= 180)) throw new Error("Choose how long the link should work (1 to 180 days).");
      const s = load();
      const lid = id();
      (s.shareLinks ??= []).push({ id: lid, docId, createdAt: now(), expiresAt: new Date(Date.now() + days * 864e5).toISOString(), revokedAt: null, views: 0, lastViewedAt: null });
      save(s);
      return `${window.location.origin}/d/demo-${lid.slice(0, 8)}`;
    },
    async revokeShareLink(lid) { const s = load(); const l = (s.shareLinks ?? []).find((x) => x.id === lid); if (l) l.revokedAt ??= now(); save(s); },
    async exportRecords() {
      await delay();
      const s = load();
      return {
        exportedAt: now(), workspace: { id: "demo", name: s.workspaceName ?? "Northwind Builders" }, settings: s.settings,
        customers: s.customers, items: s.items, documents: s.documents, payments: s.payments, letterheads: s.letterheads,
        layouts: (Object.entries(s.layouts) as [LayoutType, Layout][]).map(([docType, data]) => ({ docType, version: data.version ?? 1, isActive: true, data })),
      };
    },
    async deleteWorkspace(confirm) {
      const name = load().workspaceName ?? "Northwind Builders";
      if (confirm.trim() !== name) throw new Error("Type the workspace name exactly to confirm.");
      localStorage.removeItem(KEY); await idbClear();
      return { filesLeft: false };
    },
    async deleteAccount() { throw new Error("There's no account in the demo. Use “Reset demo” to clear it."); },
    async documentPdf(doc) {
      if (!doc.pdfPath) throw new Error("This document has no PDF yet.");
      const b = await idbGet(doc.pdfPath);
      if (!b) throw new Error("PDF not found in this browser.");
      return b;
    },
  };
  return store;
}
