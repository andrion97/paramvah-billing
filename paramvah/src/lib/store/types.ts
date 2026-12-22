import type { DocDraft, DocSnapshot } from "../document";
import type { Layout } from "../layout";
import type { DocType, LayoutType } from "../numbering";
import type { Customer, Item } from "../records";
import type { Margins, PageSize } from "../pdf/model";
import type { SectionKey, Settings } from "../settings";

export type Mode = "live" | "demo";
export type Role = "owner" | "admin" | "accountant" | "sales";
export type Workspace = { id: string; name: string; role: Role; /** Set when the platform admin has suspended it: the reason. */ suspended?: string | null };
export type Member = { userId: string; email: string; role: Role; joinedAt: string; isMe: boolean };
export type Invite = { id: string; email: string; role: Role; createdAt: string; expiresAt: string; status: "pending" | "accepted" | "revoked" | "expired" };

export type Letterhead = {
  id: string;
  version: number;
  label: string;
  sourceType: "pdf" | "images" | "builder";
  filePath: string;
  page: PageSize;
  margins: Margins;
  isActive: boolean;
  createdAt: string;
};

export type Checklist = { business: boolean; bank: boolean; letterhead: boolean; tested: boolean };
export type NextNumber = { docNo: string; seq: number; fy: string };

export type DocStatus = "issued" | "sent" | "accepted" | "rejected" | "converted" | "partially_paid" | "paid" | "credited" | "cancelled" | "superseded";
export type DocRecord = {
  id: string; docType: DocType; docNo: string; fy: string; seq: number; date: string;
  customerId: string | null; customerName: string; subtotal: number; taxTotal: number; grandTotal: number; paid: number;
  /** Invoices: total of credit notes against it (not cancelled). */
  credited: number;
  status: DocStatus; pdfPath: string | null; createdAt: string; snapshot?: DocSnapshot;
  dueDate: string | null; cancelReason: string | null; sourceDocId: string | null; revisionOf: string | null;
};
export type ShareLink = { id: string; createdAt: string; expiresAt: string; revokedAt: string | null; views: number; lastViewedAt: string | null };
/** Everything in a workspace, for the export ZIP. */
export type ExportBundle = {
  exportedAt: string; workspace: { id: string; name: string };
  settings: Settings; customers: Customer[]; items: Item[]; documents: DocRecord[]; payments: Payment[];
  letterheads: Letterhead[]; layouts: { docType: LayoutType; version: number; isActive: boolean; data: Layout }[];
};

export type Payment = { id: string; docId: string; date: string; amount: number; mode: string; reference: string; note: string; createdAt: string };
export type PaymentInput = { date: string; amount: number; mode: string; reference: string; note: string };
export const PAYMENT_MODES = ["UPI", "Bank transfer", "Cash", "Cheque", "Card", "Other"];
export type DraftRecord = { id: string; docType: DocType; data: DocDraft; updatedAt: string };

/** Everything the UI needs. Implemented by Supabase (live) and by the browser (demo). */
export interface Store {
  mode: Mode;
  basePath: "/app" | "/demo";
  userLabel(): Promise<string>;
  getSettings(): Promise<Settings>;
  saveSettings<K extends SectionKey>(section: K, value: unknown): Promise<Settings>;
  nextNumber(docType: DocType, isoDate: string): Promise<NextNumber>;
  setNextNumber(docType: DocType, next: number, isoDate: string): Promise<NextNumber>;
  listLetterheads(): Promise<Letterhead[]>;
  addLetterhead(input: { label: string; sourceType: "pdf" | "images" | "builder"; pdf: Uint8Array; page: PageSize; margins: Margins; makeActive: boolean }): Promise<Letterhead>;
  updateLetterheadMargins(id: string, margins: Margins): Promise<Letterhead>;
  activateLetterhead(id: string): Promise<void>;
  letterheadBytes(lh: Letterhead): Promise<Uint8Array>;
  logEvent(action: string, details?: Record<string, unknown>): Promise<void>;
  checklist(): Promise<Checklist>;

