/** Renders a saved document's PDF on the server (Node), exactly from its snapshot. */
import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
import { buildRenderModel, type DocSnapshot } from "../document";
import { composeOnLetterhead } from "./compose";
import { DocumentPdf, registerFonts } from "./DocumentPdf";
import { A4, DEFAULT_MARGINS } from "./model";

export async function renderSnapshotPdf(snap: DocSnapshot, docNo: string, letterhead: Uint8Array | null, origin: string): Promise<Uint8Array> {
  registerFonts(origin); // fonts are fetched from this site's /fonts
  const model = buildRenderModel({ draft: snap.draft, layout: snap.layout, settings: snap.settings, computed: snap.computed, docNo });
  const el = createElement(DocumentPdf, { model, page: snap.letterhead?.page ?? A4, margins: snap.letterhead?.margins ?? DEFAULT_MARGINS });
  const content = await renderToBuffer(el as never);
  return composeOnLetterhead(new Uint8Array(content), letterhead);
}
