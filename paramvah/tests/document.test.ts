import { testSettings } from "./fixtures";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRenderModel, computeDocument, newDraft, parseNum, validateForIssue, type DocDraft } from "../src/lib/document";
import { calcOrder, defaultLayout, dependentsOf, evalFormula, formulaText, type Layout } from "../src/lib/layout";
import { defaultSettings } from "../src/lib/settings";

const S = testSettings();
function draftWith(rows: [string, string, string, string][], pos = "29", docType: "quotation" | "invoice" = "invoice"): { d: DocDraft; L: Layout } {
  const L = defaultLayout(docType);
  const d = newDraft(docType, S, L);
  d.billTo.name = "Acme";
  d.placeOfSupply = pos;
  d.rows = rows.map(([desc, qty, rate, gst], i) => ({ id: String(i), cells: { description: desc, hsn: "9954", qty, unit: desc ? "nos" : "", rate, gst } }));
  return { d, L };
}

test("parseNum accepts Indian formatting", () => {
  assert.equal(parseNum("1,23,456.50"), 123456.5);
  assert.equal(parseNum("₹ 500"), 500);
  assert.equal(parseNum("18%"), 18);
  assert.equal(parseNum(""), 0);
  assert.ok(Number.isNaN(parseNum("12a")));
});

test("same state: CGST + SGST, round off", () => {
  const { d, L } = draftWith([["Work", "3", "333.33", "18"]]);
  const c = computeDocument(d, L, S);
  assert.equal(c.subtotal, 999.99);
  assert.deepEqual(c.taxLines, [{ rate: 18, taxable: 999.99, cgst: 90, sgst: 90, igst: 0 }]);
  assert.equal(c.taxTotal, 180);
  assert.equal(c.grandTotal, 1180);
  assert.equal(c.roundOff, 0.01);
});

test("other state: IGST, several rates grouped", () => {
  const { d, L } = draftWith([["A", "1", "1000", "18"], ["B", "2", "500", "5"], ["C", "1", "100", "18"]], "32");
  const c = computeDocument(d, L, S);
  assert.equal(c.mode, "IGST");
  assert.deepEqual(c.taxLines.map((t) => [t.rate, t.taxable, t.igst]), [[5, 1000, 50], [18, 1100, 198]]);
  assert.equal(c.grandTotal, 2348);
  const m = buildRenderModel({ draft: d, layout: L, settings: S, computed: c, docNo: "INV/26-27/0001" });
  assert.ok(m.totals.some(([k]) => k.startsWith("IGST @ 18% on ₹1,100.00")));
  assert.equal(m.title, "TAX INVOICE");
});

test("blank rows are ignored; GST off removes tax and GST column", () => {
  const { d, L } = draftWith([["A", "2", "50", "18"], ["", "", "", "18"]]);
  const off = { ...S, gst: { ...S.gst, enabled: false, registrationType: "unregistered" as const } };
  const c = computeDocument(d, L, off);
  assert.equal(c.rows.length, 1);
  assert.equal(c.taxTotal, 0);
  assert.equal(c.grandTotal, 100);
  const m = buildRenderModel({ draft: d, layout: L, settings: off, computed: c, docNo: "X" });
  assert.equal(m.title, "INVOICE");
  assert.ok(!m.table.columns.some((x) => x.label === "GST %"));
});

test("validation lists what to fix", () => {
  const { d, L } = draftWith([["", "x", "10", "12"]]);
  d.billTo.name = "";
  const errs = validateForIssue(d, L, S, computeDocument(d, L, S));
  assert.ok(errs.includes("Choose or enter a customer."));
  assert.ok(errs.some((e) => e.includes("add a description")));
  assert.ok(errs.some((e) => e.includes("“Qty” is not a number")));
  assert.ok(errs.some((e) => e.includes("GST 12%")));
});

test("custom calculated columns chain and detect cycles", () => {
  const L = defaultLayout("invoice");
  L.columns.push({ id: "disc", label: "Disc %", type: "percentage", width: 6 });
  L.columns.push({ id: "net", label: "Net", type: "calculated", width: 10, formula: { op: "-", a: { col: "amount" }, b: { op: "/", a: { op: "*", a: { col: "amount" }, b: { col: "disc" } }, b: { num: 100 } } } });
  L.totalsColumn = "net";
  assert.deepEqual(calcOrder(L).map((c) => c.id), ["amount", "net"]);
  assert.equal(formulaText(L.columns.find((c) => c.id === "net")!.formula, L), "Amount (₹) − ((Amount (₹) × Disc %) ÷ 100)");
  assert.deepEqual(dependentsOf(L, "amount"), ["“Net” formula"]);
  assert.deepEqual(dependentsOf(L, "net"), ["the totals"]);
  const d = newDraft("invoice", S, L);
  d.billTo.name = "X";
  d.rows = [{ id: "1", cells: { description: "W", qty: "10", rate: "100", gst: "18", disc: "10" } }];
  assert.equal(computeDocument(d, L, S).subtotal, 900);
  L.columns.find((c) => c.id === "amount")!.formula = { op: "*", a: { col: "net" }, b: { num: 1 } };
  assert.throws(() => calcOrder(L), /refers back to itself/);
  assert.equal(evalFormula({ op: "/", a: { num: 1 }, b: { num: 0 } }, {}), 0);
});

