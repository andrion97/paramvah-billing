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
