import { pdf } from "@react-pdf/renderer";
import { createElement } from "react";
import { DocumentPdf, registerFonts } from "./DocumentPdf";
import { composeOnLetterhead } from "./compose";
import type { Margins, PageSize, RenderModel } from "./model";

/** Browser: renders a model onto a letterhead and returns the final PDF bytes. */
export async function renderPdf(opts: {
  model: RenderModel; page: PageSize; margins: Margins; letterhead: Uint8Array | null;
}): Promise<Uint8Array> {
  registerFonts(typeof window !== "undefined" ? window.location.origin : "");
  const el = createElement(DocumentPdf, { model: opts.model, page: opts.page, margins: opts.margins });
  // @react-pdf's types expect a <Document> element; DocumentPdf returns one.
  const blob = await pdf(el as never).toBlob();
  const content = new Uint8Array(await blob.arrayBuffer());
  return composeOnLetterhead(content, opts.letterhead);
}
