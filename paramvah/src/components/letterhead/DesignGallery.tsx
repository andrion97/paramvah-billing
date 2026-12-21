"use client";
import { Check, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadFonts } from "@/lib/image";
import { buildLetterhead, DESIGNS, type DesignId } from "@/lib/pdf/builder";
import type { Business } from "@/lib/settings";
import { loadPdfJs } from "../pdf/pdfjs";

export const PRESET_COLOURS = ["#1F4E9C", "#B3080B", "#0B6E4F", "#6A2C91", "#C2410C", "#0E7490", "#2B2B2E"];

/** Renders the top part of page 1 of a PDF into a canvas thumbnail. */
function Thumb({ bytes, label }: { bytes: Uint8Array | null; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!bytes) return;
    let cancelled = false;
    (async () => {
      const pdfjs = await loadPdfJs();
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      const page = await doc.getPage(1);
      const cv = ref.current;
      if (!cv || cancelled) return;
      const v1 = page.getViewport({ scale: 1 });
      const scale = (360 / v1.width) * Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale });
      cv.width = vp.width; cv.height = vp.height * 0.42; // the header area is what differs
      await page.render({ canvas: cv, canvasContext: cv.getContext("2d")!, viewport: vp }).promise;
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [bytes]);
  return bytes ? <canvas ref={ref} aria-label={label} className="block w-full bg-white" /> : <div className="grid aspect-[595/353] place-items-center bg-white"><Loader2 className="size-4 animate-spin text-muted" /></div>;
}

/** Thumbnails of every letterhead design, drawn with the business's own details, logo and colour. */
export function DesignGallery({ business, logoPng, accent, dark, value, onChange }: {
  business: Business; logoPng: Uint8Array | null; accent: string; dark: string; value: DesignId; onChange: (d: DesignId) => void;
}) {
  const [pdfs, setPdfs] = useState<Partial<Record<DesignId, Uint8Array>>>({});
  const key = JSON.stringify([business, accent, dark, logoPng?.length ?? 0]);
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      const fonts = await loadFonts();
      for (const d of DESIGNS) {
        const r = await buildLetterhead({ business, accent, dark, logoPng, design: d.id, fonts });
        if (cancelled) return;
        setPdfs((p) => ({ ...p, [d.id]: r.pdf }));
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div role="radiogroup" aria-label="Letterhead design" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {DESIGNS.map((d) => {
        const on = value === d.id;
        return (
          <button key={d.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(d.id)}
            className={`overflow-hidden rounded-xl border-2 text-left transition ${on ? "border-accent shadow-md" : "border-line hover:border-[#b9b9c3]"}`}>
            <div className="border-b border-line"><Thumb bytes={pdfs[d.id] ?? null} label={`${d.name} design preview`} /></div>
            <div className="flex items-start gap-2 px-3 py-2">
              <div className="min-w-0 flex-1"><b className="block text-[13.5px]">{d.name}</b><span className="text-[12px] text-muted">{d.desc}</span></div>
              {on ? <span className="grid size-5 place-items-center rounded-full bg-accent text-white"><Check className="size-3.5" /></span> : null}
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** Colour swatches: colours from the logo first, then presets, then any colour. */
export function ColourPicker({ value, logoColours, onChange }: { value: string; logoColours: string[]; onChange: (c: string) => void }) {
  const list = [...new Set([...logoColours, ...PRESET_COLOURS])].slice(0, 9);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {list.map((c) => (
        <button key={c} type="button" aria-label={`Use colour ${c}${logoColours.includes(c) ? " (from your logo)" : ""}`} aria-pressed={value.toUpperCase() === c.toUpperCase()} onClick={() => onChange(c)}
          className={`relative size-8 rounded-lg border-2 border-white ${value.toUpperCase() === c.toUpperCase() ? "ring-2 ring-ink" : "ring-1 ring-line"}`} style={{ background: c }}>
          {logoColours.includes(c) ? <span className="absolute -top-1 -right-1 size-2.5 rounded-full border border-white bg-ink" aria-hidden /> : null}
        </button>
      ))}
      <input type="color" aria-label="Pick any colour" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-8 w-10 cursor-pointer border-0 bg-transparent p-0" />
    </div>
  );
}
