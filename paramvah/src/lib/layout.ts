/**
 * Document layouts: item-table columns, header fields and sections.
 * Phase 2 uses the defaults below; Phase 3 adds the editor. Every saved document keeps a copy of its layout.
 */
import type { DocType } from "./numbering";

export type ColumnType = "serial" | "text" | "number" | "currency" | "percentage" | "date" | "dropdown" | "calculated";
/** What a column means to the app (used for the item catalogue and GST). Custom columns have no role. */
export type ColumnRole = "serial" | "description" | "hsn" | "qty" | "unit" | "rate" | "gstRate" | "amount";

/** A formula is a small tree: operand (op operand). Operands are columns, numbers or nested formulas. */
export type Operand = { col: string } | { num: number } | Formula;
export type Formula = { op: "+" | "-" | "*" | "/"; a: Operand; b: Operand };

export type Column = {
  id: string;
  label: string;
  type: ColumnType;
  width: number; // relative width (percent of table)
  align?: "left" | "right" | "center";
  hidden?: boolean;
  role?: ColumnRole;
  options?: string[]; // dropdown
  formula?: Formula; // calculated
};
export type HeaderField = { id: string; label: string; type: "text" | "date" | "number" };
export type SectionKind = "bank" | "terms" | "notes" | "signature" | "custom";
export type Section = { id: string; kind: SectionKind; title: string; visible: boolean; text?: string };

export type Layout = {
  version: number;
  columns: Column[];
  headerFields: HeaderField[];
  sections: Section[];
  totalsColumn: string; // column whose values are summed as the taxable value
  gstColumn?: string; // column holding each row's GST %
};

export function defaultLayout(docType: DocType): Layout {
  const columns: Column[] = [
    { id: "sno", label: "#", type: "serial", width: 5, align: "center", role: "serial" },
    { id: "description", label: docType === "quotation" ? "Description of work" : "Description", type: "text", width: 35, align: "left", role: "description" },
    { id: "hsn", label: "HSN/SAC", type: "text", width: 9, align: "center", role: "hsn" },
    { id: "qty", label: "Qty", type: "number", width: 8, align: "right", role: "qty" },
    { id: "unit", label: "Unit", type: "text", width: 7, align: "center", role: "unit" },
    { id: "rate", label: "Rate (₹)", type: "currency", width: 13, align: "right", role: "rate" },
    { id: "gst", label: "GST %", type: "percentage", width: 7, align: "center", role: "gstRate" },
    { id: "amount", label: "Amount (₹)", type: "calculated", width: 16, align: "right", role: "amount", formula: { op: "*", a: { col: "qty" }, b: { col: "rate" } } },
  ];
  const headerFields: HeaderField[] = docType === "quotation"
    ? [{ id: "subject", label: "Subject", type: "text" }, { id: "site", label: "Site / project", type: "text" }]
    : [{ id: "po", label: "PO No.", type: "text" }, { id: "poDate", label: "PO date", type: "date" }, { id: "site", label: "Site / project", type: "text" }];
  const sections: Section[] = [
    { id: "bank", kind: "bank", title: "Bank details", visible: docType === "invoice" },
    { id: "terms", kind: "terms", title: "Terms & conditions", visible: true },
    { id: "notes", kind: "notes", title: "Notes", visible: true },
    { id: "signature", kind: "signature", title: "Signature", visible: true },
  ];
  return { version: 0, columns, headerFields, sections, totalsColumn: "amount", gstColumn: "gst" };
}

/** Columns a formula reads. */
export function formulaColumns(f: Operand | undefined, out = new Set<string>()): Set<string> {
  if (!f) return out;
  if ("col" in f) out.add(f.col);
  else if ("op" in f) { formulaColumns(f.a, out); formulaColumns(f.b, out); }
  return out;
}

/** Which calculations (and totals/GST) depend on a column — used to warn before deleting it. */
export function dependentsOf(layout: Layout, colId: string): string[] {
  const out: string[] = [];
  for (const c of layout.columns) if (c.type === "calculated" && formulaColumns(c.formula).has(colId)) out.push(`“${c.label}” formula`);
  if (layout.totalsColumn === colId) out.push("the totals");
  if (layout.gstColumn === colId) out.push("GST calculation");
  return out;
}

/** Order calculated columns so each runs after the columns it uses. Throws on a circular formula. */
export function calcOrder(layout: Layout): Column[] {
  const calc = layout.columns.filter((c) => c.type === "calculated");
  const done = new Set<string>(), visiting = new Set<string>(), out: Column[] = [];
  const byId = new Map(calc.map((c) => [c.id, c]));
  const visit = (c: Column) => {
    if (done.has(c.id)) return;
    if (visiting.has(c.id)) throw new Error(`The formula in “${c.label}” refers back to itself.`);
    visiting.add(c.id);
    for (const dep of formulaColumns(c.formula)) { const d = byId.get(dep); if (d) visit(d); }
    visiting.delete(c.id); done.add(c.id); out.push(c);
  };
  calc.forEach(visit);
  return out;
}

export function evalFormula(f: Operand | undefined, values: Record<string, number>): number {
  if (!f) return 0;
  if ("num" in f) return Number(f.num) || 0;
  if ("col" in f) return Number(values[f.col]) || 0;
  const a = evalFormula(f.a, values), b = evalFormula(f.b, values);
  switch (f.op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/": return b === 0 ? 0 : a / b;
  }
}

export function formulaText(f: Operand | undefined, layout: Layout): string {
  if (!f) return "";
  if ("num" in f) return String(f.num);
  if ("col" in f) return layout.columns.find((c) => c.id === f.col)?.label ?? "?";
  const sym = { "+": "+", "-": "−", "*": "×", "/": "÷" }[f.op];
  const wrap = (o: Operand) => ("op" in o ? `(${formulaText(o, layout)})` : formulaText(o, layout));
  return `${wrap(f.a)} ${sym} ${wrap(f.b)}`;
}

export const numericTypes: ColumnType[] = ["number", "currency", "percentage", "calculated"];
export const isNumeric = (c: Column) => numericTypes.includes(c.type);
