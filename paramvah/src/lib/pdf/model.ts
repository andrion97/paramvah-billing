/** A fully-resolved, print-ready description of one document. The PDF engine only draws this. */
export type Align = "left" | "right" | "center";
export type RenderColumn = { label: string; width: number; align: Align };
export type RenderModel = {
  title: string;
  accent: string;
  dark: string;
  parties: { heading: string; lines: string[] }[]; // Bill to, optional Ship to
  right: [string, string][];
  table: { columns: RenderColumn[]; rows: string[][] };
  totals: [string, string, boolean?][];
  amountWords?: string;
  sections: { title: string; text: string; signature?: { forLine: string; name?: string; title?: string }; kind?: "bank" }[];
  /** "Scan to pay" UPI QR, printed beside the bank details. */
  payQr?: { rows: string[]; caption: string[] };
  signature?: { forLine: string; name?: string; title?: string };
  footerNote?: string;
  watermark?: string; // e.g. "PREVIEW" on unsaved documents
};
export type Margins = { top: number; bottom: number; left: number; right: number }; // millimetres
export type PageSize = { width: number; height: number }; // points

export const MM = 72 / 25.4;
export const A4: PageSize = { width: 595.28, height: 841.89 };
export const DEFAULT_MARGINS: Margins = { top: 62, bottom: 43, left: 19, right: 19 };
