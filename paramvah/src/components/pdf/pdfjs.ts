"use client";
/** Lazy-loads PDF.js in the browser only. The worker file is copied to /public on install. */
type PdfJs = typeof import("pdfjs-dist");
let lib: Promise<PdfJs> | null = null;
export function loadPdfJs(): Promise<PdfJs> {
  if (!lib) {
    lib = import("pdfjs-dist").then((m) => {
      m.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return m;
    });
  }
  return lib;
}
