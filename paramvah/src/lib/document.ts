/**
 * Quotation/invoice drafts, calculations (GST, totals, round-off) and conversion to a print model.
 * Pure functions — shared by the live app, the demo and the tests.
 */
import { addDays, dmy, isIsoDate, todayIso } from "./dates";
import { isValidGstin, stateName, taxMode, type TaxMode } from "./gst";
import { calcOrder, evalFormula, isNumeric, type Layout } from "./layout";
import { amountInWords, formatINR, round2 } from "./money";
import type { DocType } from "./numbering";
import type { RenderModel } from "./pdf/model";
import type { Settings } from "./settings";
import { qrRows, UPI_AMOUNT_LIMIT, upiLink } from "./upi";

export type Party = { name: string; address: string; gstin: string; stateCode: string; phone: string; email: string };
export type DraftRow = { id: string; itemId?: string | null; cells: Record<string, string> };
export type DocDraft = {
  draftId?: string | null;
  docType: DocType;
  date: string; // YYYY-MM-DD
  dueDate: string; // valid-until (quotation) or due date (invoice); "" for none
  customerId: string | null;
  billTo: Party;
  shipTo: { name: string; address: string } | null;
  placeOfSupply: string; // state code
  header: Record<string, string>;
  rows: DraftRow[];
  sectionText: Record<string, string>; // terms, notes, custom sections
  /** Charge GST on this document. Missing (older drafts) = yes. Only applies when you're GST-registered. */
  withGst?: boolean;
  /** Set when this draft converts a quotation or revises an invoice. */
  links?: { sourceDocId?: string; sourceDocNo?: string; revisionOfId?: string; revisionOfNo?: string; revisionOfDate?: string; sourceDocDate?: string };
  /** Credit notes only: why the credit is given (printed on the note). */
  reason?: string;
};

/** Whether GST is charged on this document: registered (regular) AND GST on in Settings AND switched on for this document. */
export const gstApplies = (d: Pick<DocDraft, "withGst">, s: SettingsForDoc) =>
  s.gst.enabled && s.gst.registrationType === "regular" && d.withGst !== false;

export type SettingsForDoc = Pick<Settings, "business" | "bank" | "gst" | "appearance">;

export const emptyParty = (): Party => ({ name: "", address: "", gstin: "", stateCode: "", phone: "", email: "" });
export const rowId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));

export function blankRow(layout: Layout, s: SettingsForDoc): DraftRow {
  const cells: Record<string, string> = {};
  for (const c of layout.columns) {
    if (c.role === "hsn") cells[c.id] = s.gst.defaultCode || "";
    else if (c.role === "gstRate") cells[c.id] = String(s.gst.defaultRate);
    else if (c.type === "dropdown") cells[c.id] = c.options?.[0] ?? "";
    else cells[c.id] = "";
  }
  return { id: rowId(), itemId: null, cells };
}

export function newDraft(docType: DocType, settings: Settings, layout: Layout): DocDraft {
  const date = todayIso();
  const days = docType === "quotation" ? settings.terms.quotationValidityDays : docType === "invoice" ? settings.terms.invoiceDueDays : 0;
  return {
    draftId: null,
    docType,
    date,
    dueDate: days > 0 ? addDays(date, days) : "",
    customerId: null,
    billTo: emptyParty(),
    shipTo: null,
    placeOfSupply: settings.business.stateCode,
    header: Object.fromEntries(layout.headerFields.map((f) => [f.id, ""])),
    rows: [blankRow(layout, settings)],
    sectionText: { terms: docType === "quotation" ? settings.terms.quotation : docType === "invoice" ? settings.terms.invoice : "", notes: "" },
    withGst: true,
  };
}

/** "1,23,456.50", "₹ 500", "18%" -> number. Empty -> 0. Not a number -> NaN. */
export function parseNum(s: string | undefined | null): number {
  const t = String(s ?? "").replace(/[₹,%\s]/g, "");
  if (t === "") return 0;
  return /^-?\d*\.?\d+$/.test(t) ? Number(t) : NaN;
}

const isBlankRow = (r: DraftRow, layout: Layout) =>
  layout.columns.every((c) => c.type === "serial" || c.type === "calculated" || c.role === "hsn" || c.role === "gstRate" || c.type === "dropdown" || !String(r.cells[c.id] ?? "").trim());

export type TaxLine = { rate: number; taxable: number; cgst: number; sgst: number; igst: number };
export type Computed = {
  rows: { index: number; values: Record<string, number>; amount: number; gstRate: number }[];
  subtotal: number;
  taxLines: TaxLine[];
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
  mode: TaxMode;
  taxEnabled: boolean;
};

