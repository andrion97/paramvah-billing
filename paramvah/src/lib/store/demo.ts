"use client";
import { fyOf, todayIso } from "../dates";
import { formatDocNo, type DocType } from "../numbering";
import { A4 } from "../pdf/model";
import { demoSettings, SECTIONS, validateSection, type SectionKey, type Settings } from "../settings";
import { idbClear, idbGet, idbSet } from "./idb";
import { validateMargins, type Checklist, type Letterhead, type Store } from "./types";

/**
 * Demo store: everything lives in this browser (localStorage + IndexedDB).
 * Nothing is sent to a server, so visitors can try every feature safely.
 */
const KEY = "paramvah-demo-v1";
type DemoState = {
  settings: Settings;
  letterheads: Letterhead[];
  counters: Record<string, number>;
  log: { at: string; action: string; details?: Record<string, unknown> }[];
};

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms)); // makes loading states visible, like the real app

function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch { /* fall through */ }
  return { settings: demoSettings(), letterheads: [], counters: {}, log: [] };
}
function save(s: DemoState) { localStorage.setItem(KEY, JSON.stringify(s)); }

async function ensureSeed(): Promise<DemoState> {
  const s = load();
  if (s.letterheads.length === 0) {
    const res = await fetch("/demo/northwind-letterhead.pdf");
    const bytes = new Uint8Array(await res.arrayBuffer());
    const id = "demo-lh-1";
    await idbSet(id, bytes);
    s.letterheads.push({
      id, version: 1, label: "Northwind letterhead (sample)", sourceType: "pdf", filePath: id,
      page: A4, margins: { top: 50, bottom: 20, left: 16, right: 16 }, isActive: true, createdAt: new Date().toISOString(),
    });
    save(s);
  }
  return s;
}

export function createDemoStore(): Store {
  const store: Store = {
    mode: "demo",
    basePath: "/demo",
    async userLabel() { return "Your changes stay in this browser."; },
    async getSettings() { await delay(60); return (await ensureSeed()).settings; },
    async saveSettings<K extends SectionKey>(section: K, value: unknown) {
      await delay();
      if (!SECTIONS.includes(section)) throw new Error("Unknown settings section.");
      const s = await ensureSeed();
      s.settings = { ...s.settings, [section]: validateSection(section, value) };
      s.log.push({ at: new Date().toISOString(), action: "settings.save", details: { section } });
      save(s);
      return s.settings;
    },
    async nextNumber(docType: DocType, isoDate: string) {
      const s = await ensureSeed();
      const fy = fyOf(isoDate || todayIso());
      const seq = (s.counters[`${docType}|${fy.short}`] ?? 0) + 1;
      return { docNo: formatDocNo(s.settings.numbering[docType], fy, seq), seq, fy: fy.short };
    },
    async setNextNumber(docType: DocType, next: number, isoDate: string) {
      await delay();
      const s = await ensureSeed();
      const fy = fyOf(isoDate || todayIso());
      const key = `${docType}|${fy.short}`;
      const cur = s.counters[key] ?? 0;
      if (!Number.isInteger(next) || next < 1) throw new Error("Enter a whole number of 1 or more.");
      if (next <= cur) throw new Error(`Number ${cur} is already used. The next number must be ${cur + 1} or higher.`);
      s.counters[key] = next - 1;
      save(s);
      return store.nextNumber(docType, isoDate);
    },
    async listLetterheads() { return [...(await ensureSeed()).letterheads].sort((a, b) => b.version - a.version); },
    async addLetterhead(input) {
      await delay();
      const s = await ensureSeed();
      const version = s.letterheads.reduce((m, l) => Math.max(m, l.version), 0) + 1;
      const id = `demo-lh-${version}-${Date.now()}`;
      const margins = validateMargins(input.margins, input.page);
      await idbSet(id, input.pdf); // file first; the record is written only if this succeeds
      const lh: Letterhead = {
        id, version, label: input.label || `Letterhead v${version}`, sourceType: input.sourceType, filePath: id,
        page: input.page, margins, isActive: false, createdAt: new Date().toISOString(),
      };
      s.letterheads.push(lh);
      if (input.makeActive || !s.letterheads.some((l) => l.isActive)) s.letterheads.forEach((l) => (l.isActive = l.id === id));
      save(s);
      return { ...lh, isActive: s.letterheads.find((l) => l.id === id)!.isActive };
    },
    async updateLetterheadMargins(id, margins) {
      await delay();
      const s = await ensureSeed();
      const lh = s.letterheads.find((l) => l.id === id);
      if (!lh) throw new Error("Letterhead not found.");
      lh.margins = validateMargins(margins, lh.page);
      save(s);
      return lh;
    },
    async activateLetterhead(id) {
      await delay();
      const s = await ensureSeed();
      if (!s.letterheads.some((l) => l.id === id)) throw new Error("Letterhead not found.");
      s.letterheads.forEach((l) => (l.isActive = l.id === id));
      save(s);
    },
    async letterheadBytes(lh) {
      const b = await idbGet(lh.filePath);
      if (!b) throw new Error("Letterhead file missing in this browser. Use “Reset demo” to restore the sample.");
      return b;
    },
    async logEvent(action, details) {
      const s = load();
      s.log.push({ at: new Date().toISOString(), action, details });
      save(s);
    },
    async checklist(): Promise<Checklist> {
      const s = await ensureSeed();
      return {
        business: !!(s.settings.business.legalName && s.settings.business.gstin),
        bank: !!(s.settings.bank.accountNumber && s.settings.bank.ifsc),
        letterhead: s.letterheads.some((l) => l.isActive),
        tested: s.log.some((e) => e.action === "letterhead.tested"),
      };
    },
    async signOut() { /* nothing to sign out of */ },
    async reset() { localStorage.removeItem(KEY); await idbClear(); },
  };
  return store;
}
