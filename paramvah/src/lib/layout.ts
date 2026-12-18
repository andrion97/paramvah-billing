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
  hidden?: boolean; // not printed on the PDF (still editable in the document)
  role?: ColumnRole;
  options?: string[]; // dropdown
  formula?: Formula; // calculated
};
export type HeaderField = { id: string; label: string; type: "text" | "date" | "number" };
export type SectionKind = "bank" | "terms" | "notes" | "signature" | "custom";
export type Section = { id: string; kind: SectionKind; title: string; visible: boolean; text?: string };

/** Renames for the fixed parts of the document (empty = default wording). */
export type Labels = { number?: string; date?: string; due?: string; placeOfSupply?: string; billTo?: string; shipTo?: string };

export type Layout = {
  version: number;
  title?: string; // e.g. "ESTIMATE" instead of "QUOTATION"; empty = default
  labels?: Labels;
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

// ---------------------------------------------------------------------------
// Editing helpers (Phase 3)
// ---------------------------------------------------------------------------

export const LIMITS = { columns: 16, headerFields: 12, sections: 12, label: 40 };
export const TYPE_LABEL: Record<ColumnType, string> = {
  serial: "Row number", text: "Text", number: "Number", currency: "Currency (₹)", percentage: "Percentage",
  date: "Date", dropdown: "Dropdown", calculated: "Calculated",
};
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;

export function newColumn(layout: Layout, type: ColumnType = "text"): Column {
  const col: Column = { id: uid("c"), label: "New column", type, width: 10 };
  if (type === "dropdown") col.options = ["Option 1", "Option 2"];
  if (type === "calculated") {
    const qty = layout.columns.find((c) => c.role === "qty"), rate = layout.columns.find((c) => c.role === "rate");
    col.formula = qty && rate ? { op: "*", a: { col: qty.id }, b: { col: rate.id } } : { op: "*", a: { num: 1 }, b: { num: 1 } };
  }
  return col;
}
export const newHeaderField = (): HeaderField => ({ id: uid("f"), label: "New field", type: "text" });
export const newSection = (kind: SectionKind = "custom"): Section => {
  const titles: Record<SectionKind, string> = { bank: "Bank details", terms: "Terms & conditions", notes: "Notes", signature: "Signature", custom: "New section" };
  return { id: kind === "custom" ? uid("s") : kind, kind, title: titles[kind], visible: true, text: kind === "custom" ? "" : undefined };
};

/** Replace every reference to a column inside a formula with 0. */
export function stripColumn(f: Operand, colId: string): Operand {
  if ("col" in f) return f.col === colId ? { num: 0 } : f;
  if ("op" in f) return { op: f.op, a: stripColumn(f.a, colId), b: stripColumn(f.b, colId) };
  return f;
}

/** Deletes a column. Formulas that used it treat it as 0; GST falls back to the default rate. The totals column can't be deleted. */
export function removeColumn(layout: Layout, colId: string): Layout {
  if (layout.totalsColumn === colId) throw new Error("This column feeds the totals. Choose another totals column first.");
  return {
    ...layout,
    gstColumn: layout.gstColumn === colId ? undefined : layout.gstColumn,
    columns: layout.columns.filter((c) => c.id !== colId).map((c) => (c.formula ? { ...c, formula: stripColumn(c.formula, colId) as Formula } : c)),
  };
}

/** A formula as a flat list for the builder: first ⟶ (op, operand) ⟶ (op, operand)… evaluated left to right. */
export type Step = { op: Formula["op"]; operand: { col: string } | { num: number } };
export type Steps = { first: { col: string } | { num: number }; rest: Step[] };

export function toSteps(f: Operand | undefined): Steps | null {
  if (!f) return null;
  if ("col" in f || "num" in f) return { first: f, rest: [] };
  if ("op" in f.b) return null; // nested on the right: not expressible as simple steps
  const left = toSteps(f.a);
  return left ? { first: left.first, rest: [...left.rest, { op: f.op, operand: f.b as Step["operand"] }] } : null;
}
export function fromSteps(st: Steps): Operand {
  return st.rest.reduce<Operand>((acc, s) => ({ op: s.op, a: acc, b: s.operand }), st.first);
}

/** Problems that stop a layout being saved. */
export function validateLayout(l: Layout): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  if (!l.columns.length) errs.push("Add at least one column.");
  if (l.columns.length > LIMITS.columns) errs.push(`At most ${LIMITS.columns} columns fit on a page.`);
  if (!l.columns.some((c) => !c.hidden)) errs.push("At least one column must be printed.");
  for (const c of l.columns) {
    if (ids.has(c.id)) errs.push(`Duplicate column id ${c.id}.`);
    ids.add(c.id);
    if (!c.label.trim()) errs.push("Every column needs a name.");
    if (c.label.length > LIMITS.label) errs.push(`Column name “${c.label.slice(0, 20)}…” is too long.`);
    if (!(c.width >= 1 && c.width <= 100)) errs.push(`Width of “${c.label}” must be between 1 and 100.`);
    if (c.type === "dropdown" && !(c.options ?? []).filter((o) => o.trim()).length) errs.push(`Dropdown “${c.label}” needs at least one option.`);
    if (c.type === "calculated") {
      if (!c.formula) errs.push(`“${c.label}” needs a formula.`);
      for (const ref of formulaColumns(c.formula)) {
        const t = l.columns.find((x) => x.id === ref);
        if (!t) errs.push(`The formula in “${c.label}” uses a column that no longer exists.`);
        else if (!isNumeric(t)) errs.push(`The formula in “${c.label}” uses “${t.label}”, which is not a number column.`);
      }
    }
  }
  try { calcOrder(l); } catch (e) { errs.push((e as Error).message); }
  const tot = l.columns.find((c) => c.id === l.totalsColumn);
  if (!tot) errs.push("Choose which column feeds the totals.");
  else if (!isNumeric(tot) || tot.type === "percentage") errs.push(`The totals column “${tot.label}” must be a number, currency or calculated column.`);
  if (l.gstColumn) {
    const g = l.columns.find((c) => c.id === l.gstColumn);
    if (!g) errs.push("The GST column no longer exists.");
    else if (g.type !== "percentage") errs.push(`The GST column “${g.label}” must be a percentage column.`);
  }
  if (l.headerFields.length > LIMITS.headerFields) errs.push(`At most ${LIMITS.headerFields} header fields.`);
  for (const f of l.headerFields) if (!f.label.trim()) errs.push("Every header field needs a name.");
  if (l.sections.length > LIMITS.sections) errs.push(`At most ${LIMITS.sections} sections.`);
  for (const s of l.sections) if (!s.title.trim()) errs.push("Every section needs a title.");
  if ((l.title ?? "").length > 40) errs.push("The document title is too long.");
  return [...new Set(errs)];
}