export function computeDocument(draft: DocDraft, layout: Layout, s: SettingsForDoc): Computed {
  const taxEnabled = gstApplies(draft, s);
  const mode = taxMode(s.business.stateCode, draft.placeOfSupply || s.business.stateCode);
  const order = calcOrder(layout);
  const rows: Computed["rows"] = [];
  draft.rows.forEach((r, index) => {
    if (isBlankRow(r, layout)) return;
    const values: Record<string, number> = {};
    for (const c of layout.columns) if (isNumeric(c) && c.type !== "calculated") values[c.id] = parseNum(r.cells[c.id]) || 0;
    for (const c of order) values[c.id] = round2(evalFormula(c.formula, values));
    const amount = round2(values[layout.totalsColumn] ?? 0);
    const gstRate = !taxEnabled ? 0 : layout.gstColumn ? parseNum(r.cells[layout.gstColumn]) || 0 : s.gst.defaultRate;
    rows.push({ index, values, amount, gstRate });
  });
  const subtotal = round2(rows.reduce((a, r) => a + r.amount, 0));
  const groups = new Map<number, number>();
  rows.forEach((r) => groups.set(r.gstRate, round2((groups.get(r.gstRate) ?? 0) + r.amount)));
  const taxLines: TaxLine[] = taxEnabled
    ? [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([rate, taxable]) => {
        if (mode === "IGST") return { rate, taxable, cgst: 0, sgst: 0, igst: round2((taxable * rate) / 100) };
        const half = round2((taxable * rate) / 200);
        return { rate, taxable, cgst: half, sgst: half, igst: 0 };
      })
    : [];
  const taxTotal = round2(taxLines.reduce((a, t) => a + t.cgst + t.sgst + t.igst, 0));
  const raw = round2(subtotal + taxTotal);
  const grandTotal = s.gst.roundOff ? Math.round(raw) : raw;
  return { rows, subtotal, taxLines, taxTotal, roundOff: round2(grandTotal - raw), grandTotal, mode, taxEnabled };
}

/** Problems that must be fixed before a document can be issued. Empty = OK. */
export function validateForIssue(d: DocDraft, layout: Layout, s: SettingsForDoc, c: Computed): string[] {
  const errs: string[] = [];
  if (!d.billTo.name.trim()) errs.push("Choose or enter a customer.");
  if (!isIsoDate(d.date)) errs.push("Enter a valid date.");
  if (d.dueDate && !isIsoDate(d.dueDate)) errs.push(`Enter a valid ${d.docType === "quotation" ? "valid-until" : "due"} date.`);
  if (d.dueDate && isIsoDate(d.date) && d.dueDate < d.date) errs.push(`The ${d.docType === "quotation" ? "valid-until" : "due"} date is before the document date.`);
  if (d.billTo.gstin && !isValidGstin(d.billTo.gstin)) errs.push("The customer's GSTIN doesn't look valid.");
  if (!stateName(d.placeOfSupply)) errs.push("Choose the place of supply.");
  if (!c.rows.length) errs.push("Add at least one item.");
  const desc = layout.columns.find((x) => x.role === "description");
  for (const r of c.rows) {
    const row = d.rows[r.index];
    const n = c.rows.indexOf(r) + 1;
    if (desc && !String(row.cells[desc.id] ?? "").trim()) errs.push(`Row ${n}: add a description.`);
    for (const col of layout.columns) {
      if (!isNumeric(col) || col.type === "calculated") continue;
      if (Number.isNaN(parseNum(row.cells[col.id]))) errs.push(`Row ${n}: “${col.label}” is not a number.`);
    }
    if (c.taxEnabled && layout.gstColumn && !s.gst.rates.includes(r.gstRate)) errs.push(`Row ${n}: GST ${r.gstRate}% is not one of your rates (Settings → GST).`);
  }
  if (c.grandTotal < 0) errs.push("The total can't be negative.");
  if (d.docType === "credit_note") {
    if (!d.links?.sourceDocId) errs.push("A credit note must be made from an invoice (History → open the invoice → Credit note).");
    if (!d.reason?.trim()) errs.push("Give a reason for the credit note (for example: goods returned, rate corrected).");
    if (c.grandTotal <= 0) errs.push("The credit amount must be more than zero.");
    if (d.links?.sourceDocDate && isIsoDate(d.date) && d.date < d.links.sourceDocDate) errs.push("The credit note date can't be before the invoice date.");
  }
  return errs.slice(0, 8);
}

const fmtNumber = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(n);

