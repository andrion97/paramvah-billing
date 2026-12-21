import { testSettings } from "./fixtures";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRenderModel, computeDocument, sampleDraftForLayout } from "../src/lib/document";
import { defaultLayout, dependentsOf, fromSteps, newColumn, newSection, removeColumn, toSteps, validateLayout, type Layout } from "../src/lib/layout";
import { defaultSettings } from "../src/lib/settings";

const S = testSettings();

test("default layouts are valid", () => {
  assert.deepEqual(validateLayout(defaultLayout("quotation")), []);
  assert.deepEqual(validateLayout(defaultLayout("invoice")), []);
});

test("formula steps round-trip (left to right)", () => {
  const f = { op: "/" as const, a: { op: "*" as const, a: { col: "amount" }, b: { col: "disc" } }, b: { num: 100 } };
  const st = toSteps(f)!;
  assert.deepEqual(st.first, { col: "amount" });
  assert.deepEqual(st.rest.map((s) => s.op), ["*", "/"]);
  assert.deepEqual(fromSteps(st), f);
  assert.equal(toSteps({ op: "-", a: { col: "a" }, b: { op: "*", a: { col: "b" }, b: { num: 2 } } }), null); // nested right side
});

test("deleting a column: totals blocked, formulas use 0, GST falls back", () => {
  const L = defaultLayout("invoice");
  assert.throws(() => removeColumn(L, "amount"), /totals/);
  assert.deepEqual(dependentsOf(L, "qty"), ["“Amount (₹)” formula"]);
  const noQty = removeColumn(L, "qty");
  assert.deepEqual(noQty.columns.find((c) => c.id === "amount")!.formula, { op: "*", a: { num: 0 }, b: { col: "rate" } });
  const noGst = removeColumn(L, "gst");
  assert.equal(noGst.gstColumn, undefined);
  assert.deepEqual(validateLayout(noGst), []);
});

test("validation catches broken layouts", () => {
  const L: Layout = defaultLayout("invoice");
  L.columns.find((c) => c.id === "description")!.label = "";
  L.columns.find((c) => c.id === "unit")!.type = "dropdown";
  L.gstColumn = "qty";
  L.totalsColumn = "description";
  const errs = validateLayout(L);
  assert.ok(errs.includes("Every column needs a name."));
  assert.ok(errs.some((e) => e.includes("needs at least one option")));
  assert.ok(errs.some((e) => e.includes("must be a percentage column")));
  assert.ok(errs.some((e) => e.includes("totals column")));
  const L2 = defaultLayout("invoice");
  L2.columns.find((c) => c.id === "qty")!.type = "text";
  assert.ok(validateLayout(L2).some((e) => e.includes("not a number column")));
});

test("custom columns, hidden columns, labels, title and section order reach the PDF model", () => {
  const L = defaultLayout("quotation");
  const disc = newColumn(L, "percentage"); disc.id = "disc"; disc.label = "Disc %";
  const net = newColumn(L, "calculated"); net.id = "net"; net.label = "Net (₹)";
  net.formula = fromSteps({ first: { col: "amount" }, rest: [{ op: "*", operand: { col: "disc" } }, { op: "/", operand: { num: 100 } }] }) as never;
  L.columns.push(disc, net);
  L.columns.find((c) => c.id === "amount")!.hidden = true;
  L.title = "Estimate";
  L.labels = { billTo: "Client", number: "Estimate No." };
  const custom = newSection(); custom.title = "Scope"; custom.text = "Civil work only.";
  L.sections = [L.sections.find((s) => s.kind === "signature")!, custom, ...L.sections.filter((s) => s.kind !== "signature")];
  assert.deepEqual(validateLayout(L), []);
  const d = sampleDraftForLayout("quotation", L, S);
  const c = computeDocument(d, L, S);
  const m = buildRenderModel({ draft: d, layout: L, settings: S, computed: c, docNo: "QT/26-27/0001" });
  assert.equal(m.title, "ESTIMATE");
  assert.equal(m.parties[0].heading, "Client");
  assert.equal(m.right[0][0], "Estimate No.");
  assert.ok(m.table.columns.some((x) => x.label === "Net (₹)"));
  assert.ok(!m.table.columns.some((x) => x.label === "Amount (₹)"));
  assert.ok(m.sections[0].signature, "signature first, as ordered");
  assert.equal(m.sections[1].title, "Scope");
  // row 1: amount 18*7850 = 141300, disc 5% → net 7065
  assert.equal(c.rows[0].values.net, 7065);
});
