"use client";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { blankRow, rowId, type DraftRow, type SettingsForDoc } from "@/lib/document";
import { isNumeric, type Column, type Layout } from "@/lib/layout";
import { formatINR } from "@/lib/money";
import type { Item } from "@/lib/records";
import { DateInput } from "./DateInput";

type Props = {
  layout: Layout;
  rows: DraftRow[];
  setRows: (fn: (rows: DraftRow[]) => DraftRow[]) => void;
  items: Item[];
  settings: SettingsForDoc;
  taxEnabled: boolean;
  calc: Map<string, Record<string, number>>; // computed values by row id
};

/** Editable item table: a grid on laptops, one card per row on phones. Rows can be dragged to reorder. */
export function ItemsTable({ layout, rows, setRows, items, settings, taxEnabled, calc }: Props) {
  // Hidden columns are still filled in here (e.g. cost price for a formula); they just aren't printed.
  const cols = useMemo(() => layout.columns.filter((c) => taxEnabled || c.role !== "gstRate"), [layout, taxEnabled]);
  const minOf = (c: Column) =>
    c.type === "serial" ? 26 : c.role === "description" ? 190 : c.type === "date" ? 120 : c.type === "calculated" ? 92 : c.type === "currency" ? 80 : c.role === "unit" ? 54 : c.role === "gstRate" ? 68 : 60;
  const template = `24px ${cols.map((c) => `minmax(${minOf(c)}px, ${c.width}fr)`).join(" ")} 52px`;
  const minWidth = 92 + cols.reduce((a, c) => a + minOf(c) + 6, 0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setRows((rs) => arrayMove(rs, rs.findIndex((r) => r.id === e.active.id), rs.findIndex((r) => r.id === e.over!.id)));
  };

  const setCell = useCallback((id: string, col: string, value: string) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, cells: { ...r.cells, [col]: value } } : r))), [setRows]);
  const fillFromItem = useCallback((id: string, it: Item) => setRows((rs) => rs.map((r) => {
    if (r.id !== id) return r;
    const cells = { ...r.cells };
    for (const c of layout.columns) {
      if (c.role === "description") cells[c.id] = it.description ? `${it.name} — ${it.description}` : it.name;
      if (c.role === "hsn") cells[c.id] = it.hsnSac || cells[c.id];
      if (c.role === "unit") cells[c.id] = it.unit;
      if (c.role === "rate") cells[c.id] = String(it.rate);
      if (c.role === "gstRate") cells[c.id] = String(it.gstRate ?? settings.gst.defaultRate);
      if (c.role === "qty" && !cells[c.id]) cells[c.id] = "1";
    }
    return { ...r, itemId: it.id, cells };
  })), [layout, settings, setRows]);
  const remove = useCallback((id: string) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : [blankRow(layout, settings)])), [layout, settings, setRows]);
  const duplicate = useCallback((id: string) => setRows((rs) => {
    const i = rs.findIndex((r) => r.id === id);
    const copy = { ...rs[i], id: rowId(), cells: { ...rs[i].cells } };
    return [...rs.slice(0, i + 1), copy, ...rs.slice(i + 1)];
  }), [setRows]);
  const add = (n = 1) => setRows((rs) => [...rs, ...Array.from({ length: n }, () => blankRow(layout, settings))]);

  return (
    <div>
      <div className="overflow-x-auto md:rounded-lg md:border md:border-line">
        <div style={{ ["--cols" as string]: template, ["--minw" as string]: `${minWidth}px` } as CSSProperties} className="md:min-w-[var(--minw)]">
            <div className="hidden gap-1.5 bg-[#f6f6f8] px-2 py-2 text-xs font-semibold text-muted md:grid md:[grid-template-columns:var(--cols)]">
              <span />
              {cols.map((c) => <span key={c.id} className={`truncate ${isNumeric(c) ? "text-right" : c.type === "serial" || c.role === "gstRate" ? "text-center" : ""} ${c.hidden ? "italic opacity-70" : ""}`} title={c.hidden ? `${c.label} (not printed)` : c.label}>{c.label}{c.hidden ? <span className="ml-1 text-[10px] font-normal">(not printed)</span> : null}</span>)}
              <span />
            </div>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
                {rows.map((r, i) => (
                  <Row key={r.id} row={r} index={i} cols={cols} template={template} items={items} rates={settings.gst.rates}
                    calcKey={JSON.stringify(calc.get(r.id) ?? null)} setCell={setCell} fillFromItem={fillFromItem} remove={remove} duplicate={duplicate} />
                ))}
              </SortableContext>
            </DndContext>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => add()} className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#c9c9d2] bg-white px-3 py-2 font-semibold hover:border-accent hover:text-accent"><Plus className="size-4" />Add row</button>
        <button type="button" onClick={() => add(5)} className="rounded-lg px-3 py-2 font-semibold text-muted hover:bg-black/5">+5 rows</button>
        <span className="flex-1" />
        <span className="self-center text-xs text-muted">{rows.length} row{rows.length === 1 ? "" : "s"} · drag <GripVertical className="inline size-3.5" /> to reorder · empty rows are ignored</span>
      </div>
    </div>
  );
}

