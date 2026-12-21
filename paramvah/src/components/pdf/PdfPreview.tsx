"use client";
import { Download, ExternalLink, Loader2, Printer } from "lucide-react";
import { openPrintTab, printBytes } from "../docs/pdfActions";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadPdfJs } from "./pdfjs";

/** Renders every page of a PDF as images (works on phones, unlike an embedded PDF viewer). Give it a new `key` for a new PDF. */
export function PdfPreview({ bytes, fileName = "document.pdf", maxPages = 20 }: { bytes: Uint8Array; fileName?: string; maxPages?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ pages: number; rendering: boolean; error?: string }>({ pages: 0, rendering: true });
  const url = useMemo(() => URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" })), [bytes]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
        const el = host.current;
        if (!el || cancelled) return;
        el.innerHTML = "";
        const width = el.clientWidth || 600;
        const n = Math.min(doc.numPages, maxPages);
        for (let i = 1; i <= n; i++) {
          const page = await doc.getPage(i);
          const v1 = page.getViewport({ scale: 1 });
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const viewport = page.getViewport({ scale: (width / v1.width) * dpr });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width; canvas.height = viewport.height;
          canvas.style.width = "100%";
          canvas.className = "mb-3 rounded-md border border-line bg-white shadow-sm";
          canvas.setAttribute("aria-label", `Page ${i}`);
          el.appendChild(canvas);
          await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
          if (cancelled) return;
        }
        setState({ pages: doc.numPages, rendering: false });
      } catch (e) {
        if (!cancelled) setState({ pages: 0, rendering: false, error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { cancelled = true; };
  }, [bytes, maxPages]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
        {state.rendering ? <span className="inline-flex items-center gap-1.5"><Loader2 className="size-4 animate-spin" /> Rendering preview…</span>
          : state.error ? <span className="text-[#b3261e]">Preview failed: {state.error}</span>
          : <span>{state.pages} page{state.pages === 1 ? "" : "s"}{state.pages > maxPages ? ` (showing first ${maxPages})` : ""}</span>}
        <span className="flex-1" />
        {url ? <a className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 font-semibold text-ink" href={url} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />Open</a> : null}
        {url ? <a className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 font-semibold text-ink" href={url} download={fileName}><Download className="size-4" />Download</a> : null}
        <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 font-semibold text-ink" onClick={() => printBytes(bytes, openPrintTab())}><Printer className="size-4" />Print</button>
      </div>
      <div ref={host} className="max-h-[78vh] overflow-auto rounded-lg bg-[#e9e9ee] p-3" />
    </div>
  );
}
