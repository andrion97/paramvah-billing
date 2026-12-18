"use client";
import { Plus, X } from "lucide-react";
import { formatINR } from "@/lib/money";
import { evalFormula, formulaColumns, fromSteps, isNumeric, toSteps, type Column, type Formula, type Layout, type Step, type Steps } from "@/lib/layout";

const OPS: [Step["op"], string][] = [["*", "×"], ["/", "÷"], ["+", "+"], ["-", "−"]];
type Operand = Steps["first"];

/**
 * Builds a formula from simple steps, worked out left to right:
 * e.g.  Amount × Discount % ÷ 100.  For “Amount − discount”, make a “Discount” column first, then Amount − Discount.
 */
export function FormulaBuilder({ layout, column, onChange }: { layout: Layout; column: Column; onChange: (f: Formula) => void }) {
  // Columns this formula may use: number-type columns other than itself, and none that (directly) use this column.
  const usable = layout.columns.filter((c) => c.id !== column.id && isNumeric(c) && !formulaColumns(c.formula).has(column.id));
  const steps = toSteps(column.formula);
  if (!steps) {
    return (
      <div className="rounded-lg bg-[#f6f6f8] p-3 text-[13px]">
        This formula is too complex for the simple builder.{" "}
        <button type="button" className="font-semibold text-accent" onClick={() => onChange(fromSteps({ first: { num: 0 }, rest: [] }) as Formula)}>Start again</button>
      </div>
    );
  }
  const set = (st: Steps) => {
    const f = fromSteps(st);
    onChange(("op" in f ? f : { op: "*", a: f, b: { num: 1 } }) as Formula); // a single operand is stored as “× 1”
  };
  // Drop a trailing “× 1” so a single operand shows as one box.
  const shown: Steps = steps.rest.length === 1 && steps.rest[0].op === "*" && "num" in steps.rest[0].operand && steps.rest[0].operand.num === 1
    ? { first: steps.first, rest: [] } : steps;

  // A render helper (not a component) so inputs keep focus while typing.
  const operandPicker = (value: Operand, onPick: (o: Operand) => void, label: string) => (
    <span className="inline-flex items-center gap-1">
      <select aria-label={label} className="input w-auto! py-1.5!" value={"col" in value ? `c:${value.col}` : "num"}
        onChange={(e) => onPick(e.target.value === "num" ? { num: 0 } : { col: e.target.value.slice(2) })}>
        {usable.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.label}</option>)}
        <option value="num">A fixed number…</option>
      </select>
      {"num" in value ? (
        <input aria-label={`${label} number`} className="input w-20! py-1.5!" inputMode="decimal" defaultValue={String(value.num)}
          onChange={(e) => onPick({ num: Number(e.target.value.replace(/[^\d.-]/g, "")) || 0 })} />
      ) : null}
    </span>
  );

  // Example with simple sample values so the result is easy to sanity-check.
  const sample: Record<string, number> = {};
  for (const c of layout.columns) sample[c.id] = c.role === "qty" ? 10 : c.role === "rate" ? 1000 : c.type === "percentage" ? 5 : 100;
  for (const c of layout.columns) if (c.type === "calculated" && c.id !== column.id) sample[c.id] = evalFormula(c.formula, sample);
  const example = evalFormula(fromSteps(shown), sample);
  const exampleText = [shown.first, ...shown.rest.map((s) => s.operand)].map((o) => ("col" in o ? sample[o.col] : o.num));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[13px] font-semibold">=</span>
        {operandPicker(shown.first, (o) => set({ ...shown, first: o }), "First value")}
        {shown.rest.map((s, i) => (
          <span key={i} className="inline-flex items-center gap-1">
            <select aria-label={`Operator ${i + 1}`} className="input w-14! py-1.5! text-center" value={s.op}
              onChange={(e) => set({ ...shown, rest: shown.rest.map((x, j) => (j === i ? { ...x, op: e.target.value as Step["op"] } : x)) })}>
              {OPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {operandPicker(s.operand, (o) => set({ ...shown, rest: shown.rest.map((x, j) => (j === i ? { ...x, operand: o } : x)) }), `Value ${i + 2}`)}
            <button type="button" aria-label={`Remove step ${i + 1}`} className="rounded p-1 text-muted hover:bg-black/5" onClick={() => set({ ...shown, rest: shown.rest.filter((_, j) => j !== i) })}><X className="size-3.5" /></button>
          </span>
        ))}
        {shown.rest.length < 4 ? (
          <button type="button" className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#c9c9d2] px-2 py-1 text-[12.5px] font-semibold hover:border-accent hover:text-accent"
            onClick={() => set({ ...shown, rest: [...shown.rest, { op: "*", operand: usable[0] ? { col: usable[0].id } : { num: 1 } }] })}>
            <Plus className="size-3.5" />Add step
          </button>
        ) : null}
      </div>
      <p className="text-xs text-muted">
        Worked out left to right. Example: {exampleText.map((n, i) => <span key={i}>{i ? ` ${OPS.find((o) => o[0] === shown.rest[i - 1].op)![1]} ` : ""}{n}</span>)} = <b className="text-ink">{formatINR(example, false)}</b>
      </p>
    </div>
  );
}