  // Phase 2: customers, items, layouts, drafts, documents
  listCustomers(includeArchived?: boolean): Promise<Customer[]>;
  saveCustomer(c: Partial<Customer> & { id?: string }): Promise<Customer>;
  setCustomerArchived(id: string, archived: boolean): Promise<void>;
  listItems(includeArchived?: boolean): Promise<Item[]>;
  saveItem(i: Partial<Item> & { id?: string }): Promise<Item>;
  setItemArchived(id: string, archived: boolean): Promise<void>;
  /** Adds many at once (already validated). All or nothing. Returns how many were added. */
  importCustomers(rows: Omit<Customer, "id" | "updatedAt">[]): Promise<number>;
  importItems(rows: Omit<Item, "id" | "updatedAt">[]): Promise<number>;
  getLayout(docType: DocType): Promise<Layout>;
  /** Saves as a new version and makes it active. Old documents keep their own copy. */
  saveLayout(docType: LayoutType, layout: Layout): Promise<Layout>;
  listDrafts(): Promise<DraftRecord[]>;
  getDraft(id: string): Promise<DraftRecord>;
  saveDraft(d: DocDraft): Promise<string>;
  deleteDraft(id: string): Promise<void>;
  /** Assigns the number and saves the document in one step. Nothing is saved if it fails. */
  issueDocument(snapshot: Omit<DocSnapshot, "schema">): Promise<DocRecord>;
  /** Stores the PDF of an issued document (once). */
  attachPdf(doc: DocRecord, pdf: Uint8Array): Promise<DocRecord>;
  listDocuments(opts?: { limit?: number; docType?: DocType; sourceDocId?: string }): Promise<DocRecord[]>;
  getDocument(id: string): Promise<DocRecord>;
  documentPdf(doc: DocRecord): Promise<Uint8Array>;

  // Phase 4: payments, cancelling, quotation status
  listPayments(docId?: string): Promise<Payment[]>;
  recordPayment(docId: string, p: PaymentInput): Promise<DocRecord>;
  deletePayment(paymentId: string): Promise<DocRecord>;
  cancelDocument(docId: string, reason: string): Promise<DocRecord>;
  setQuotationStatus(docId: string, status: "issued" | "sent" | "accepted" | "rejected"): Promise<DocRecord>;

  // Foundation: workspace, team and brand
  workspace: Workspace;
  renameWorkspace(name: string): Promise<void>;
  listMembers(): Promise<Member[]>;
  listInvites(): Promise<Invite[]>;
  /** Returns the invite link to share (shown once). */
  createInvite(email: string, role: Exclude<Role, "owner">): Promise<string>;
  revokeInvite(id: string): Promise<void>;
  changeRole(userId: string, role: Exclude<Role, "owner">): Promise<void>;
  removeMember(userId: string): Promise<void>;
  /** Stores a PNG logo; returns its path (save it in Settings → appearance.logoPath). */
  uploadLogo(png: Uint8Array): Promise<string>;
  fileBytes(path: string): Promise<Uint8Array>;
  signOut(): Promise<void>;

  // Foundation part 3: sharing, export, deletion
  listShareLinks(docId: string): Promise<ShareLink[]>;
  /** Returns the full link to send (shown once). */
  createShareLink(docId: string, days: number): Promise<string>;
  revokeShareLink(id: string): Promise<void>;
  exportRecords(): Promise<ExportBundle>;
  /** Owner only. `confirm` must be the workspace name. */
  deleteWorkspace(confirm: string): Promise<{ filesLeft: boolean }>;
  deleteAccount(): Promise<void>;
  /** Demo only: wipe local data. */
  reset?(): Promise<void>;
}

export function validateMargins(m: Margins, page: PageSize): Margins {
  const n = (x: unknown) => Math.round(Math.max(0, Math.min(200, Number(x) || 0)) * 10) / 10;
  const out = { top: n(m.top), bottom: n(m.bottom), left: n(m.left), right: n(m.right) };
  const MMpt = 72 / 25.4;
  if ((out.top + out.bottom) * MMpt > page.height - 150) throw new Error("Top and bottom margins leave too little room for content.");
  if ((out.left + out.right) * MMpt > page.width - 200) throw new Error("Left and right margins leave too little room for content.");
  return out;
}
