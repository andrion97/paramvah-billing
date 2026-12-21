/**
 * Letterhead builder: makes an A4 letterhead PDF from the business details and logo,
 * so new workspaces get a professional look without designing anything.
 * Part 2 adds more designs; "classic" is the first.
 */
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { stateName } from "../gst";
import type { Business } from "../settings";
import { A4, MM, type Margins } from "./model";

export type BuilderInput = {
  business: Business;
  accent: string; // #RRGGBB
  dark: string;
  logoPng?: Uint8Array | null;
  fonts: { regular: Uint8Array; bold: Uint8Array };
};

const hex = (h: string) => {
  const n = parseInt(h.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const GREY = rgb(0.38, 0.38, 0.43);

/** Shrinks text until it fits the width. */
function fit(font: PDFFont, text: string, size: number, maxW: number, min = 7) {
  let s = size;
  while (s > min && font.widthOfTextAtSize(text, s) > maxW) s -= 0.5;
  return s;
}
function right(page: PDFPage, font: PDFFont, text: string, size: number, xRight: number, y: number, color = GREY) {
  page.drawText(text, { x: xRight - font.widthOfTextAtSize(text, size), y, size, font, color });
}

export async function buildLetterhead(input: BuilderInput): Promise<{ pdf: Uint8Array; margins: Margins }> {
  const b = input.business;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(input.fonts.regular, { subset: true });
  const bold = await doc.embedFont(input.fonts.bold, { subset: true });
  const page = doc.addPage([A4.width, A4.height]);
  const W = A4.width, H = A4.height, side = 15 * MM;
  const accent = hex(input.accent), dark = hex(input.dark);

  // top accent band
  page.drawRectangle({ x: 0, y: H - 7, width: W, height: 7, color: accent });

  // logo (keeps its shape; at most 62 pt tall, 150 pt wide)
  let x = side;
  const top = H - 26;
  let logoH = 0;
  if (input.logoPng?.length) {
    const img = await doc.embedPng(input.logoPng);
    const scale = Math.min(62 / img.height, 150 / img.width);
    const w = img.width * scale, h = img.height * scale;
    page.drawImage(img, { x, y: top - h, width: w, height: h });
    x += w + 12;
    logoH = h;
  }

  // name and address (left)
  const rightColW = 175;
  const leftW = W - side - rightColW - 14 - x;
  const name = (b.tradeName || b.legalName || "Your Business").trim();
  const nameSize = fit(bold, name, 19, leftW, 11);
  let y = top - nameSize + 2;
  page.drawText(name, { x, y, size: nameSize, font: bold, color: dark });
  if (b.legalName && b.tradeName && b.legalName !== b.tradeName) {
    y -= 12; page.drawText(b.legalName, { x, y, size: fit(regular, b.legalName, 8.5, leftW), font: regular, color: GREY });
  }
  const addr = [b.addressLine1, b.addressLine2, [b.city, b.pin].filter(Boolean).join(" – "), b.stateCode ? stateName(b.stateCode) : ""]
    .map((s) => s.trim()).filter(Boolean);
  const addrLines = [addr.slice(0, 2).join(", "), addr.slice(2).join(", ")].filter(Boolean);
  for (const line of addrLines) { y -= 12; page.drawText(line, { x, y, size: fit(regular, line, 8.5, leftW), font: regular, color: GREY }); }

  // contact block (right)
  const xr = W - side;
  let yr = top - 9;
  for (const t of [b.phone, b.email, b.website].filter(Boolean)) { right(page, regular, t, fit(regular, t, 8.5, rightColW), xr, yr); yr -= 12; }
  if (b.gstin) {
    const label = `GSTIN: ${b.gstin}`;
    const w = bold.widthOfTextAtSize(label, 8.5) + 12;
    page.drawRectangle({ x: xr - w, y: yr - 4, width: w, height: 14, color: accent });
    page.drawText(label, { x: xr - w + 6, y: yr, size: 8.5, font: bold, color: rgb(1, 1, 1) });
    yr -= 14;
  }

  // divider under the header
  const headerBottom = Math.min(y, yr, top - logoH) - 12;
  page.drawLine({ start: { x: side, y: headerBottom }, end: { x: W - side, y: headerBottom }, thickness: 0.8, color: dark });

  // footer
  const footY = 14 * MM;
  page.drawLine({ start: { x: side, y: footY }, end: { x: W - side, y: footY }, thickness: 0.6, color: accent });
  const foot = [b.legalName || name, [b.addressLine1, b.city].filter(Boolean).join(", "), b.phone].filter(Boolean).join("  ·  ");
  if (foot) {
    const fs = fit(regular, foot, 7.5, W - 2 * side);
    page.drawText(foot, { x: (W - regular.widthOfTextAtSize(foot, fs)) / 2, y: footY - 11, size: fs, font: regular, color: GREY });
  }

  doc.setTitle(`${name} – letterhead`);
  doc.setCreator("Letterhead builder");
  const topMm = Math.ceil((H - headerBottom) / MM) + 6;
  return { pdf: await doc.save(), margins: { top: topMm, bottom: 20, left: 15, right: 15 } };
}
