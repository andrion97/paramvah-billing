import { buildRenderModel, type DocSnapshot } from "../document";
import { A4, DEFAULT_MARGINS, type RenderModel } from "./model";
import { renderPdf } from "./render";

/** Rebuilds a saved document's PDF exactly from its own snapshot (not from current settings). */
export async function pdfFromSnapshot(snap: DocSnapshot, docNo: string, letterhead: Uint8Array | null, watermark?: string): Promise<Uint8Array> {
  const model: RenderModel = buildRenderModel({ draft: snap.draft, layout: snap.layout, settings: snap.settings, computed: snap.computed, docNo, watermark });
  return renderPdf({ model, page: snap.letterhead?.page ?? A4, margins: snap.letterhead?.margins ?? DEFAULT_MARGINS, letterhead });
}
