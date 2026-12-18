import type { DocType } from "../numbering";
import type { Margins, PageSize } from "../pdf/model";
import type { SectionKey, Settings } from "../settings";

export type Mode = "live" | "demo";

export type Letterhead = {
  id: string;
  version: number;
  label: string;
  sourceType: "pdf" | "images";
  filePath: string;
  page: PageSize;
  margins: Margins;
  isActive: boolean;
  createdAt: string;
};

export type Checklist = { business: boolean; bank: boolean; letterhead: boolean; tested: boolean };
export type NextNumber = { docNo: string; seq: number; fy: string };

/** Everything the UI needs. Implemented by Supabase (live) and by the browser (demo). */
export interface Store {
  mode: Mode;
  basePath: "/app" | "/demo";
  userLabel(): Promise<string>;
  getSettings(): Promise<Settings>;
  saveSettings<K extends SectionKey>(section: K, value: unknown): Promise<Settings>;
  nextNumber(docType: DocType, isoDate: string): Promise<NextNumber>;
  setNextNumber(docType: DocType, next: number, isoDate: string): Promise<NextNumber>;
  listLetterheads(): Promise<Letterhead[]>;
  addLetterhead(input: { label: string; sourceType: "pdf" | "images"; pdf: Uint8Array; page: PageSize; margins: Margins; makeActive: boolean }): Promise<Letterhead>;
  updateLetterheadMargins(id: string, margins: Margins): Promise<Letterhead>;
  activateLetterhead(id: string): Promise<void>;
  letterheadBytes(lh: Letterhead): Promise<Uint8Array>;
  logEvent(action: string, details?: Record<string, unknown>): Promise<void>;
  checklist(): Promise<Checklist>;
  signOut(): Promise<void>;
  /** Demo only: wipe local data. */
  reset?(): Promise<void>;
}

export function validateMargins(m: Margins, page: PageSize): Margins {
  const n = (x: unknown) => Math.round(Math.max(0, Math.min(200, Number(x) || 0)) * 10) / 10;
  const out = { top: n(m.top), bottom: n(m.bottom), left: n(m.left), right: n(m.right) };
  const MMpt = 72 / 25.4;
  if ((out.top + out.bottom) * MMpt > page.height - 150) throw new Error("Top and bottom margins leave too little room for content.");
  if ((out.left + out.right) * MMpt > page.width - 200) throw new Error("Left and right margins leave too little room for content.");
  return out;
}
