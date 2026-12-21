"use client";
import type { DocRecord, Store } from "@/lib/store/types";

/** Returns a document's stored PDF; if it was never stored (e.g. upload failed), rebuilds it from the snapshot and stores it. */
export async function getOrMakePdf(store: Store, doc: DocRecord): Promise<{ bytes: Uint8Array; doc: DocRecord }> {
  if (doc.pdfPath) return { bytes: await store.documentPdf(doc), doc };
  const full = doc.snapshot ? doc : await store.getDocument(doc.id);
  if (!full.snapshot) throw new Error("This document has no saved data to rebuild its PDF from.");
  const lh = full.snapshot.letterhead;
  const lhBytes = lh
    ? await store.letterheadBytes({ id: lh.id, version: lh.version, label: "", sourceType: "pdf", filePath: lh.filePath, page: lh.page, margins: lh.margins, isActive: false, createdAt: "" })
    : null;
  const { pdfFromSnapshot } = await import("@/lib/pdf/fromSnapshot");
  const bytes = await pdfFromSnapshot(full.snapshot, full.docNo, lhBytes);
  const saved = await store.attachPdf(full, bytes);
  return { bytes, doc: saved };
}

/** Triggers a browser download (works after async work, unlike window.open). */
export function downloadBytes(bytes: Uint8Array, fileName: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const pdfName = (doc: Pick<DocRecord, "docNo">) => `${doc.docNo.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;

/**
 * Opens the browser's print dialog for a PDF. Desktop browsers print from a hidden frame;
 * iPhone/iPad and Android can't print a framed PDF, so the PDF opens in a new tab where the
 * share/print menu is one tap away. Pass a window opened synchronously on click (see openPrintTab)
 * so mobile pop-up blockers don't stop it.
 */
export function printBytes(bytes: Uint8Array, preOpened?: Window | null) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  if (preOpened) { preOpened.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 120000); return; }
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
  frame.src = url;
  frame.onload = () => {
    setTimeout(() => {
      try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
      catch { window.open(url, "_blank"); }
    }, 250);
  };
  document.body.appendChild(frame);
  setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 120000);
}

/** True where printing from a hidden frame doesn't work (phones and tablets). */
export const needsPrintTab = () =>
  typeof navigator !== "undefined" && (/iPad|iPhone|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** Call synchronously inside the click handler, before any await. */
export const openPrintTab = () => (needsPrintTab() ? window.open("", "_blank") : null);
