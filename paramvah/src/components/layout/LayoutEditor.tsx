"use client";
import { ChevronDown, ChevronRight, Copy, Eye, EyeOff, Plus, RotateCcw, Save, Trash2, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { buildRenderModel, computeDocument, docTitle, sampleDraftForLayout } from "@/lib/document";
import {
  defaultLayout, dependentsOf, formulaColumns, isNumeric, LIMITS, newColumn, newHeaderField, newSection, removeColumn, TYPE_LABEL, validateLayout,
  type Column, type ColumnType, type Formula, type HeaderField, type Layout, type Section, type SectionKind,
} from "@/lib/layout";
import type { LayoutType } from "@/lib/numbering";
import { A4, DEFAULT_MARGINS } from "@/lib/pdf/model";
import type { Letterhead } from "@/lib/store/types";
import { LivePreview } from "../editor/LivePreview";
import { useStore } from "../StoreProvider";
import { Button, Field, Pill, Skeleton, useAction } from "../ui/controls";
import { Confirm } from "../ui/modal";
import { useToast } from "../ui/toast";
import { FormulaBuilder } from "./FormulaBuilder";
import { SortableList } from "./SortableList";

const ROLE_NOTE: Record<string, string> = {
  serial: "Numbers rows 1, 2, 3…",
  description: "Filled from your saved items; suggestions appear while typing.",
  hsn: "Filled from the item's HSN/SAC.",
  qty: "Quantity.",
  unit: "Filled from the item's unit.",
  rate: "Filled from the item's rate.",
  gstRate: "Each row's GST rate.",
  amount: "Usually quantity × rate.",
};
const ADDABLE: ColumnType[] = ["text", "number", "currency", "percentage", "date", "dropdown", "calculated"];
const OTHER: Record<LayoutType, LayoutType> = { quotation: "invoice", invoice: "quotation" };

type Pending = { title: string; body: string; confirm: string; run: () => void } | null;

export function LayoutEditor({ docType, onDirtyChange }: { docType: LayoutType; onDirtyChange?: (dirty: boolean) => void }) {
  const { store, settings } = useStore();
  const toast = useToast();
  const { busy, run } = useAction();
  const [saved, setSaved] = useState<Layout | null>(null);
  const [draft, setDraft] = useState<Layout | null>(null);
  const [lh, setLh] = useState<{ meta: Letterhead | null; bytes: Uint8Array | null } | null>(null);
  const [open, setOpen] = useState<string | null>(null); // expanded column
  const [pending, setPending] = useState<Pending>(null);
  const [addType, setAddType] = useState<ColumnType>("text");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [l, lhs] = await Promise.all([store.getLayout(docType), store.listLetterheads()]);
      const meta = lhs.find((x) => x.isActive) ?? null;
      const bytes = meta ? await store.letterheadBytes(meta).catch(() => null) : null;
      if (cancelled) return;
      setSaved(l); setDraft(l); setLh({ meta, bytes });
    })().catch((e) => toast(e instanceof Error ? e.message : String(e), "err"));
    return () => { cancelled = true; };
  }, [store, docType, toast]);

  const dirty = !!draft && !!saved && JSON.stringify(draft) !== JSON.stringify(saved);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const errors = useMemo(() => (draft ? validateLayout(draft) : []), [draft]);
  const model = useMemo(() => {
    if (!draft || !settings || errors.length) return null;
    try {
      const d = sampleDraftForLayout(docType, draft, settings);
      return buildRenderModel({ draft: d, layout: draft, settings, computed: computeDocument(d, draft, settings), docNo: `${settings.numbering[docType].prefix}/26-27/0001`, watermark: "SAMPLE" });
    } catch { return null; }
  }, [draft, settings, docType, errors.length]);

  if (!draft || !saved || !settings || !lh) return <div className="card space-y-3"><Skeleton className="w-48" /><Skeleton /><Skeleton /><Skeleton className="h-48!" /></div>;

  const upd = (fn: (l: Layout) => Layout) => setDraft((l) => (l ? fn(l) : l));
  const updCol = (id: string, patch: Partial<Column>) => upd((l) => ({ ...l, columns: l.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const totalW = draft.columns.filter((c) => !c.hidden).reduce((a, c) => a + c.width, 0) || 1;
  const numericCols = draft.columns.filter((c) => isNumeric(c) && c.type !== "percentage");
  const pctCols = draft.columns.filter((c) => c.type === "percentage");

  const askDeleteColumn = (c: Column) => {
    if (draft.totalsColumn === c.id) { toast(`“${c.label}” feeds the totals. Choose another totals column first (below the list).`, "err"); return; }
    const deps = dependentsOf(draft, c.id);
    const roleNote = c.role && c.role !== "serial" && c.role !== "amount" ? ` Picking a saved item will no longer fill this column.` : "";
    if (!deps.length && !roleNote) { upd((l) => removeColumn(l, c.id)); return; }
    setPending({
      title: `Delete “${c.label}”?`,
      body: [deps.length ? `This column is used by ${deps.join(" and ")}. After deleting, ${deps.some((d) => d.includes("GST")) ? "every row will use your default GST rate" : ""}${deps.some((d) => d.includes("GST")) && deps.some((d) => d.includes("formula")) ? ", and " : ""}${deps.some((d) => d.includes("formula")) ? "it will count as 0 in those formulas — check them before saving" : ""}.` : "", roleNote, "Documents you've already issued are not affected."].filter(Boolean).join(" "),
      confirm: "Delete column",
      run: () => upd((l) => removeColumn(l, c.id)),
    });
  };

  const changeType = (c: Column, type: ColumnType) => {
    const apply = () => updCol(c.id, {
      type,
      formula: type === "calculated" ? (c.formula ?? newColumn(draft, "calculated").formula) : undefined,
      options: type === "dropdown" ? (c.options?.length ? c.options : ["Option 1", "Option 2"]) : undefined,
      align: undefined,
    });
    const usedBy = draft.columns.filter((x) => x.id !== c.id && formulaColumns(x.formula).has(c.id)).map((x) => `“${x.label}”`);
    const breaks = !["number", "currency", "percentage", "calculated"].includes(type);
    const gstBreak = draft.gstColumn === c.id && type !== "percentage";
    const totBreak = draft.totalsColumn === c.id && (breaks || type === "percentage");
    if ((usedBy.length && breaks) || gstBreak || totBreak) {
      setPending({
        title: `Change “${c.label}” to ${TYPE_LABEL[type]}?`,
        body: [usedBy.length && breaks ? `The formula in ${usedBy.join(", ")} uses this column and needs a number.` : "", totBreak ? "It currently feeds the totals." : "", gstBreak ? "It's currently the GST column." : "", "You'll need to fix that before saving."].filter(Boolean).join(" "),
        confirm: "Change type", run: apply,
      });
    } else apply();
  };

  const save = () => run("save", async () => {
    const l = await store.saveLayout(docType, draft);
    setSaved(l); setDraft(l);
  }, `${docType === "quotation" ? "Quotation" : "Invoice"} layout saved. New documents use it; issued ones keep theirs.`);

  const kindsPresent = new Set(draft.sections.map((s) => s.kind));
  const label = (k: keyof NonNullable<Layout["labels"]>, title: string, placeholder: string) => (
    <Field label={title}>{(id) => <input id={id} className="input" maxLength={40} placeholder={placeholder} value={draft.labels?.[k] ?? ""}
      onChange={(e) => upd((l) => ({ ...l, labels: { ...l.labels, [k]: e.target.value } }))} />}</Field>
  );

  return (
    <div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0 space-y-4">
          {/* Title & labels */}
          <section className="card">
            <div className="mb-3.5 flex flex-wrap items-center gap-2">
              <h2 className="flex-1 text-[15px] font-semibold">Title and labels</h2>
              <button type="button" onClick={() => document.getElementById("layout-preview")?.scrollIntoView({ behavior: "smooth" })} className="text-[13px] font-semibold text-accent xl:hidden">See preview ↓</button>
              <Button size="sm" variant="ghost" onClick={() => run("copy", async () => {
                const other = await store.getLayout(OTHER[docType]);
                setDraft({ ...other, version: draft.version, title: draft.title });
              }, `Copied from the ${OTHER[docType]} layout — review, then save`)} loading={busy === "copy"}><Copy className="size-4" />Copy from {OTHER[docType]} layout</Button>
            </div>
            <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
              <Field label="Document title" help="Printed at the top. Leave empty for the default.">{(id) => (
                <input id={id} className="input" maxLength={40} placeholder={docTitle(docType, settings)} value={draft.title ?? ""} onChange={(e) => upd((l) => ({ ...l, title: e.target.value }))} />)}</Field>
              {label("number", "Number label", docType === "quotation" ? "Quotation No." : "Invoice No.")}
              {label("date", "Date label", "Date")}
              {label("due", docType === "quotation" ? "Valid-until label" : "Due-date label", docType === "quotation" ? "Valid until" : "Due date")}
              {label("placeOfSupply", "Place of supply label", "Place of supply")}
              {label("billTo", "Customer heading", "Bill to")}
              {label("shipTo", "Site / ship-to heading", "Ship to / site")}
            </div>
          </section>

          {/* Columns */}
          <section className="card">
            <h2 className="text-[15px] font-semibold">Item table columns</h2>
            <p className="mb-3 text-[13px] text-muted">Drag to reorder. Widths are shares of the table width. Hidden columns are filled in on the document but not printed — handy for cost price used in a formula.</p>
            <div className="mb-3 flex h-6 overflow-hidden rounded-md border border-line text-[10.5px] font-semibold text-white" aria-label="Column widths on paper">
              {draft.columns.filter((c) => !c.hidden).map((c, i) => (
                <div key={c.id} className="truncate px-1 leading-6" title={`${c.label}: ${Math.round((c.width / totalW) * 100)}%`}
                  style={{ width: `${(c.width / totalW) * 100}%`, background: i % 2 ? "var(--dark)" : "color-mix(in srgb, var(--dark) 80%, white)" }}>{c.label}</div>
              ))}
            </div>
            <SortableList items={draft.columns} label={(c) => c.label} onChange={(cols) => upd((l) => ({ ...l, columns: cols }))}>
              {(c) => (
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input aria-label="Column name" className="input min-w-36 flex-1 py-1.5!" maxLength={LIMITS.label} value={c.label} onChange={(e) => updCol(c.id, { label: e.target.value })} />
                    <select aria-label={`Type of ${c.label}`} className="input w-auto! py-1.5!" value={c.type} disabled={c.type === "serial"} onChange={(e) => changeType(c, e.target.value as ColumnType)}>
                      {(c.type === "serial" ? ["serial" as ColumnType] : ADDABLE).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
                    </select>
                    <label className="flex items-center gap-1 text-[12px] text-muted">
                      <input aria-label={`Width of ${c.label}`} type="number" min={1} max={100} className="input w-16! px-2! py-1.5! text-right" value={c.width}
                        onChange={(e) => updCol(c.id, { width: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} />
                      <span className="w-9 tabular-nums">{c.hidden ? "—" : `${Math.round((c.width / totalW) * 100)}%`}</span>
                    </label>
                    <button type="button" aria-pressed={!c.hidden} aria-label={c.hidden ? `Print ${c.label}` : `Don't print ${c.label}`} title={c.hidden ? "Not printed — click to print" : "Printed — click to hide on PDF"}
                      onClick={() => updCol(c.id, { hidden: !c.hidden })} className={`rounded-md p-1.5 ${c.hidden ? "text-[#a86400] bg-[#fff4e0]" : "text-muted hover:bg-black/5"}`}>
                      {c.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                    <button type="button" aria-expanded={open === c.id} aria-label={`More options for ${c.label}`} onClick={() => setOpen(open === c.id ? null : c.id)} className="rounded-md p-1.5 text-muted hover:bg-black/5">
                      {open === c.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                    </button>
                    <button type="button" aria-label={`Delete ${c.label}`} onClick={() => askDeleteColumn(c)} className="rounded-md p-1.5 text-muted hover:bg-[#fdf1f0] hover:text-[#b3261e]"><Trash2 className="size-4" /></button>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 pl-0.5 text-[11.5px] text-muted">
                    {draft.totalsColumn === c.id ? <Pill tone="accent">Feeds totals</Pill> : null}
                    {draft.gstColumn === c.id ? <Pill tone="accent">GST rate</Pill> : null}
                    {c.type === "calculated" && c.formula ? <span>= {formulaLabel(c.formula, draft)}</span> : null}
                    {c.hidden ? <Pill tone="warn">Not printed</Pill> : null}
                  </div>
                  {open === c.id ? (
                    <div className="mt-2.5 space-y-3 rounded-lg bg-[#fafafb] p-3">
                      {c.role ? <p className="text-[12.5px] text-muted">Built-in column. {ROLE_NOTE[c.role]}</p> : null}
                      {c.type === "dropdown" ? (
                        <Field label="Choices (comma separated)">{(id) => <input id={id} className="input" defaultValue={(c.options ?? []).join(", ")}
                          onChange={(e) => updCol(c.id, { options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />}</Field>
                      ) : null}
                      {c.type === "calculated" ? <div><div className="label mb-1.5">Formula</div><FormulaBuilder layout={draft} column={c} onChange={(f: Formula) => updCol(c.id, { formula: f })} /></div> : null}
                      <Field label="Alignment on paper">{(id) => (
                        <select id={id} className="input w-auto!" value={c.align ?? ""} onChange={(e) => updCol(c.id, { align: (e.target.value || undefined) as Column["align"] })}>
                          <option value="">Automatic ({isNumeric(c) ? "right" : c.type === "serial" ? "centre" : "left"})</option>
                          <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option>
                        </select>)}</Field>
                    </div>
                  ) : null}
                </div>
              )}
            </SortableList>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select aria-label="Type of new column" className="input w-auto!" value={addType} onChange={(e) => setAddType(e.target.value as ColumnType)}>
                {ADDABLE.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
              <Button disabled={draft.columns.length >= LIMITS.columns} onClick={() => { const col = newColumn(draft, addType); upd((l) => ({ ...l, columns: [...l.columns, col] })); setOpen(col.id); }}>
                <Plus className="size-4" />Add column
              </Button>
              <span className="text-xs text-muted">{draft.columns.length}/{LIMITS.columns} columns</span>
            </div>
            <div className="mt-4 grid gap-x-4 gap-y-3.5 border-t border-line pt-4 sm:grid-cols-2">
              <Field label="Column that feeds the totals" help="Summed as the taxable value.">{(id) => (
                <select id={id} className="input" value={draft.totalsColumn} onChange={(e) => upd((l) => ({ ...l, totalsColumn: e.target.value }))}>
                  {!numericCols.some((c) => c.id === draft.totalsColumn) ? <option value={draft.totalsColumn}>— choose —</option> : null}
                  {numericCols.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>)}</Field>
              <Field label="GST rate column" help="Without one, every row uses the default rate.">{(id) => (
                <select id={id} className="input" value={draft.gstColumn ?? ""} onChange={(e) => upd((l) => ({ ...l, gstColumn: e.target.value || undefined }))}>
                  <option value="">None — use default ({settings.gst.defaultRate}%)</option>
                  {pctCols.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>)}</Field>
            </div>
          </section>

          {/* Header fields */}
          <section className="card">
            <h2 className="text-[15px] font-semibold">Header fields</h2>
            <p className="mb-3 text-[13px] text-muted">Extra details printed next to the number and date, such as PO number or delivery date. Empty fields are left off the document.</p>
            {draft.headerFields.length ? (
              <SortableList items={draft.headerFields} label={(f) => f.label} onChange={(fs) => upd((l) => ({ ...l, headerFields: fs }))}>
                {(f: HeaderField) => (
                  <div className="flex flex-wrap items-center gap-2">
                    <input aria-label="Field name" className="input min-w-36 flex-1 py-1.5!" maxLength={LIMITS.label} value={f.label}
                      onChange={(e) => upd((l) => ({ ...l, headerFields: l.headerFields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)) }))} />
                    <select aria-label={`Type of ${f.label}`} className="input w-auto! py-1.5!" value={f.type}
                      onChange={(e) => upd((l) => ({ ...l, headerFields: l.headerFields.map((x) => (x.id === f.id ? { ...x, type: e.target.value as HeaderField["type"] } : x)) }))}>
                      <option value="text">Text</option><option value="date">Date</option><option value="number">Number</option>
                    </select>
                    <button type="button" aria-label={`Delete ${f.label}`} onClick={() => upd((l) => ({ ...l, headerFields: l.headerFields.filter((x) => x.id !== f.id) }))} className="rounded-md p-1.5 text-muted hover:bg-[#fdf1f0] hover:text-[#b3261e]"><Trash2 className="size-4" /></button>
                  </div>
                )}
              </SortableList>
            ) : <p className="rounded-lg border border-dashed border-line p-4 text-center text-[13px] text-muted">No header fields.</p>}
            <Button className="mt-3" disabled={draft.headerFields.length >= LIMITS.headerFields} onClick={() => upd((l) => ({ ...l, headerFields: [...l.headerFields, newHeaderField()] }))}><Plus className="size-4" />Add field</Button>
          </section>

          {/* Sections */}
          <section className="card">
            <h2 className="text-[15px] font-semibold">Sections</h2>
            <p className="mb-3 text-[13px] text-muted">Printed below the totals, in this order. Text you enter for a custom section is the default; you can change it on each document.</p>
            <SortableList items={draft.sections} label={(s) => s.title} onChange={(ss) => upd((l) => ({ ...l, sections: ss }))}>
              {(s: Section) => (
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input aria-label="Section title" className="input min-w-36 flex-1 py-1.5!" maxLength={LIMITS.label} value={s.title}
                      onChange={(e) => upd((l) => ({ ...l, sections: l.sections.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)) }))} />
                    <Pill>{s.kind === "custom" ? "Custom text" : s.kind === "bank" ? "From bank settings" : s.kind === "signature" ? "Signature block" : s.kind === "terms" ? "Terms" : "Notes"}</Pill>
                    <button type="button" aria-pressed={s.visible} aria-label={s.visible ? `Hide ${s.title}` : `Show ${s.title}`} title={s.visible ? "Shown — click to hide" : "Hidden — click to show"}
                      onClick={() => upd((l) => ({ ...l, sections: l.sections.map((x) => (x.id === s.id ? { ...x, visible: !x.visible } : x)) }))}
                      className={`rounded-md p-1.5 ${!s.visible ? "text-[#a86400] bg-[#fff4e0]" : "text-muted hover:bg-black/5"}`}>{s.visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</button>
                    <button type="button" aria-label={`Delete ${s.title}`} onClick={() => upd((l) => ({ ...l, sections: l.sections.filter((x) => x.id !== s.id) }))} className="rounded-md p-1.5 text-muted hover:bg-[#fdf1f0] hover:text-[#b3261e]"><Trash2 className="size-4" /></button>
                  </div>
                  {s.kind === "custom" ? (
                    <textarea aria-label={`Default text for ${s.title}`} className="input mt-2 min-h-16" placeholder="Default text (editable on each document)" value={s.text ?? ""}
                      onChange={(e) => upd((l) => ({ ...l, sections: l.sections.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x)) }))} />
                  ) : null}
                </div>
              )}
            </SortableList>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={draft.sections.length >= LIMITS.sections} onClick={() => upd((l) => ({ ...l, sections: [...l.sections, newSection("custom")] }))}><Plus className="size-4" />Custom text section</Button>
              {(["bank", "terms", "notes", "signature"] as SectionKind[]).filter((k) => !kindsPresent.has(k)).map((k) => (
                <Button key={k} variant="ghost" onClick={() => upd((l) => ({ ...l, sections: [...l.sections, newSection(k)] }))}><Plus className="size-4" />{newSection(k).title}</Button>
              ))}
            </div>
          </section>
        </div>

        {/* Preview */}
        <aside id="layout-preview" className="scroll-mt-20">
          <div className="card sticky top-20 p-3.5">
            <h2 className="mb-2 text-[15px] font-semibold">Preview <span className="text-[12.5px] font-normal text-muted">· sample data</span></h2>
            {errors.length ? (
              <div className="rounded-lg bg-[#fdf1f0] p-3 text-[13px] text-[#8a1f17]"><b>Fix these to see the preview:</b><ul className="mt-1 list-disc pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul></div>
            ) : (
              <LivePreview model={model} page={lh.meta?.page ?? A4} margins={lh.meta?.margins ?? DEFAULT_MARGINS} letterhead={lh.bytes} auto />
            )}
          </div>
        </aside>
      </div>

      {/* Save bar */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex flex-wrap items-center gap-2 border-t border-line bg-white/95 px-4 py-3 backdrop-blur md:-mx-7 md:px-7">
        <div className="min-w-0 flex-1 text-[13px]">
          {dirty ? <b className="text-[#a86400]">Unsaved changes</b> : <span className="text-muted">{saved.version ? `Saved · version ${saved.version}` : "Using the default layout"}</span>}
          {errors.length ? <span className="ml-2 text-[#b3261e]">· {errors.length} problem{errors.length === 1 ? "" : "s"} to fix</span> : null}
        </div>
        <Button variant="ghost" onClick={() => setPending({ title: "Restore the default layout?", body: "This puts back the standard columns, fields and sections in the editor. Nothing changes until you click Save layout, and issued documents are never affected.", confirm: "Restore default", run: () => setDraft({ ...defaultLayout(docType), version: draft.version }) })}>
          <RotateCcw className="size-4" /><span className="hidden sm:inline">Restore default</span>
        </Button>
        <Button variant="ghost" disabled={!dirty} onClick={() => setDraft(saved)}><Undo2 className="size-4" /><span className="hidden sm:inline">Discard</span></Button>
        <Button variant="primary" disabled={!dirty || errors.length > 0} loading={busy === "save"} busyText="Saving…" onClick={save}><Save className="size-4" />Save layout</Button>
      </div>

      <Confirm open={!!pending} title={pending?.title ?? ""} confirmText={pending?.confirm} danger={pending?.confirm.startsWith("Delete")} onClose={() => setPending(null)}
        onConfirm={() => { pending?.run(); setPending(null); }}>
        <p className="text-[14px]">{pending?.body}</p>
      </Confirm>
    </div>
  );
}

function formulaLabel(f: Formula, l: Layout): string {
  const name = (o: Formula["a"]): string => ("col" in o ? l.columns.find((c) => c.id === o.col)?.label ?? "?" : "num" in o ? String(o.num) : `(${formulaLabel(o, l)})`);
  const sym = { "+": "+", "-": "−", "*": "×", "/": "÷" }[f.op];
  if (f.op === "*" && "num" in f.b && f.b.num === 1) return name(f.a);
  return `${"op" in f.a ? formulaLabel(f.a, l) : name(f.a)} ${sym} ${name(f.b)}`;
}