type RowProps = {
  row: DraftRow; index: number; cols: Column[]; template: string; items: Item[]; rates: number[]; calcKey: string;
  setCell: (id: string, col: string, v: string) => void; fillFromItem: (id: string, it: Item) => void;
  remove: (id: string) => void; duplicate: (id: string) => void;
};

const Row = memo(function Row({ row, index, cols, template, items, rates, calcKey, setCell, fillFromItem, remove, duplicate }: RowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.id });
  const calc = useMemo(() => (JSON.parse(calcKey) ?? {}) as Record<string, number>, [calcKey]);
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, ["--cols" as string]: template, zIndex: isDragging ? 20 : undefined };

  return (
    <div ref={setNodeRef} style={style}
      className={`mb-2.5 rounded-xl border border-line bg-white p-3 md:mb-0 md:grid md:items-start md:gap-1.5 md:rounded-none md:border-0 md:border-t md:px-2 md:py-1.5 md:[grid-template-columns:var(--cols)] ${isDragging ? "shadow-lg ring-2 ring-accent" : ""}`}>
      <div className="mb-2 flex items-center gap-2 md:mb-0 md:block">
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Drag row ${index + 1}`}
          className="cursor-grab touch-none rounded p-1 text-muted hover:bg-black/5 active:cursor-grabbing md:mt-1.5"><GripVertical className="size-4" /></button>
        <b className="md:hidden">Row {index + 1}</b>
        <span className="flex-1 md:hidden" />
        <span className="flex gap-1 md:hidden">
          <button type="button" onClick={() => duplicate(row.id)} className="rounded p-1.5 text-muted hover:bg-black/5" aria-label={`Duplicate row ${index + 1}`}><Copy className="size-4" /></button>
          <button type="button" onClick={() => remove(row.id)} className="rounded p-1.5 text-muted hover:bg-[#fdf1f0] hover:text-[#b3261e]" aria-label={`Delete row ${index + 1}`}><Trash2 className="size-4" /></button>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 md:contents">
        {cols.map((c) => (
          <div key={c.id} className={`min-w-0 ${c.role === "description" ? "col-span-2 md:col-span-1" : ""} ${c.type === "serial" ? "hidden md:block" : ""}`}>
            <span className="mb-1 block text-[11.5px] font-semibold text-muted md:hidden">{c.label}{c.hidden ? " (not printed)" : ""}</span>
            <Cell col={c} row={row} index={index} calc={calc} items={items} rates={rates} setCell={setCell} fillFromItem={fillFromItem} />
          </div>
        ))}
      </div>
      <div className="hidden gap-0.5 pt-1 md:flex">
        <button type="button" onClick={() => duplicate(row.id)} className="rounded p-1.5 text-muted hover:bg-black/5" aria-label={`Duplicate row ${index + 1}`} title="Duplicate"><Copy className="size-4" /></button>
        <button type="button" onClick={() => remove(row.id)} className="rounded p-1.5 text-muted hover:bg-[#fdf1f0] hover:text-[#b3261e]" aria-label={`Delete row ${index + 1}`} title="Delete"><Trash2 className="size-4" /></button>
      </div>
    </div>
  );
});

function Cell({ col, row, index, calc, items, rates, setCell, fillFromItem }: {
  col: Column; row: DraftRow; index: number; calc: Record<string, number>; items: Item[]; rates: number[];
  setCell: RowProps["setCell"]; fillFromItem: RowProps["fillFromItem"];
}) {
  const v = row.cells[col.id] ?? "";
  const label = `${col.label}, row ${index + 1}`;
  const cls = "w-full rounded-md border border-[#dcdce2] bg-white px-2 py-1.5 text-[13.5px] outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";
  if (col.type === "serial") return <div className="pt-1.5 text-center text-muted tabular-nums">{index + 1}</div>;
  if (col.type === "calculated") return <div className="truncate rounded-md bg-[#f6f6f8] px-2 py-1.5 text-right font-semibold tabular-nums" aria-label={label}>{formatINR(calc[col.id] ?? 0, false)}</div>;
  if (col.role === "description") return <ItemAutocomplete value={v} items={items} label={label} className={cls} onChange={(x) => setCell(row.id, col.id, x)} onPick={(it) => fillFromItem(row.id, it)} />;
  if (col.role === "gstRate") {
    const known = rates.map(String).includes(v);
    return (
      <select aria-label={label} className={`${cls} text-center`} value={v} onChange={(e) => setCell(row.id, col.id, e.target.value)}>
        {!known ? <option value={v}>{v || "—"}%</option> : null}
        {rates.map((r) => <option key={r} value={String(r)}>{r}%</option>)}
      </select>
    );
  }
  if (col.type === "dropdown") return (
    <select aria-label={label} className={cls} value={v} onChange={(e) => setCell(row.id, col.id, e.target.value)}>
      <option value="" />
      {(col.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  if (col.type === "date") return <DateInput ariaLabel={label} value={v} allowEmpty onChange={(x) => setCell(row.id, col.id, x)} />;
  const numeric = isNumeric(col);
  const bad = numeric && v.trim() !== "" && !/^-?[\d,]*\.?\d+%?$/.test(v.replace(/[₹\s]/g, ""));
  return <input aria-label={label} className={`${cls} ${numeric ? "text-right tabular-nums" : ""} ${bad ? "border-[#b3261e]!" : ""}`} inputMode={numeric ? "decimal" : undefined}
    value={v} onChange={(e) => setCell(row.id, col.id, e.target.value)} />;
}

/** Description box that suggests catalogue items as you type; choosing one fills unit, rate, HSN and GST. */
function ItemAutocomplete({ value, items, label, className, onChange, onPick }: {
  value: string; items: Item[]; label: string; className: string; onChange: (v: string) => void; onPick: (it: Item) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const matches = useMemo(() => {
    const t = value.trim().toLowerCase();
    if (!t) return items.slice(0, 8);
    return items.filter((i) => i.name.toLowerCase().includes(t) && i.name.toLowerCase() !== t).slice(0, 8);
  }, [items, value]);
  const place = () => { const r = ref.current?.getBoundingClientRect(); if (r) setPos({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 280) }); };

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [open]);

  // Grow the box with its text (multi-line descriptions).
  useEffect(() => { const el = ref.current; if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; } }, [value]);

  const show = open && matches.length > 0 && pos;
  return (
    <>
      <textarea ref={ref} rows={1} role="combobox" aria-controls={listId} aria-label={label} aria-autocomplete="list" aria-expanded={!!show} className={`${className} resize-none leading-snug`} value={value}
        placeholder={items.length ? "Type or pick an item…" : "Description"}
        onFocus={() => { place(); setOpen(true); setHi(0); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { onChange(e.target.value); place(); setOpen(true); setHi(0); }}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, matches.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onPick(matches[hi]); setOpen(false); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {show ? createPortal(
        <ul id={listId} role="listbox" className="fixed z-[90] max-h-64 overflow-y-auto rounded-xl border border-line bg-white py-1 shadow-xl" style={{ top: pos.top, left: pos.left, width: pos.width }}>
          <li className="px-3 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">From your items</li>
          {matches.map((it, i) => (
            <li key={it.id} role="option" aria-selected={i === hi}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); onPick(it); setOpen(false); }} onMouseEnter={() => setHi(i)}
                className={`flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-[13px] ${i === hi ? "bg-accent-soft" : ""}`}>
                <span className="flex-1">{it.name}</span>
                <span className="shrink-0 text-[12px] text-muted tabular-nums">{formatINR(it.rate)}/{it.unit || "—"}</span>
              </button>
            </li>
          ))}
        </ul>, document.body) : null}
    </>
  );
}
