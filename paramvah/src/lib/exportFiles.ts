/**
 * The files in a workspace export: plain CSVs anyone (or their accountant) can open in Excel, plus the full JSON.
 * Pure functions, so they're unit-tested; the ZIP itself is assembled in the browser.
 */
import { stateName } from "./gst";
import { DOC_LABEL } from "./numbering";
import type { DocRecord, ExportBundle } from "./store/types";

const q = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; // text that Excel would run as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: unknown[][]) => "\uFEFF" + rows.map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
const dmy = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("-") : "");
const n2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
const live = (d: DocRecord) => d.status !== "cancelled" && d.status !== "superseded";

export function customersCsv(b: ExportBundle) {
  return toCsv([["Name", "Contact person", "GSTIN", "State", "Billing address", "Site / shipping address", "Phone", "Email", "Notes", "Archived"],
    ...b.customers.map((c) => [c.name, c.contactPerson, c.gstin, c.stateCode ? stateName(c.stateCode) : "", c.billingAddress, c.shippingAddress, c.phone, c.email, c.notes, c.archived ? "Yes" : ""])]);
}
export function itemsCsv(b: ExportBundle) {
  return toCsv([["Item name", "Description", "HSN/SAC", "Unit", "Rate (₹)", "GST %", "Archived"],
    ...b.items.map((i) => [i.name, i.description, i.hsnSac, i.unit, n2(i.rate), i.gstRate ?? "", i.archived ? "Yes" : ""])]);
}

/** One row per document: the register (sales register for invoices and credit notes). */
export function documentsCsv(b: ExportBundle) {
  const head = ["Type", "Number", "Date", "Customer", "Customer GSTIN", "Place of supply", "Taxable value", "CGST", "SGST", "IGST", "Round off", "Total", "Received", "Credited", "Balance", "Status", "Against / from", "Cancel reason"];
  const byId = new Map(b.documents.map((d) => [d.id, d]));
  const rows = [...b.documents].sort((a, b2) => a.date.localeCompare(b2.date) || a.docNo.localeCompare(b2.docNo)).map((d) => {
    const s = d.snapshot;
    const tl = s?.computed.taxLines ?? [];
    const sum = (k: "cgst" | "sgst" | "igst") => tl.reduce((a, t) => a + t[k], 0);
    const pos = s?.draft.placeOfSupply ?? "";
    const balance = d.docType === "invoice" && live(d) ? Math.max(0, d.grandTotal - d.paid - (d.credited ?? 0)) : "";
    return [DOC_LABEL[d.docType], d.docNo, dmy(d.date), d.customerName, s?.draft.billTo.gstin ?? "", pos ? `${pos}-${stateName(pos)}` : "",
      n2(d.subtotal), n2(sum("cgst")), n2(sum("sgst")), n2(sum("igst")), n2(s?.computed.roundOff ?? 0), n2(d.grandTotal),
      d.docType === "invoice" ? n2(d.paid) : "", d.docType === "invoice" ? n2(d.credited ?? 0) : "", balance === "" ? "" : n2(balance),
      d.status, (d.sourceDocId && byId.get(d.sourceDocId)?.docNo) || "", d.cancelReason ?? ""];
  });
  return toCsv([head, ...rows]);
}

/** GST by rate for each live invoice and credit note: what an accountant needs for GSTR-1 / GSTR-3B. Credit notes are negative. */
export function gstSummaryCsv(b: ExportBundle) {
  const head = ["Month", "Type", "Number", "Date", "Customer", "Customer GSTIN", "B2B/B2C", "Place of supply", "GST rate %", "Taxable value", "CGST", "SGST", "IGST"];
  const rows: unknown[][] = [];
  for (const d of [...b.documents].sort((a, b2) => a.date.localeCompare(b2.date) || a.docNo.localeCompare(b2.docNo))) {
    if (d.docType === "quotation" || !live(d) || !d.snapshot) continue;
    const sign = d.docType === "credit_note" ? -1 : 1;
    const gstin = d.snapshot.draft.billTo.gstin;
    const pos = d.snapshot.draft.placeOfSupply;
    const lines = d.snapshot.computed.taxEnabled ? d.snapshot.computed.taxLines : [{ rate: 0, taxable: d.subtotal, cgst: 0, sgst: 0, igst: 0 }];
    for (const t of lines) {
      rows.push([d.date.slice(0, 7), DOC_LABEL[d.docType], d.docNo, dmy(d.date), d.customerName, gstin, gstin ? "B2B" : "B2C", `${pos}-${stateName(pos)}`,
        t.rate, n2(sign * t.taxable), n2(sign * t.cgst), n2(sign * t.sgst), n2(sign * t.igst)]);
    }
  }
  return toCsv([head, ...rows]);
}

export function paymentsCsv(b: ExportBundle) {
  const byId = new Map(b.documents.map((d) => [d.id, d]));
  return toCsv([["Date", "Invoice", "Customer", "Amount (₹)", "Mode", "Reference", "Note"],
    ...[...b.payments].sort((a, c) => a.date.localeCompare(c.date)).map((p) => { const d = byId.get(p.docId); return [dmy(p.date), d?.docNo ?? "", d?.customerName ?? "", n2(p.amount), p.mode, p.reference, p.note]; })]);
}

export const exportReadme = (b: ExportBundle, pdfCount: number, missing: string[]) => `Export of "${b.workspace.name}" — ${new Date(b.exportedAt).toLocaleString("en-IN")}

documents.csv      Every quotation, invoice and credit note (sales register), with GST split and balances.
gst-by-rate.csv    GST by rate for each invoice and credit note (credit notes negative) — for GSTR-1 / 3B.
customers.csv      Your customers.
items.csv          Your items and rates.
payments.csv       Payments received.
data.json          Everything above in full detail, including each document's saved copy (for restoring or moving).
pdfs/              The PDF of each issued document (${pdfCount}).
letterheads/       Your letterhead files.

${missing.length ? `These documents had no stored PDF (open them once in the app to make it):\n${missing.join("\n")}\n` : ""}
Keep this file safe: GST law requires invoices and records to be kept for several years.
`;
