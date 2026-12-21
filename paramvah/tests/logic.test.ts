// Run with: npm test
import { testSettings } from "./fixtures";
import { test } from "node:test";
import assert from "node:assert/strict";
import { amountInWords, formatINR, round2 } from "../src/lib/money";
import { fyOf, dmy, isIsoDate, addDays } from "../src/lib/dates";
import { formatDocNo, validateSeries } from "../src/lib/numbering";
import { isValidGstin, isValidIfsc, panFromGstin, taxMode } from "../src/lib/gst";
import { defaultSettings, demoSettings, mergeSettings, validateSection } from "../src/lib/settings";
import { validateMargins } from "../src/lib/store/types";
import { A4 } from "../src/lib/pdf/model";

test("rupee formatting uses Indian grouping", () => {
  assert.equal(formatINR(0), "₹0.00");
  assert.equal(formatINR(999), "₹999.00");
  assert.equal(formatINR(1000), "₹1,000.00");
  assert.equal(formatINR(1234567.5), "₹12,34,567.50");
  assert.equal(formatINR(123456789.005), "₹12,34,56,789.01");
  assert.equal(formatINR(-1500, false), "-1,500.00");
  assert.equal(round2(1.005), 1.01);
});

test("amount in words (lakh/crore)", () => {
  assert.equal(amountInWords(0), "Rupees Zero Only");
  assert.equal(amountInWords(125000.5), "Rupees One Lakh Twenty-Five Thousand and Fifty Paise Only");
  assert.equal(amountInWords(10000000), "Rupees One Crore Only");
  assert.equal(amountInWords(4174061), "Rupees Forty-One Lakh Seventy-Four Thousand Sixty-One Only");
});

test("financial year runs April to March", () => {
  assert.equal(fyOf("2026-12-17").short, "26-27");
  assert.equal(fyOf("2027-03-31").short, "26-27");
  assert.equal(fyOf("2027-04-01").short, "27-28");
  assert.equal(fyOf("2099-06-01").short, "99-00");
});

test("dates", () => {
  assert.equal(dmy("2026-04-01"), "01-04-2026");
  assert.equal(dmy("2026-12-17T20:00:00Z"), "18-12-2026"); // 1:30 am next day in India
  assert.equal(isIsoDate("2027-02-29"), false);
  assert.equal(isIsoDate("2028-02-29"), true);
  assert.equal(addDays("2026-12-25", 15), "2027-01-09");
});

test("document numbers and the GST 16-character rule", () => {
  const fy = fyOf("2026-12-17");
  assert.equal(formatDocNo({ prefix: "INV", pattern: "{PREFIX}/{FY}/{SEQ}", padding: 4 }, fy, 7), "INV/26-27/0007");
  assert.equal(formatDocNo({ prefix: "QT", pattern: "{PREFIX}-{FY}-{SEQ}", padding: 3 }, fy, 12), "QT-26-27-012");
  assert.doesNotThrow(() => validateSeries("invoice", { prefix: "INV", pattern: "{PREFIX}/{FY}/{SEQ}", padding: 5 }));
  assert.throws(() => validateSeries("invoice", { prefix: "PCINV", pattern: "{PREFIX}/{FY}/{SEQ}", padding: 5 }), /16 characters/);
  assert.throws(() => validateSeries("quotation", { prefix: "QT", pattern: "{PREFIX}/{FY}", padding: 4 }), /SEQ/);
});

test("GSTIN check digit, IFSC, tax mode", () => {
  assert.equal(isValidGstin("29AWZPN6230E1Z0"), true); // from the Paramvah letterhead
  assert.equal(isValidGstin("29AWZPN6230E1Z1"), false);
  assert.equal(isValidGstin(demoSettings().business.gstin), true);
  assert.equal(panFromGstin("29AWZPN6230E1Z0"), "AWZPN6230E");
  assert.equal(isValidIfsc("SBIN0001234"), true);
  assert.equal(isValidIfsc("SBIN1001234"), false);
  assert.equal(taxMode("29", "29"), "CGST_SGST");
  assert.equal(taxMode("29", "32"), "IGST");
});

test("settings validation", () => {
  const d = testSettings();
  assert.equal(validateSection("business", d.business).stateCode, "29");
  assert.equal(validateSection("business", demoSettings().business).legalName, "Northwind Builders");
  assert.throws(() => validateSection("business", { ...d.business, gstin: "29AWZPN6230E1Z9" }), /GSTIN/);
  assert.throws(() => validateSection("bank", { ifsc: "bad" }), /IFSC/);
  const g = validateSection("gst", { enabled: true, rates: "18, 5, 0, 5", defaultRate: "18", codeLabel: "SAC", defaultCode: "9954" });
  assert.deepEqual(g.rates, [0, 5, 18]);
  assert.throws(() => validateSection("gst", { rates: [5], defaultRate: 18 }), /default rate/);
  assert.throws(() => validateSection("numbering", { quotation: { prefix: "X", pattern: "{PREFIX}/{FY}/{SEQ}" }, invoice: { prefix: "X", pattern: "{PREFIX}/{FY}/{SEQ}" } }), /own prefix/);
  assert.throws(() => validateSection("numbering", { quotation: { prefix: "QT", pattern: "{PREFIX}/{FY}/{SEQ}" }, invoice: { prefix: "INV", pattern: "{PREFIX}/{FY}/{SEQ}" }, credit_note: { prefix: "INV", pattern: "{PREFIX}/{FY}/{SEQ}" } }), /own prefix/);
  assert.equal(validateSection("numbering", { quotation: { prefix: "QT", pattern: "{PREFIX}/{FY}/{SEQ}" }, invoice: { prefix: "INV", pattern: "{PREFIX}/{FY}/{SEQ}" } }).credit_note.prefix, "CN");
  assert.equal(mergeSettings({ gst: { defaultRate: 5 } }).gst.codeLabel, "HSN/SAC");
  assert.equal(mergeSettings({ gst: { defaultRate: 5 } }).gst.defaultRate, 5);
});

test("margins leave room for content", () => {
  assert.deepEqual(validateMargins({ top: 62, bottom: 43, left: 19, right: 19 }, A4), { top: 62, bottom: 43, left: 19, right: 19 });
  assert.throws(() => validateMargins({ top: 150, bottom: 120, left: 10, right: 10 }, A4), /too little room/);
});