test("render model: ship-to, header fields, dates DD-MM-YYYY", () => {
  const { d, L } = draftWith([["A", "1", "10", "18"]]);
  d.shipTo = { name: "Site office", address: "Plot 12\nMangaluru" };
  d.header.po = "PO-77"; d.header.poDate = "2026-12-01";
  const m = buildRenderModel({ draft: d, layout: L, settings: S, computed: computeDocument(d, L, S), docNo: "INV/26-27/0009", watermark: "PREVIEW" });
  assert.equal(m.parties.length, 2);
  assert.deepEqual(m.right.find(([k]) => k === "PO date"), ["PO date", "01-12-2026"]);
  assert.equal(m.right[0][1], "INV/26-27/0009");
  assert.equal(m.watermark, "PREVIEW");
});

test("UPI QR: invoice only, amount filled up to ₹1 lakh, payee and note set", async () => {
  const { buildRenderModel, computeDocument, newDraft } = await import("../src/lib/document");
  const { defaultLayout } = await import("../src/lib/layout");
  const { upiLink } = await import("../src/lib/upi");
  const { testSettings } = await import("./fixtures");
  const s = testSettings(); s.bank.upiId = "shop@okaxis"; s.bank.showUpiQr = true; s.bank.accountNumber = "123456789";
  const mk = (docType: "invoice" | "quotation", qty: string) => {
    const layout = defaultLayout(docType);
    const d = newDraft(docType, s, layout);
    const desc = layout.columns.find((c) => c.role === "description")!, q = layout.columns.find((c) => c.role === "qty")!, r = layout.columns.find((c) => c.role === "rate")!;
    d.rows[0].cells[desc.id] = "Work"; d.rows[0].cells[q.id] = qty; d.rows[0].cells[r.id] = "1000";
    d.billTo.name = "A"; d.placeOfSupply = "29";
    return buildRenderModel({ draft: d, layout, settings: s, computed: computeDocument(d, layout, s), docNo: "INV/26-27/0001" });
  };
  const small = mk("invoice", "10");
  assert.ok(small.payQr && small.payQr.rows.length >= 21);
  assert.match(small.payQr!.caption[1], /11,800/);
  assert.equal(mk("quotation", "10").payQr, undefined);
  assert.match(mk("invoice", "500").payQr!.caption[1], /Enter the amount/);
  s.bank.showUpiQr = false; assert.equal(mk("invoice", "10").payQr, undefined);
  assert.equal(upiLink({ vpa: "a@b", payee: "A & B", amount: 10, note: "Invoice X/1" }), "upi://pay?pa=a@b&pn=A%20%26%20B&am=10.00&cu=INR&tn=Invoice%20X%2F1");
});

test("credit note: made from an invoice, titled, linked, needs a reason", async () => {
  const { draftFromDocument, buildRenderModel, computeDocument, newDraft, validateForIssue } = await import("../src/lib/document");
  const { defaultLayout } = await import("../src/lib/layout");
  const { testSettings } = await import("./fixtures");
  const s = testSettings(); s.bank.upiId = "shop@okaxis"; s.bank.accountNumber = "123456789";
  const layout = defaultLayout("invoice");
  const inv = newDraft("invoice", s, layout);
  const [desc, q, r] = ["description", "qty", "rate"].map((role) => layout.columns.find((c) => c.role === role)!.id);
  inv.rows[0].cells[desc] = "Tiles"; inv.rows[0].cells[q] = "10"; inv.rows[0].cells[r] = "100"; inv.billTo.name = "A"; inv.placeOfSupply = "29"; inv.date = "2026-12-01";
  const snap = { schema: 1 as const, draft: inv, layout, settings: s, letterhead: null, computed: computeDocument(inv, layout, s) };
  const cn = draftFromDocument("credit", snap, "inv-1", "INV/26-27/0009", layout, s);
  assert.equal(cn.docType, "credit_note");
  assert.equal(cn.links?.sourceDocId, "inv-1");
  assert.equal(cn.links?.sourceDocDate, "2026-12-01");
  assert.equal(cn.dueDate, "");
  cn.rows[0].cells[q] = "2";
  const c = computeDocument(cn, layout, s);
  assert.equal(c.grandTotal, 236);
  assert.ok(validateForIssue(cn, layout, s, c).some((e) => /reason/i.test(e)));
  cn.reason = "Goods returned";
  assert.deepEqual(validateForIssue(cn, layout, s, c), []);
  const m = buildRenderModel({ draft: cn, layout, settings: s, computed: c, docNo: "CN/26-27/0001" });
  assert.equal(m.title, "CREDIT NOTE");
  assert.deepEqual(m.right[0], ["Credit note No.", "CN/26-27/0001"]);
  assert.ok(m.right.some(([k, v]) => k === "Against invoice" && v === "INV/26-27/0009"));
  assert.ok(m.right.some(([k, v]) => k === "Reason" && v === "Goods returned"));
  assert.equal(m.totals.at(-1)![0], "Credit amount");
  assert.equal(m.payQr, undefined);
  assert.ok(!m.sections.some((x) => x.kind === "bank"));
});