export function docTitle(docType: DocType, s: SettingsForDoc, layout?: Layout, withGst = true): string {
  if (docType === "credit_note") return "CREDIT NOTE";
  if (layout?.title?.trim()) return layout.title.trim().toUpperCase();
  if (docType === "quotation") return "QUOTATION";
  if (s.gst.enabled && s.gst.registrationType === "regular") return withGst ? "TAX INVOICE" : "INVOICE";
  return s.gst.registrationType === "composition" ? "BILL OF SUPPLY" : "INVOICE";
}

/** Turns a draft + calculations into exactly what goes on paper. */
export function buildRenderModel(opts: {
  draft: DocDraft; layout: Layout; settings: SettingsForDoc; computed: Computed; docNo: string; watermark?: string;
}): RenderModel {
  const { draft: d, layout, settings: s, computed: c, docNo } = opts;
  const taxCols = c.taxEnabled;
  const cols = layout.columns.filter((x) => !x.hidden && (taxCols || x.role !== "gstRate"));

  const partyLines = (p: Party) => [
    p.name, ...p.address.split("\n").map((x) => x.trim()).filter(Boolean),
    p.gstin ? `GSTIN: ${p.gstin}` : "",
    p.stateCode ? `State: ${p.stateCode} – ${stateName(p.stateCode)}` : "",
    p.phone ? `Phone: ${p.phone}` : "",
  ].filter(Boolean);
  const L = layout.labels ?? {};
  const parties = [{ heading: L.billTo || "Bill to", lines: partyLines(d.billTo) }];
  if (d.shipTo && (d.shipTo.name || d.shipTo.address)) {
    parties.push({ heading: L.shipTo || "Ship to / site", lines: [d.shipTo.name, ...d.shipTo.address.split("\n")].map((x) => x.trim()).filter(Boolean) });
  }

  const meta: [string, string][] = [
    [d.docType === "credit_note" ? "Credit note No." : L.number || (d.docType === "quotation" ? "Quotation No." : "Invoice No."), docNo],
    [L.date || "Date", dmy(d.date)],
  ];
  if (d.dueDate) meta.push([L.due || (d.docType === "quotation" ? "Valid until" : "Due date"), dmy(d.dueDate)]);
  if (taxCols || d.docType !== "quotation") meta.push([L.placeOfSupply || "Place of supply", `${d.placeOfSupply} – ${stateName(d.placeOfSupply)}`]);
  for (const f of layout.headerFields) {
    const v = (d.header[f.id] ?? "").trim();
    if (v) meta.push([f.label, f.type === "date" ? dmy(v) : v]);
  }
  if (d.docType === "credit_note") {
    if (d.links?.sourceDocNo) meta.push(["Against invoice", d.links.sourceDocNo]);
    if (d.links?.sourceDocDate) meta.push(["Invoice date", dmy(d.links.sourceDocDate)]);
    if (d.reason?.trim()) meta.push(["Reason", d.reason.trim()]);
  } else if (d.links?.sourceDocNo) meta.push(["Quotation ref.", d.links.sourceDocNo]);
  if (d.links?.revisionOfNo) meta.push(["Replaces", `${d.links.revisionOfNo}${d.links.revisionOfDate ? ` (${dmy(d.links.revisionOfDate)})` : ""}`]);

  const rows = c.rows.map((r, i) => {
    const raw = d.rows[r.index].cells;
    return cols.map((col) => {
      switch (col.type) {
        case "serial": return String(i + 1);
        case "calculated":
        case "currency": return formatINR(r.values[col.id] ?? 0, false);
        case "number": return raw[col.id]?.trim() ? fmtNumber(r.values[col.id] ?? 0) : "";
        case "percentage": return raw[col.id]?.trim() ? `${fmtNumber(parseNum(raw[col.id]) || 0)}%` : "";
        case "date": return raw[col.id] ? dmy(raw[col.id]) : "";
        default: return raw[col.id] ?? "";
      }
    });
  });

  const totals: [string, string, boolean?][] = [[taxCols ? "Taxable value" : "Total", formatINR(c.subtotal)]];
  const multi = c.taxLines.filter((t) => t.rate > 0).length > 1;
  for (const t of c.taxLines) {
    if (t.rate === 0) continue;
    const on = multi ? ` on ${formatINR(t.taxable)}` : "";
    if (c.mode === "IGST") totals.push([`IGST @ ${t.rate}%${on}`, formatINR(t.igst)]);
    else {
      totals.push([`CGST @ ${t.rate / 2}%${on}`, formatINR(t.cgst)]);
      totals.push([`SGST @ ${t.rate / 2}%${on}`, formatINR(t.sgst)]);
    }
  }
  if (c.roundOff !== 0) totals.push(["Round off", formatINR(c.roundOff)]);
  if (totals.length === 1) totals.length = 0; // no tax and no round-off: just the one total line below
  totals.push([d.docType === "quotation" ? "Total amount" : d.docType === "credit_note" ? "Credit amount" : "Grand total", formatINR(c.grandTotal), true]);

  // UPI "scan to pay" QR on invoices, with the amount and invoice number filled in for the customer.
  const wantQr = d.docType === "invoice" && !!s.bank.upiId && s.bank.showUpiQr === true && c.grandTotal > 0;
  // Most UPI apps cap a payment at ₹1 lakh, so above that the amount is left for the customer to enter.
  const qrAmount = c.grandTotal <= UPI_AMOUNT_LIMIT ? c.grandTotal : 0;
  const payQr: RenderModel["payQr"] = wantQr ? {
    rows: qrRows(upiLink({ vpa: s.bank.upiId, payee: s.bank.accountName || s.business.legalName || s.business.tradeName, amount: qrAmount, note: /[A-Za-z0-9]/.test(opts.docNo) ? `Invoice ${opts.docNo}` : "Invoice" })),
    caption: qrAmount ? ["Scan to pay with any UPI app", formatINR(qrAmount)] : ["Scan to pay with any UPI app", "Enter the amount in the app"],
  } : undefined;

  const sections: RenderModel["sections"] = [];
  for (const sec of layout.sections) {
    if (!sec.visible) continue;
    if (sec.kind === "signature") {
      // placed where it sits in the section order
      sections.push({ title: sec.title, text: "", signature: { forLine: `For ${s.business.legalName || s.business.tradeName}`, name: s.business.signatoryName, title: s.business.signatoryTitle } });
    } else if (sec.kind === "bank") {
      if (d.docType === "credit_note") continue;
      const b = s.bank;
      if (!b.accountNumber && !(b.upiId && wantQr)) continue;
      if (!b.accountNumber) { sections.push({ title: "Pay by UPI", text: `UPI: ${b.upiId}`, kind: "bank" }); continue; }
      sections.push({ title: sec.title, kind: "bank", text: [
        `Account name: ${b.accountName}`, `Account no.: ${b.accountNumber}`,
        `IFSC: ${b.ifsc}${b.bankName ? `   Bank: ${b.bankName}` : ""}${b.branch ? `, ${b.branch}` : ""}`,
        b.upiId ? `UPI: ${b.upiId}` : "",
      ].filter(Boolean).join("\n") });
    } else {
      let text = (d.sectionText[sec.id] ?? sec.text ?? "").trim();
      if (sec.kind === "notes" && s.gst.registrationType === "composition" && d.docType === "invoice") {
        text = ["Composition taxable person, not eligible to collect tax on supplies.", text].filter(Boolean).join("\n");
      }
      if (text) sections.push({ title: sec.title, text });
    }
  }

  // Registered but this document is without GST: say so clearly on paper.
  if (!c.taxEnabled && s.gst.enabled && s.gst.registrationType === "regular") {
    sections.unshift({ title: "GST", text: d.docType === "quotation" ? "Prices are exclusive of GST. GST will be charged extra as applicable." : d.docType === "credit_note" ? "No GST is adjusted by this credit note." : "GST not charged on this invoice." });
  }

  return {
    title: docTitle(d.docType, s, layout, d.withGst !== false),
    accent: s.appearance.accentColor,
    dark: s.appearance.darkColor,
    parties,
    right: meta,
    table: { columns: cols.map((x) => ({ label: x.label, width: x.width, align: x.align ?? (isNumeric(x) ? "right" : "left") })), rows },
    totals,
    amountWords: amountInWords(c.grandTotal),
    sections,
    payQr: sections.some((x) => x.kind === "bank") ? payQr : undefined,
    watermark: opts.watermark,
  };
}

