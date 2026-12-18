"use client";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MM, type Margins, type PageSize } from "@/lib/pdf/model";
import { loadPdfJs } from "./pdfjs";

type Edge = keyof Margins;

/**
 * Shows page 1 of the letterhead with the writable area outlined.
 * Drag any edge of the box (or type numbers) to set the margins in millimetres.
 */
export function MarginEditor({ bytes, page, margins, onChange }: {
  bytes: Uint8Array; page: PageSize; margins: Margins; onChange: (m: Margins) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true);
  const [drag, setDrag] = useState<Edge | null>(null);
  const pageMm = { w: page.width / MM, h: page.height / MM };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const pdfjs = await loadPdfJs();
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      const p = await doc.getPage(1);
      const c = canvas.current;
      if (!c || cancelled) return;
      const width = wrap.current?.clientWidth || 420;
      const v1 = p.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = p.getViewport({ scale: (width / v1.width) * dpr });
      c.width = viewport.width; c.height = viewport.height;
      await p.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport }).promise;
      if (!cancelled) setLoading(false);
    })().catch(() => setLoading(false));
    return () => { cancelled = true; };
  }, [bytes]);

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const r = wrap.current!.getBoundingClientRect();
      const xMm = ((e.clientX - r.left) / r.width) * pageMm.w;
      const yMm = ((e.clientY - r.top) / r.height) * pageMm.h;
      const v = Math.round(Math.max(0, drag === "top" ? yMm : drag === "bottom" ? pageMm.h - yMm : drag === "left" ? xMm : pageMm.w - xMm));
      onChange({ ...margins, [drag]: v });
    };
    const up = () => setDrag(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [drag, margins, onChange, pageMm.h, pageMm.w]);

  const pct = (mm: number, of: number) => `${(mm / of) * 100}%`;
  const handle = (edge: Edge) => {
    const vertical = edge === "left" || edge === "right";
    return (
      <div
        role="slider" aria-label={`${edge} margin`} aria-valuenow={margins[edge]} tabIndex={0}
        onPointerDown={(e) => { e.preventDefault(); setDrag(edge); }}
        onKeyDown={(e) => {
          const d = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
          if (!d) return;
          e.preventDefault();
          const sign = edge === "top" || edge === "left" ? d : -d;
          onChange({ ...margins, [edge]: Math.max(0, margins[edge] + sign) });
        }}
        className={`absolute z-10 touch-none ${vertical ? "top-0 bottom-0 w-4 -translate-x-1/2 cursor-ew-resize" : "left-0 right-0 h-4 -translate-y-1/2 cursor-ns-resize"} group`}
        style={edge === "top" ? { top: 0 } : edge === "bottom" ? { top: "100%" } : edge === "left" ? { left: 0 } : { left: "100%" }}
      >
        <div className={`absolute bg-accent opacity-80 group-hover:opacity-100 ${vertical ? "top-1/2 left-1/2 h-10 w-1.5 -translate-1/2 rounded-full" : "top-1/2 left-1/2 h-1.5 w-10 -translate-1/2 rounded-full"}`} />
      </div>
    );
  };

  return (
    <div ref={wrap} className="relative w-full select-none overflow-hidden rounded-md border border-line bg-white shadow-sm" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      {loading ? <div className="absolute inset-0 grid place-items-center text-muted"><Loader2 className="size-5 animate-spin" /></div> : null}
      {/* shade outside the writable area */}
      <div className="pointer-events-none absolute inset-0" style={{ boxShadow: "inset 0 0 0 9999px rgba(20,20,30,.0)" }} />
      <div className="absolute border-2 border-dashed border-accent bg-accent/5"
        style={{ top: pct(margins.top, pageMm.h), bottom: pct(margins.bottom, pageMm.h), left: pct(margins.left, pageMm.w), right: pct(margins.right, pageMm.w) }}>
        <div className="pointer-events-none absolute top-1 left-1 rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">Content area</div>
        {handle("top")}{handle("bottom")}{handle("left")}{handle("right")}
      </div>
    </div>
  );
}
