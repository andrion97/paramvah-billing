import { PDFDocument } from "pdf-lib";
import { A4, MM, type Margins, type PageSize } from "./model";
import { APP_NAME } from "../brand";

/**
 * Puts the letterhead under every content page. If the letterhead PDF has two pages,
 * page 1 is used for the first page and page 2 for the rest (e.g. a lighter continuation sheet).
 */
export async function composeOnLetterhead(contentPdf: Uint8Array, letterheadPdf: Uint8Array | null): Promise<Uint8Array> {
  if (!letterheadPdf) return contentPdf;
  const out = await PDFDocument.create();
  const lh = await PDFDocument.load(letterheadPdf);
  const content = await PDFDocument.load(contentPdf);
  const bgIdx = lh.getPageCount() > 1 ? [0, 1] : [0];
  const bgs = await out.embedPdf(lh, bgIdx);
  const pages = await out.embedPdf(content, content.getPageIndices());
  pages.forEach((p, i) => {
    const bg = bgs[Math.min(i, bgs.length - 1)];
    const page = out.addPage([bg.width, bg.height]);
    page.drawPage(bg, { x: 0, y: 0, width: bg.width, height: bg.height });
    page.drawPage(p, { x: 0, y: 0, width: bg.width, height: bg.height });
  });
  out.setTitle(content.getTitle() ?? "Document");
  out.setCreator(APP_NAME);
  out.setProducer(APP_NAME);
  return out.save();
}

/** Reads page size of the first page. */
export async function pdfPageSize(bytes: Uint8Array): Promise<{ size: PageSize; pages: number }> {
  const doc = await PDFDocument.load(bytes);
  const p = doc.getPage(0);
  return { size: { width: p.getWidth(), height: p.getHeight() }, pages: doc.getPageCount() };
}

/** Builds an A4 letterhead PDF from a header and/or footer image (PNG or JPG). */
export async function letterheadFromImages(header: Uint8Array | null, footer: Uint8Array | null, headerIsPng: boolean, footerIsPng: boolean)
  : Promise<{ pdf: Uint8Array; margins: Margins }> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([A4.width, A4.height]);
  let top = 15, bottom = 15;
  if (header) {
    const img = headerIsPng ? await doc.embedPng(header) : await doc.embedJpg(header);
    const h = (img.height / img.width) * A4.width;
    page.drawImage(img, { x: 0, y: A4.height - h, width: A4.width, height: h });
    top = h / MM + 6;
  }
  if (footer) {
    const img = footerIsPng ? await doc.embedPng(footer) : await doc.embedJpg(footer);
    const h = (img.height / img.width) * A4.width;
    page.drawImage(img, { x: 0, y: 0, width: A4.width, height: h });
    bottom = h / MM + 6;
  }
  return { pdf: await doc.save(), margins: { top: Math.round(top), bottom: Math.round(bottom), left: 15, right: 15 } };
}