/** Everything needed to reproduce a saved document exactly, regardless of later setting changes. */
export type DocSnapshot = {
  schema: 1;
  draft: DocDraft;
  layout: Layout;
  settings: SettingsForDoc;
  letterhead: { id: string; version: number; page: { width: number; height: number }; margins: { top: number; bottom: number; left: number; right: number }; filePath: string } | null;
  computed: Computed;
};

/** A realistic sample document for previewing a layout while it's being edited. */
export function sampleDraftForLayout(docType: DocType, layout: Layout, settings: Settings): DocDraft {
  const d = newDraft(docType, settings, layout);
  d.billTo = { name: "Sample Customer Pvt Ltd", address: "2nd Cross, Kodialbail\nMangaluru 575003", gstin: "29ABCDE1234F1ZW", stateCode: "29", phone: "+91 98450 00000", email: "" };
  d.shipTo = { name: "Site: Lakeview Residency", address: "Kavoor, Mangaluru" };
  d.placeOfSupply = "29";
  const works: [string, string, number, number][] = [
    ["RCC M20 for footings incl. shuttering", "cum", 18, 7850], ["Steel reinforcement Fe500D", "kg", 2450, 78],
    ["Solid block masonry 200 mm", "sqm", 210, 980], ["Vitrified tiles 600 × 600", "sqm", 140, 1150],
  ];
  d.rows = works.map(([desc, unit, qty, rate], i) => {
    const r = blankRow(layout, settings);
    for (const c of layout.columns) {
      if (c.role === "description") r.cells[c.id] = desc;
      else if (c.role === "unit") r.cells[c.id] = unit;
      else if (c.role === "qty") r.cells[c.id] = String(qty);
      else if (c.role === "rate") r.cells[c.id] = String(rate);
      else if (c.role) continue;
      else if (c.type === "text") r.cells[c.id] = ["As per drawing", "Approved make", "Grade A", "—"][i];
      else if (c.type === "number" || c.type === "currency") r.cells[c.id] = String((i + 1) * 5);
      else if (c.type === "percentage") r.cells[c.id] = String([5, 0, 10, 2][i]);
      else if (c.type === "date") r.cells[c.id] = d.date;
      else if (c.type === "dropdown") r.cells[c.id] = c.options?.[i % (c.options.length || 1)] ?? "";
    }
    return r;
  });
  for (const f of layout.headerFields) d.header[f.id] = f.type === "date" ? d.date : f.type === "number" ? "1" : `Sample ${f.label.toLowerCase()}`;
  d.sectionText.notes = "Work will start within 7 days of the advance payment.";
  return d;
}

