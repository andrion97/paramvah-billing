"use client";
/** Browser helpers for logos: convert any image (PNG/JPG/WebP/SVG) to a trimmed PNG, and pick brand colours from it. */

export async function logoToPng(file: File, maxSide = 600): Promise<{ png: Uint8Array; colors: string[] }> {
  if (file.size > 5 * 1024 * 1024) throw new Error("The logo is larger than 5 MB.");
  if (!/^image\//.test(file.type)) throw new Error("Please choose an image file (PNG, JPG, WebP or SVG).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That image couldn't be read."));
      i.src = url;
    });
    const w0 = img.naturalWidth || 400, h0 = img.naturalHeight || 400;
    const k = Math.min(1, maxSide / Math.max(w0, h0));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const trimmed = trim(c);
    const colors = palette(trimmed);
    const blob = await new Promise<Blob>((resolve, reject) => trimmed.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't convert the logo."))), "image/png"));
    return { png: new Uint8Array(await blob.arrayBuffer()), colors };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Crops transparent or white borders. */
function trim(c: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = c;
  const d = c.getContext("2d")!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const blank = d[i + 3] < 16 || (d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245);
    if (!blank) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return c;
  const pad = 2;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** The logo's main saturated colours, darkest-first, usable as an accent on white. */
function palette(c: HTMLCanvasElement): string[] {
  const { width: w, height: h } = c;
  const d = c.getContext("2d")!.getImageData(0, 0, w, h).data;
  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  const step = Math.max(1, Math.floor((w * h) / 20000));
  for (let p = 0; p < w * h; p += step) {
    const i = p * 4;
    if (d[i + 3] < 128) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max - min < 40 || max > 235 || max < 40) continue; // skip greys, near-white, near-black
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    buckets.set(key, e);
  }
  const picked: { n: number; r: number; g: number; b: number }[] = [];
  for (const e of [...buckets.values()].sort((a, b) => b.n - a.n)) {
    const m = { n: e.n, r: e.r / e.n, g: e.g / e.n, b: e.b / e.n };
    if (picked.every((p) => Math.abs(p.r - m.r) + Math.abs(p.g - m.g) + Math.abs(p.b - m.b) > 150)) picked.push(m);
    if (picked.length === 4) break;
  }
  return picked.map((e) => {
    let r = e.r, g = e.g, b = e.b;
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (lum > 0.45) { const k = 0.45 / lum; r *= k; g *= k; b *= k; } // darken so white text stays readable on it
    return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  });
}

export async function loadFonts(): Promise<{ regular: Uint8Array; bold: Uint8Array }> {
  const get = async (f: string) => new Uint8Array(await (await fetch(`/fonts/${f}`)).arrayBuffer());
  const [regular, bold] = await Promise.all([get("Inter-400Regular.ttf"), get("Inter-700Bold.ttf")]);
  return { regular, bold };
}

/** Brand colours from a stored PNG logo (for the colour picker in Settings). */
export async function paletteFromPng(png: Uint8Array): Promise<string[]> {
  const url = URL.createObjectURL(new Blob([png as BlobPart], { type: "image/png" }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error("bad image")); i.src = url;
    });
    const c = document.createElement("canvas");
    const k = Math.min(1, 300 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return palette(c);
  } catch { return []; }
  finally { URL.revokeObjectURL(url); }
}
