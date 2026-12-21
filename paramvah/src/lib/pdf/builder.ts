/**
 * Letterhead builder: makes an A4 letterhead PDF from the business details and logo,
 * so a workspace gets a professional look without designing anything.
 * Five designs; each returns the margins the document content must stay inside.
 */
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { stateName } from "../gst";
import type { Business } from "../settings";
import { A4, MM, type Margins } from "./model";

import { isDesign, type DesignId } from "./designs";
export { DESIGNS, isDesign, type DesignId } from "./designs";

export type BuilderInput = {
  business: Business;
  accent: string; // #RRGGBB
  dark: string;
  design?: DesignId;
  logoPng?: Uint8Array | null;
  fonts: { regular: Uint8Array; bold: Uint8Array };
};

const hex = (h: string): RGB => {
  const n = parseInt(h.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
/** Mixes a colour with white (t = 0 → colour, 1 → white). */
const tint = (c: RGB, t: number): RGB => rgb(c.red + (1 - c.red) * t, c.green + (1 - c.green) * t, c.blue + (1 - c.blue) * t);
const GREY = rgb(0.38, 0.38, 0.43);
const WHITE = rgb(1, 1, 1);
const W = A4.width, H = A4.height;

/** Shrinks text until it fits the width. */
function fit(font: PDFFont, text: string, size: number, maxW: number, min = 7) {
  let s = size;
  while (s > min && font.widthOfTextAtSize(text, s) > maxW) s -= 0.5;
  return s;
}

type Ctx = {
  page: PDFPage; regular: PDFFont; bold: PDFFont; logo: PDFImage | null;
  accent: RGB; dark: RGB; b: Business; name: string;
  /** Address in at most two lines. */
  addr: string[]; contacts: string[];
};

function text(c: Ctx, t: string, o: { x: number; y: number; size: number; bold?: boolean; color?: RGB; maxW?: number; align?: "left" | "right" | "center" }) {
  const font = o.bold ? c.bold : c.regular;
  const size = o.maxW ? fit(font, t, o.size, o.maxW) : o.size;
  const w = font.widthOfTextAtSize(t, size);
  const x = o.align === "right" ? o.x - w : o.align === "center" ? o.x - w / 2 : o.x;
  c.page.drawText(t, { x, y: o.y, size, font, color: o.color ?? GREY });
  return size;
}

/** Draws the logo inside a box, keeping its shape. Returns its drawn size. */
function logoAt(c: Ctx, x: number, yTop: number, maxW: number, maxH: number, align: "left" | "center" = "left") {
  if (!c.logo) return { w: 0, h: 0 };
  const k = Math.min(maxH / c.logo.height, maxW / c.logo.width);
  const w = c.logo.width * k, h = c.logo.height * k;
  c.page.drawImage(c.logo, { x: align === "center" ? x - w / 2 : x, y: yTop - h, width: w, height: h });
  return { w, h };
}

function gstinChip(c: Ctx, xRight: number, y: number, fill: RGB, ink: RGB) {
  if (!c.b.gstin) return 0;
  const label = `GSTIN: ${c.b.gstin}`;
  const w = c.bold.widthOfTextAtSize(label, 8.5) + 12;
  c.page.drawRectangle({ x: xRight - w, y: y - 4, width: w, height: 14, color: fill });
  c.page.drawText(label, { x: xRight - w + 6, y, size: 8.5, font: c.bold, color: ink });
  return 14;
}

function footerLine(c: Ctx, color: RGB, x0 = 15 * MM, x1 = W - 15 * MM) {
  const footY = 14 * MM;
  c.page.drawLine({ start: { x: x0, y: footY }, end: { x: x1, y: footY }, thickness: 0.6, color });
  const foot = [c.b.legalName || c.name, [c.b.addressLine1, c.b.city].filter(Boolean).join(", "), c.b.phone].filter(Boolean).join("  ·  ");
  if (foot) text(c, foot, { x: (x0 + x1) / 2, y: footY - 11, size: 7.5, maxW: x1 - x0, align: "center" });
}

const mm = (pt: number) => Math.ceil(pt / MM);

/* ---------------- designs ---------------- */

function classic(c: Ctx): Margins {
  const side = 15 * MM;
  c.page.drawRectangle({ x: 0, y: H - 7, width: W, height: 7, color: c.accent });
  const top = H - 26;
  const lg = logoAt(c, side, top, 150, 62);
  const x = side + (lg.w ? lg.w + 12 : 0);
  const rightColW = 175;
  const leftW = W - side - rightColW - 14 - x;
  let y = top - 17;
  text(c, c.name, { x, y, size: 19, bold: true, color: c.dark, maxW: leftW });
  if (c.b.legalName && c.b.tradeName && c.b.legalName !== c.b.tradeName) { y -= 12; text(c, c.b.legalName, { x, y, size: 8.5, maxW: leftW }); }
  for (const line of c.addr) { y -= 12; text(c, line, { x, y, size: 8.5, maxW: leftW }); }
  const xr = W - side;
  let yr = top - 9;
  for (const t of c.contacts) { text(c, t, { x: xr, y: yr, size: 8.5, maxW: rightColW, align: "right" }); yr -= 12; }
  yr -= gstinChip(c, xr, yr, c.accent, WHITE);
  const bottom = Math.min(y, yr, top - lg.h) - 12;
  c.page.drawLine({ start: { x: side, y: bottom }, end: { x: W - side, y: bottom }, thickness: 0.8, color: c.dark });
  footerLine(c, c.accent);
  return { top: mm(H - bottom) + 6, bottom: 20, left: 15, right: 15 };
}

function banner(c: Ctx): Margins {
  const side = 15 * MM;
  const lines = [c.addr.join(", "), c.contacts.join("  ·  ")].filter(Boolean);
  const bandH = 64 + lines.length * 11;
  c.page.drawRectangle({ x: 0, y: H - bandH, width: W, height: bandH, color: c.accent });
  let x = side;
  if (c.logo) {
    // logo on a white tile, centred in it
    const box = bandH - 22, tileW = box * 1.35;
    c.page.drawRectangle({ x: side, y: H - 11 - box, width: tileW, height: box, color: WHITE });
    const k = Math.min((box - 10) / c.logo.height, (tileW - 10) / c.logo.width);
    const w = c.logo.width * k, h = c.logo.height * k;
    c.page.drawImage(c.logo, { x: side + (tileW - w) / 2, y: H - 11 - box + (box - h) / 2, width: w, height: h });
    x = side + tileW + 14;
  }
  const maxW = W - side - x;
  text(c, c.name, { x, y: H - 36, size: 21, bold: true, color: WHITE, maxW });
  let y = H - 36;
  for (const l of lines) { y -= 13; text(c, l, { x, y, size: 8.5, color: tint(c.accent, 0.82), maxW }); }
  let below = H - bandH - 16;
  if (c.b.gstin) {
    text(c, `GSTIN: ${c.b.gstin}`, { x: W - side, y: below, size: 8.5, bold: true, color: c.dark, align: "right" });
    if (c.b.pan) text(c, `PAN: ${c.b.pan}`, { x: side, y: below, size: 8.5, color: GREY });
    below -= 10;
  }
  // footer band
  c.page.drawRectangle({ x: 0, y: 0, width: W, height: 9 * MM, color: tint(c.accent, 0.88) });
  const foot = [c.b.legalName || c.name, c.b.phone, c.b.email].filter(Boolean).join("  ·  ");
  if (foot) text(c, foot, { x: W / 2, y: 3.6 * MM, size: 7.5, color: c.dark, maxW: W - 2 * side, align: "center" });
  return { top: mm(H - below) + 5, bottom: 16, left: 15, right: 15 };
}

function centered(c: Ctx): Margins {
  const side = 15 * MM;
  let y = H - 20;
  const lg = logoAt(c, W / 2, y, 170, 56, "center");
  if (lg.h) y -= lg.h + 8;
  y -= 18;
  text(c, c.name.toUpperCase(), { x: W / 2, y, size: 18, bold: true, color: c.dark, maxW: W - 2 * side, align: "center" });
  if (c.addr.length) { y -= 14; text(c, c.addr.join(", "), { x: W / 2, y, size: 8.5, maxW: W - 2 * side, align: "center" }); }
  const info = [...c.contacts, c.b.gstin ? `GSTIN: ${c.b.gstin}` : ""].filter(Boolean).join("   |   ");
  if (info) { y -= 12; text(c, info, { x: W / 2, y, size: 8.5, color: c.dark, maxW: W - 2 * side, align: "center" }); }
  y -= 10;
  c.page.drawLine({ start: { x: side, y }, end: { x: W - side, y }, thickness: 1.6, color: c.accent });
  c.page.drawLine({ start: { x: side, y: y - 3 }, end: { x: W - side, y: y - 3 }, thickness: 0.5, color: c.accent });
  footerLine(c, c.accent);
  return { top: mm(H - y) + 7, bottom: 20, left: 15, right: 15 };
}

function sidebar(c: Ctx): Margins {
  const strip = 9 * MM, left = strip + 12 * MM, side = 15 * MM;
  c.page.drawRectangle({ x: 0, y: 0, width: strip, height: H, color: c.accent });
  c.page.drawRectangle({ x: strip, y: 0, width: 1.6 * MM, height: H, color: tint(c.accent, 0.75) });
  const top = H - 22;
  const lg = logoAt(c, left, top, 120, 52);
  let y = top - (lg.h ? lg.h + 22 : 18);
  text(c, c.name, { x: left, y, size: 19, bold: true, color: c.dark, maxW: W - left - side });
  for (const l of c.addr) { y -= 12; text(c, l, { x: left, y, size: 8.5, maxW: 260 }); }
  const xr = W - side;
  let yr = top - 8;
  for (const t of c.contacts) { text(c, t, { x: xr, y: yr, size: 8.5, maxW: 180, align: "right" }); yr -= 12; }
  yr -= gstinChip(c, xr, yr, tint(c.accent, 0.85), c.dark);
  const bottom = Math.min(y, yr) - 14;
  c.page.drawLine({ start: { x: left, y: bottom }, end: { x: W - side, y: bottom }, thickness: 0.6, color: tint(c.dark, 0.5) });
  footerLine(c, tint(c.dark, 0.5), left, W - side);
  return { top: mm(H - bottom) + 6, bottom: 20, left: mm(left), right: 15 };
}

function minimal(c: Ctx): Margins {
  const side = 18 * MM;
  const top = H - 30;
  const xr = W - side;
  const lg = logoAt(c, side, top + 6, 110, 44);
  let y = top - (lg.h ? lg.h + 14 : 10);
  text(c, c.name, { x: side, y, size: 17, bold: true, color: c.accent, maxW: 300 });
  let yl = y;
  for (const l of c.addr) { yl -= 11.5; text(c, l, { x: side, y: yl, size: 8, maxW: 260 }); }
  let yr = top;
  const right = [...c.contacts, c.b.gstin ? `GSTIN ${c.b.gstin}` : ""].filter(Boolean);
  for (const t of right) { text(c, t, { x: xr, y: yr, size: 8, maxW: 190, align: "right", color: t.startsWith("GSTIN") ? c.dark : GREY }); yr -= 11.5; }
  y = Math.min(yl, yr) - 12;
  c.page.drawLine({ start: { x: side, y }, end: { x: xr, y }, thickness: 0.4, color: tint(c.dark, 0.6) });
  c.page.drawLine({ start: { x: side, y }, end: { x: side + 40, y }, thickness: 1.6, color: c.accent });
  footerLine(c, tint(c.dark, 0.7), side, xr);
  return { top: mm(H - y) + 7, bottom: 20, left: 18, right: 18 };
}

const DRAW: Record<DesignId, (c: Ctx) => Margins> = { classic, banner, centered, sidebar, minimal };

export async function buildLetterhead(input: BuilderInput): Promise<{ pdf: Uint8Array; margins: Margins }> {
  const b = input.business;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(input.fonts.regular, { subset: true });
  const bold = await doc.embedFont(input.fonts.bold, { subset: true });
  const page = doc.addPage([W, H]);
  const logo = input.logoPng?.length ? await doc.embedPng(input.logoPng) : null;
  const name = (b.tradeName || b.legalName || "Your Business").trim();
  const addr = [b.addressLine1, b.addressLine2, [b.city, b.pin].filter(Boolean).join(" – "), b.stateCode ? stateName(b.stateCode) : ""]
    .map((s) => s.trim()).filter(Boolean);
  const ctx: Ctx = {
    page, regular, bold, logo, b, name,
    accent: hex(input.accent), dark: hex(input.dark),
    addr: [addr.slice(0, 2).join(", "), addr.slice(2).join(", ")].filter(Boolean),
    contacts: [b.phone, b.email, b.website].map((s) => s.trim()).filter(Boolean),
  };
  const margins = DRAW[isDesign(input.design) ? input.design : "classic"](ctx);
  doc.setTitle(`${name} – letterhead`);
  doc.setCreator("Letterhead builder");
  return { pdf: await doc.save(), margins };
}
