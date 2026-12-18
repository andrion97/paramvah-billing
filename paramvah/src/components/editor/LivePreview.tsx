"use client";
import { Loader2, Maximize2, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Margins, PageSize, RenderModel } from "@/lib/pdf/model";
import { loadPdfJs } from "../pdf/pdfjs";

/**
 * Live PDF preview: renders the same PDF that will be saved, then swaps the page images in one go
 * (no flicker). Long documents switch to a manual refresh so typing stays fast.
 */
export function LivePreview({ model, page, margins, letterhead, auto, onExpand }: {
  model: RenderModel | null; page: PageSize; margins: Margins; letterhead: Uint8Array | null; auto: boolean; onExpand?: (pdf: Uint8Array) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const last = useRef<Uint8Array | null>(null);
  const [status, setStatus] = useState<{ busy: boolean; pages: number; error?: string; stale: boolean }>({ busy: true, pages: 0, stale: false });
  const [tick, setTick] = useState(0); // manual refresh
  const job = useRef(0);
  const renderedTick = useRef(-1);

  useEffect(() => {
    if (!model) return;
    // Manual mode: only render on first load or when Refresh is pressed; otherwise just mark as out of date.
    if (!auto && last.current && tick === renderedTick.current) {
      const t = setTimeout(() => setStatus((s) => ({ ...s, stale: true })), 0);
      return () => clearTimeout(t);
    }
    renderedTick.current = tick;
    const my = ++job.current;
    const timer = setTimeout(async () => {
      setStatus((s) => ({ ...s, busy: true }));
      try {
        const { renderPdf } = await import("@/lib/pdf/render");
        const bytes = await renderPdf({ model, page, margins, letterhead });
        if (my !== job.current) return;
        last.current = bytes;
        const pdfjs = await loadPdfJs();
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
        const width = host.current?.clientWidth || 500;
        const frag = document.createDocumentFragment();
        const n = Math.min(doc.numPages, 12);
        for (let i = 1; i <= n; i++) {
          const p = await doc.getPage(i);
          const v1 = p.getViewport({ scale: 1 });
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const vp = p.getViewport({ scale: (width / v1.width) * dpr });
          const c = document.createElement("canvas");
          c.width = vp.width; c.height = vp.height; c.style.width = "100%";
          c.className = "mb-3 rounded-md border border-line bg-white shadow-sm";
          c.setAttribute("aria-label", `Preview page ${i}`);
          await p.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
          if (my !== job.current) return;
          frag.appendChild(c);
        }
        if (doc.numPages > n) {
          const more = document.createElement("p");
          more.className = "py-2 text-center text-xs text-muted";
          more.textContent = `+ ${doc.numPages - n} more page(s) — open full screen to see all`;
          frag.appendChild(more);
        }
        host.current?.replaceChildren(frag);
        setStatus({ busy: false, pages: doc.numPages, stale: false });
      } catch (e) {
        if (my === job.current) setStatus({ busy: false, pages: 0, stale: false, error: e instanceof Error ? e.message : String(e) });
      }
    }, auto ? 700 : 0);
    return () => clearTimeout(timer);
  }, [model, page, margins, letterhead, auto, tick]);

  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-[12.5px] text-muted">
        {status.busy ? <span className="inline-flex items-center gap-1.5"><Loader2 className="size-3.5 animate-spin" />Updating…</span>
          : status.error ? <span className="text-[#b3261e]">Preview failed: {status.error}</span>
          : <span>{status.pages} page{status.pages === 1 ? "" : "s"}{status.stale ? " · out of date" : ""}</span>}
        <span className="flex-1" />
        {!auto ? <button type="button" onClick={() => setTick((t) => t + 1)} className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 font-semibold text-ink"><RefreshCw className="size-3.5" />Refresh</button> : null}
        {onExpand ? <button type="button" disabled={status.pages === 0} onClick={() => last.current && onExpand(last.current)} className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 font-semibold text-ink disabled:opacity-50"><Maximize2 className="size-3.5" />Full screen</button> : null}
      </div>
      <div ref={host} className="min-h-40 rounded-lg bg-[#e9e9ee] p-2.5" />
    </div>
  );
}
