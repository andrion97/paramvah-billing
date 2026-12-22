import { test } from "node:test";
import assert from "node:assert/strict";
import { computeDocument, draftFromDocument, newDraft } from "../src/lib/document";
import { customersCsv, documentsCsv, gstSummaryCsv, toCsv } from "../src/lib/exportFiles";
import { parseCsv } from "../src/lib/import";
import { defaultLayout } from "../src/lib/layout";
import type { DocRecord, ExportBundle } from "../src/lib/store/types";
import { testSettings } from "./fixtures";

test("CSV escaping: quotes, commas, formulas, negative numbers", () => {
  const rows = parseCsv(toCsv([["a,b", 'say "x"', "=SUM(A1)", "-236.00", "@x"]]));
  assert.deepEqual(rows[0], ["a,b", 'say "x"', "'=SUM(A1)", "-236.00", "'@x"]);
});

test("register and GST-by-rate include credit notes as negatives and skip cancelled", () => {
  const s = testSettings();
  const layout = defaultLayout("invoice");
  const inv = newDraft("invoice", s, layout);
  const [desc, q, r] = ["description", "qty", "rate"].map((role) => layout.columns.find((c) => c.role === role)!.id);
  inv.rows[0].cells[desc] = "Tiles"; inv.rows[0].cells[q] = "10"; inv.rows[0].cells[r] = "100";
  inv.billTo.name = "A"; inv.billTo.gstin = "29ABCDE1234F1ZW"; inv.placeOfSupply = "29"; inv.date = "2026-12-01";
  const ci = computeDocument(inv, layout, s);
  const snapI = { schema: 1 as const, draft: inv, layout, settings: s, letterhead: null, computed: ci };
  const cn = draftFromDocument("credit", snapI, "i1", "INV/26-27/0001", layout, s);
  cn.rows[0].cells[q] = "2"; cn.date = "2026-12-05";
  const cc = computeDocument(cn, layout, s);
  const base = { fy: "26-27", seq: 1, customerId: null, customerName: "A", pdfPath: null, createdAt: "", dueDate: null, cancelReason: null, revisionOf: null };
  const docs: DocRecord[] = [
    { ...base, id: "i1", docType: "invoice", docNo: "INV/26-27/0001", date: inv.date, subtotal: ci.subtotal, taxTotal: ci.taxTotal, grandTotal: ci.grandTotal, paid: 0, credited: cc.grandTotal, status: "issued", sourceDocId: null, snapshot: snapI },
    { ...base, id: "c1", docType: "credit_note", docNo: "CN/26-27/0001", date: cn.date, subtotal: cc.subtotal, taxTotal: cc.taxTotal, grandTotal: cc.grandTotal, paid: 0, credited: 0, status: "issued", sourceDocId: "i1", snapshot: { ...snapI, draft: cn, computed: cc } },
    { ...base, id: "x", docType: "invoice", docNo: "INV/26-27/0002", date: "2026-12-06", subtotal: 50, taxTotal: 0, grandTotal: 50, paid: 0, credited: 0, status: "cancelled", sourceDocId: null, snapshot: snapI },
  ];
  const b = { exportedAt: "", workspace: { id: "w", name: "W" }, settings: s, customers: [], items: [], documents: docs, payments: [], letterheads: [], layouts: [] } as ExportBundle;
  const reg = parseCsv(documentsCsv(b));
  assert.equal(reg.length, 4);
  const invRow = reg.find((r2) => r2[1] === "INV/26-27/0001")!;
  assert.deepEqual([invRow[6], invRow[7], invRow[8], invRow[11], invRow[13], invRow[14]], ["1000.00", "90.00", "90.00", "1180.00", "236.00", "944.00"]);
  assert.equal(reg.find((r2) => r2[1] === "CN/26-27/0001")![16], "INV/26-27/0001");
  const gst = parseCsv(gstSummaryCsv(b));
  assert.equal(gst.length, 3); // header + invoice + credit note (cancelled skipped)
  assert.deepEqual(gst[2].slice(1, 3).concat(gst[2].slice(6)), ["Credit note", "CN/26-27/0001", "B2B", "29-Karnataka", "18", "-200.00", "-18.00", "-18.00", "0.00"]);
  assert.match(customersCsv(b), /^\uFEFFName,/);
});
