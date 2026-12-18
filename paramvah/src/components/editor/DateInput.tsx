"use client";
import { CalendarDays } from "lucide-react";
import { useRef, useState } from "react";
import { dmy, isIsoDate } from "@/lib/dates";

/** Date field that always shows and accepts DD-MM-YYYY, with the phone/desktop calendar as a helper. Value is YYYY-MM-DD. */
export function DateInput({ id, value, onChange, allowEmpty, ariaLabel }: { id?: string; value: string; onChange: (iso: string) => void; allowEmpty?: boolean; ariaLabel?: string }) {
  const [text, setText] = useState<string | null>(null); // only while typing
  const picker = useRef<HTMLInputElement>(null);
  const shown = text ?? dmy(value);
  const commit = (t: string) => {
    const m = t.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!t.trim() && allowEmpty) { onChange(""); setText(null); return; }
    if (m) {
      const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
      if (isIsoDate(iso)) { onChange(iso); setText(null); return; }
    }
    setText(t); // keep the bad text visible; the field turns red
  };
  const bad = text !== null && text.trim() !== "" && !/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.test(text.trim());
  return (
    <div className="relative">
      <input id={id} aria-label={ariaLabel} className={`input pr-10 tabular-nums ${bad ? "border-[#b3261e]!" : ""}`} placeholder="DD-MM-YYYY" inputMode="numeric"
        value={shown} onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit((e.target as HTMLInputElement).value); } }} />
      <button type="button" className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md p-1.5 text-muted hover:bg-black/5" aria-label="Open calendar"
        onClick={() => { const p = picker.current; if (!p) return; try { p.showPicker(); } catch { p.focus(); p.click(); } }}>
        <CalendarDays className="size-4" />
      </button>
      <input ref={picker} type="date" tabIndex={-1} aria-hidden className="pointer-events-none absolute right-0 bottom-0 h-0 w-0 opacity-0"
        value={isIsoDate(value) ? value : ""} onChange={(e) => { if (e.target.value) { onChange(e.target.value); setText(null); } }} />
    </div>
  );
}
