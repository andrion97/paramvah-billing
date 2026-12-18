"use client";
import { ChevronDown, Plus, Search, UserRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { stateName } from "@/lib/gst";
import type { Customer } from "@/lib/records";

/** Searchable customer chooser with keyboard support and an “add new” shortcut. */
export function CustomerPicker({ customers, selectedName, onPick, onNew }: {
  customers: Customer[]; selectedName: string; onPick: (c: Customer) => void; onNew: (prefill: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    return customers.filter((c) => !t || c.name.toLowerCase().includes(t) || c.gstin.toLowerCase().includes(t) || c.phone.includes(t)).slice(0, 8);
  }, [customers, q]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const pick = (c: Customer) => { onPick(c); setOpen(false); setQ(""); };

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => { setOpen((o) => !o); setTimeout(() => input.current?.focus(), 0); }}
        className="input flex items-center gap-2 text-left" aria-haspopup="listbox" aria-expanded={open}>
        <UserRound className="size-4 shrink-0 text-muted" />
        <span className={`flex-1 truncate ${selectedName ? "font-semibold" : "text-muted"}`}>{selectedName || "Choose a customer…"}</span>
        <ChevronDown className="size-4 text-muted" />
      </button>
      {open ? (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-line bg-white shadow-xl">
          <div className="relative border-b border-line">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input ref={input} value={q} placeholder="Search by name, GSTIN or phone" aria-label="Search customers"
              className="w-full px-9 py-2.5 outline-none"
              onChange={(e) => { setQ(e.target.value); setHi(0); }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, matches.length)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
                else if (e.key === "Enter") { e.preventDefault(); if (hi < matches.length) pick(matches[hi]); else { setOpen(false); onNew(q); } }
                else if (e.key === "Escape") setOpen(false);
              }} />
          </div>
          <ul role="listbox" className="max-h-72 overflow-y-auto py-1">
            {matches.map((c, i) => (
              <li key={c.id} role="option" aria-selected={i === hi}>
                <button type="button" onMouseEnter={() => setHi(i)} onClick={() => pick(c)} className={`flex w-full flex-col px-3.5 py-2 text-left ${i === hi ? "bg-accent-soft" : ""}`}>
                  <span className="font-semibold">{c.name}</span>
                  <span className="text-[12px] text-muted">{[c.gstin || "Unregistered", c.stateCode ? stateName(c.stateCode) : "", c.phone].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
            {!matches.length ? <li className="px-3.5 py-3 text-[13px] text-muted">{customers.length ? "No match." : "No saved customers yet."}</li> : null}
            <li role="option" aria-selected={hi === matches.length}>
              <button type="button" onMouseEnter={() => setHi(matches.length)} onClick={() => { setOpen(false); onNew(q); }}
                className={`flex w-full items-center gap-2 border-t border-line px-3.5 py-2.5 font-semibold text-accent ${hi === matches.length ? "bg-accent-soft" : ""}`}>
                <Plus className="size-4" />{q.trim() ? `Add “${q.trim()}” as a new customer` : "Add a new customer"}
              </button>
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
