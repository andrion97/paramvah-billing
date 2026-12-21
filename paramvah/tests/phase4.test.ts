import { testSettings } from "./fixtures";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRenderModel, computeDocument, draftFromDocument, gstApplies, newDraft, type DocSnapshot } from "../src/lib/document";
import { defaultLayout } from "../src/lib/layout";
import { defaultSettings } from "../src/lib/settings";

const S = testSettings();
function quote(withGst: boolean) {
  const L = defaultLayout("quotation");
  const d = newDraft("quotation", S, L);
  d.billTo.name = "Acme"; d.withGst = withGst;
  d.header.subject = "Compound wall"; d.header.site = "Kavoor";
  d.rows = [{ id: "1", cells: { description: "Wall", hsn: "9954", qty: "10", unit: "rmt", rate: "1000", gst: "18" } }];
  return { d, L };
}

test("new documents default to with GST; older drafts without the flag also mean with GST", () => {
  const d = newDraft("invoice", S, defaultLayout("invoice"));
  assert.equal(d.withGst, true);
  assert.equal(gstApplies({}, S), true);
  assert.equal(gstApplies({ withGst: false }, S), false);
  assert.equal(gstApplies({ withGst: true }, { ...S, gst: { ...S.gst, registrationType: "composition" } }), false);
});

test("without GST: no tax, no GST column, clear note, plain INVOICE title", () => {
  const { d, L } = quote(false);
  const c = computeDocument(d, L, S);
  assert.equal(c.taxTotal, 0);
  assert.equal(c.grandTotal, 10000);
  const m = buildRenderModel({ draft: d, layout: L, settings: S, computed: c, docNo: "QT/26-27/0001" });
  assert.ok(!m.table.columns.some((x) => x.label === "GST %"));
  assert.match(m.sections[0].text, /exclusive of GST/);
  const inv = { ...d, docType: "invoice" as const };
  const mi = buildRenderModel({ draft: inv, layout: defaultLayout("invoice"), settings: S, computed: computeDocument(inv, defaultLayout("invoice"), S), docNo: "X" });
  assert.equal(mi.title, "INVOICE");
  const { d: d2, L: L2 } = quote(true);
  assert.equal(computeDocument(d2, L2, S).grandTotal, 11800);
});

test("convert a quotation into an invoice keeps customer, rows and GST choice, and links back", () => {
  const { d, L } = quote(false);
  const snap: DocSnapshot = { schema: 1, draft: d, layout: L, settings: S, letterhead: null, computed: computeDocument(d, L, S) };
  const IL = defaultLayout("invoice");
  const inv = draftFromDocument("convert", snap, "q-1", "QT/26-27/0004", IL, S);
  assert.equal(inv.docType, "invoice");
  assert.equal(inv.billTo.name, "Acme");
  assert.equal(inv.withGst, false);
  assert.equal(inv.header.site, "Kavoor"); // same field id exists on invoices
  assert.equal(inv.header.po, "");
  assert.equal(inv.rows[0].cells.qty, "10");
  assert.equal(inv.sectionText.terms, S.terms.invoice);
  assert.deepEqual(inv.links, { sourceDocId: "q-1", sourceDocNo: "QT/26-27/0004" });
  const m = buildRenderModel({ draft: inv, layout: IL, settings: S, computed: computeDocument(inv, IL, S), docNo: "INV/26-27/0009" });
  assert.deepEqual(m.right.find(([k]) => k === "Quotation ref."), ["Quotation ref.", "QT/26-27/0004"]);
});

test("revise keeps the original date and says what it replaces; duplicate has no links", () => {
  const L = defaultLayout("invoice");
  const d = newDraft("invoice", S, L); d.billTo.name = "B"; d.date = "2026-11-02";
  d.rows = [{ id: "1", cells: { description: "W", qty: "1", rate: "5", gst: "18" } }];
  const snap: DocSnapshot = { schema: 1, draft: d, layout: L, settings: S, letterhead: null, computed: computeDocument(d, L, S) };
  const r = draftFromDocument("revise", snap, "i-1", "INV/26-27/0002", L, S);
  assert.equal(r.date, "2026-11-02");
  const m = buildRenderModel({ draft: r, layout: L, settings: S, computed: computeDocument(r, L, S), docNo: "INV/26-27/0010" });
  assert.deepEqual(m.right.find(([k]) => k === "Replaces"), ["Replaces", "INV/26-27/0002 (02-11-2026)"]);
  const dup = draftFromDocument("duplicate", snap, "i-1", "INV/26-27/0002", L, S);
  assert.equal(dup.links, undefined);
  assert.notEqual(dup.rows[0].id, d.rows[0].id);
});
