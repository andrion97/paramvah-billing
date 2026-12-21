import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRows, guessMapping, parseCsv, stateCodeFrom, templateCsv } from "../src/lib/import";

test("CSV: quotes, commas, new lines inside quotes, semicolons, BOM", () => {
  assert.deepEqual(parseCsv('\uFEFFName,Address\r\n"Sharma, Traders","12 MG Road\nMangaluru"\r\n\r\nB,"say ""hi"""\n'),
    [["Name", "Address"], ["Sharma, Traders", "12 MG Road\nMangaluru"], ["B", 'say "hi"']]);
  assert.deepEqual(parseCsv("a;b\n1;2"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(parseCsv("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]);
});

test("column matching understands common header names", () => {
  const m = guessMapping("customers", ["Party Name", "GST No.", "State", "Mobile No", "E-mail", "Address"]);
  assert.deepEqual([m.name, m.gstin, m.state, m.phone, m.email, m.billingAddress], [0, 1, 2, 3, 4, 5]);
  assert.equal(m.notes, -1);
  const i = guessMapping("items", ["Item Name", "HSN Code", "UOM", "Selling Price", "GST %"]);
  assert.deepEqual([i.name, i.hsnSac, i.unit, i.rate, i.gstRate], [0, 1, 2, 3, 4]);
});

test("states by name, code or 'code - name'", () => {
  assert.equal(stateCodeFrom("Karnataka"), "29");
  assert.equal(stateCodeFrom("29"), "29");
  assert.equal(stateCodeFrom("7"), "07");
  assert.equal(stateCodeFrom("33 - Tamil Nadu"), "33");
  assert.equal(stateCodeFrom("Orissa"), "21");
  assert.equal(stateCodeFrom("Atlantis"), "?");
});

test("row checks: errors, duplicates, GST from Excel percent cells", () => {
  const t = { headers: ["Name", "GSTIN", "State"], rows: [["Sharma", "29ABCDE1234F1ZW", ""], ["", "", ""], ["Bad GST", "29ABCDE1234F1Z5", ""], ["sharma ", "", "Kerala"], ["Old Co", "", ""], ["X", "", "Mars"]] };
  const r = checkRows("customers", t, guessMapping("customers", t.headers), { existing: ["Old Co"] });
  assert.deepEqual(r.map((x) => x.status), ["ok", "error", "error", "duplicate", "duplicate", "error"]);
  assert.equal(r[0].value!.stateCode, "29");
  assert.equal(r[0].line, 2);
  const it = { headers: ["Item", "Rate", "GST"], rows: [["Tiles", "₹1,150", "0.18"], ["Cement", "380", ""], ["Steel", "abc", "18"], ["Sand", "50", "12"]] };
  const ri = checkRows("items", it, guessMapping("items", it.headers), { existing: [], rates: [0, 5, 18, 40], defaultRate: 18 });
  assert.deepEqual(ri.map((x) => x.status), ["ok", "ok", "error", "error"]);
  assert.equal(ri[0].value!.rate, 1150);
  assert.equal(ri[0].value!.gstRate, 18);
  assert.equal(ri[1].value!.gstRate, 18);
});

test("templates import cleanly", () => {
  for (const kind of ["customers", "items"] as const) {
    const rows = parseCsv(templateCsv(kind));
    const t = { headers: rows[0], rows: rows.slice(1) };
    const r = kind === "customers" ? checkRows(kind, t, guessMapping(kind, t.headers), { existing: [] })
      : checkRows(kind, t, guessMapping(kind, t.headers), { existing: [], rates: [0, 5, 18, 40], defaultRate: 18 });
    assert.equal(r[0].status, "ok", JSON.stringify(r[0]));
  }
});