// ---------------------------------------------------------------------------
// New drafts from an existing document (Phase 4)
// ---------------------------------------------------------------------------

/** Copies rows into another layout: same column id first, then same built-in role. */
function mapRows(rows: DraftRow[], from: Layout, to: Layout): DraftRow[] {
  return rows.map((r) => {
    const byRole: Record<string, string> = {};
    for (const c of from.columns) if (c.role) byRole[c.role] = r.cells[c.id] ?? "";
    const cells: Record<string, string> = {};
    for (const c of to.columns) cells[c.id] = r.cells[c.id] ?? (c.role ? byRole[c.role] ?? "" : "");
    return { id: rowId(), itemId: r.itemId ?? null, cells };
  });
}

export type DraftMode = "duplicate" | "convert" | "revise" | "credit";

/**
 * duplicate: same type, today's date, no links.
 * convert:   quotation → invoice, linked to the quotation (it becomes “converted” when the invoice is issued).
 * revise:    invoice → new invoice that replaces it (the old one becomes “superseded”).
 * credit:    invoice → credit note against it, same customer and items (edit quantities or rates to what is being credited).
 */
export function draftFromDocument(mode: DraftMode, snap: DocSnapshot, docId: string, docNo: string, layout: Layout, settings: Settings): DocDraft {
  const src = snap.draft;
  const docType: DocType = mode === "convert" ? "invoice" : mode === "credit" ? "credit_note" : src.docType;
  const fresh = newDraft(docType, settings, layout);
  const header: Record<string, string> = { ...fresh.header };
  for (const f of layout.headerFields) if (src.header[f.id] !== undefined) header[f.id] = src.header[f.id];
  const sectionText = { ...src.sectionText };
  if (mode === "convert") sectionText.terms = settings.terms.invoice;
  if (mode === "credit") { sectionText.terms = ""; sectionText.notes = ""; }
  return {
    ...fresh,
    date: mode === "revise" ? src.date : fresh.date,
    dueDate: mode === "revise" ? src.dueDate : fresh.dueDate,
    customerId: src.customerId,
    billTo: { ...src.billTo },
    shipTo: src.shipTo ? { ...src.shipTo } : null,
    placeOfSupply: src.placeOfSupply,
    header,
    rows: mapRows(src.rows, snap.layout, layout),
    sectionText,
    withGst: src.withGst !== false,
    links: mode === "convert" ? { sourceDocId: docId, sourceDocNo: docNo }
      : mode === "credit" ? { sourceDocId: docId, sourceDocNo: docNo, sourceDocDate: src.date }
      : mode === "revise" ? { revisionOfId: docId, revisionOfNo: docNo, revisionOfDate: src.date } : undefined,
  };
}
