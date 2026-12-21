import { amountInWords, formatINR, round2 } from "../money";
import { dmy, todayIso } from "../dates";
import { stateName } from "../gst";
import type { Settings } from "../settings";
import type { RenderModel } from "./model";

const WORKS: [string, string, number, number][] = [
  ["Site survey and measurement", "Nos", 1, 15000], ["Supply of materials as per approved list", "Lot", 1, 35700],
  ["Installation and fixing charges", "Nos", 12, 5200], ["Skilled labour", "Hrs", 48, 650],
  ["Transport and handling", "Trip", 3, 2500], ["Testing and commissioning", "Nos", 1, 8500],
  ["Annual maintenance (first year)", "Year", 1, 24000], ["Spare parts kit", "Set", 2, 4600],
  ["Design and drawings", "Nos", 1, 18000], ["Site supervision", "Days", 10, 2200],
  ["Consumables", "Lot", 1, 3150], ["Training for your staff", "Hrs", 4, 1500],
];

/** A realistic sample tax invoice used to test letterheads, margins and page breaks. */
export function sampleModel(s: Settings, n: number): RenderModel {
  const rows: string[][] = [];
  let sub = 0;
  for (let i = 0; i < n; i++) {
    const w = WORKS[i % WORKS.length];
    const amt = round2(w[2] * w[3]);
    sub += amt;
    const block = i >= WORKS.length ? ` (Block ${Math.floor(i / WORKS.length) + 1})` : "";
    rows.push([String(i + 1), w[0] + block, s.gst.defaultCode || "", String(w[2]), w[1], formatINR(w[3], false), formatINR(amt, false)]);
  }
  sub = round2(sub);
  const rate = s.gst.defaultRate || 18;
  const half = round2((sub * rate) / 200);
  const raw = round2(sub + half * 2);
  const grand = s.gst.roundOff ? Math.round(raw) : raw;
  const b = s.business, bank = s.bank;
  const totals: [string, string, boolean?][] = [
    ["Taxable value", formatINR(sub)],
    [`CGST @ ${rate / 2}%`, formatINR(half)],
    [`SGST @ ${rate / 2}%`, formatINR(half)],
  ];
  if (s.gst.roundOff) totals.push(["Round off", formatINR(round2(grand - raw))]);
  totals.push(["Grand total", formatINR(grand), true]);
  return {
    title: "TAX INVOICE (SAMPLE)",
    accent: s.appearance.accentColor,
    dark: s.appearance.darkColor,
    parties: [{ heading: "Bill to", lines: ["Sample Customer Pvt Ltd", "2nd Cross, Kodialbail", "Mangaluru 575003, Karnataka", "GSTIN: 29ABCDE1234F1ZW"] }],
    right: [
      ["Invoice No.", `${s.numbering.invoice.prefix}/26-27/0001`],
      ["Date", dmy(todayIso())],
      ["Place of supply", `${b.stateCode} – ${stateName(b.stateCode)}`],
      ["PO No.", "PO-4471"],
    ],
    table: {
      columns: [
        { label: "#", width: 5, align: "center" }, { label: "Description", width: 37, align: "left" },
        { label: s.gst.codeLabel || "SAC", width: 9, align: "center" }, { label: "Qty", width: 9, align: "right" },
        { label: "Unit", width: 8, align: "center" }, { label: "Rate (₹)", width: 14, align: "right" },
        { label: "Amount (₹)", width: 18, align: "right" },
      ],
      rows,
    },
    totals,
    amountWords: amountInWords(grand),
    sections: [
      ...(bank.accountNumber ? [{
        title: "Bank details",
        text: [
          `Account name: ${bank.accountName || b.legalName}`, `Account no.: ${bank.accountNumber}`,
          `IFSC: ${bank.ifsc || "—"}   Bank: ${bank.bankName || "—"}${bank.branch ? ", " + bank.branch : ""}`,
          bank.upiId ? `UPI: ${bank.upiId}` : "",
        ].filter(Boolean).join("\n"),
      }] : []),

      { title: "Terms & conditions", text: s.terms.invoice },
    ],
    signature: { forLine: `For ${b.legalName || b.tradeName}`, name: b.signatoryName, title: b.signatoryTitle },
  };
}
