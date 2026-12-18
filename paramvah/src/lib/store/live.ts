"use client";
import { fyOf, todayIso } from "../dates";
import { formatDocNo, type DocType } from "../numbering";
import { mergeSettings, SECTIONS, validateSection, type SectionKey } from "../settings";
import { getSupabase } from "../supabase/client";
import { validateMargins, type Checklist, type Letterhead, type Store } from "./types";

/** Live store: your Supabase project. Row Level Security limits every query to your own rows. */

type LhRow = {
  id: string; version: number; label: string; source_type: "pdf" | "images"; file_path: string;
  page: Letterhead["page"]; margins: Letterhead["margins"]; is_active: boolean; created_at: string;
};
const toLh = (r: LhRow): Letterhead => ({
  id: r.id, version: r.version, label: r.label, sourceType: r.source_type, filePath: r.file_path,
  page: r.page, margins: r.margins, isActive: r.is_active, createdAt: r.created_at,
});

/** Turns database/network errors into plain messages. */
function friendly(e: { message?: string; code?: string } | null, fallback: string): Error {
  const m = e?.message ?? "";
  if (/JWT|auth|not authenticated/i.test(m)) return new Error("Your session has expired. Please sign in again.");
  if (/Failed to fetch|NetworkError/i.test(m)) return new Error("Can't reach the server. Check your connection. (If you haven't used the app for a week, your free Supabase project may be paused — restore it in the Supabase dashboard.)");
  if (m && !/^[A-Z0-9]{5}$/.test(m)) return new Error(m);
  return new Error(fallback);
}

async function uid(): Promise<string> {
  const { data, error } = await getSupabase().auth.getUser();
  if (error || !data.user) throw new Error("Your session has expired. Please sign in again.");
  return data.user.id;
}

async function audit(action: string, entity = "", entityId = "", details: Record<string, unknown> = {}) {
  await getSupabase().from("audit_log").insert({ action, entity, entity_id: entityId, details });
}

export function createLiveStore(): Store {
  const sb = () => getSupabase();

  const store: Store = {
    mode: "live",
    basePath: "/app",
    async userLabel() {
      const { data } = await sb().auth.getUser();
      return data.user?.email ?? "";
    },
    async getSettings() {
      const { data, error } = await sb().from("settings").select("section, value");
      if (error) throw friendly(error, "Could not load settings.");
      const stored: Record<string, unknown> = {};
      (data ?? []).forEach((r: { section: string; value: unknown }) => (stored[r.section] = r.value));
      return mergeSettings(stored);
    },
    async saveSettings<K extends SectionKey>(section: K, value: unknown) {
      if (!SECTIONS.includes(section)) throw new Error("Unknown settings section.");
      const clean = validateSection(section, value);
      const owner_id = await uid();
      const { error } = await sb().from("settings").upsert({ owner_id, section, value: clean }, { onConflict: "owner_id,section" });
      if (error) throw friendly(error, "Could not save settings.");
      await audit("settings.save", "settings", section);
      return store.getSettings();
    },
    async nextNumber(docType: DocType, isoDate: string) {
      const fy = fyOf(isoDate || todayIso());
      const [{ data, error }, settings] = await Promise.all([
        sb().rpc("next_number", { p_doc_type: docType, p_fy: fy.short }),
        store.getSettings(),
      ]);
      if (error) throw friendly(error, "Could not read the next number.");
      const seq = Number(data) || 1;
      return { docNo: formatDocNo(settings.numbering[docType], fy, seq), seq, fy: fy.short };
    },
    async setNextNumber(docType: DocType, next: number, isoDate: string) {
      const fy = fyOf(isoDate || todayIso());
      const { error } = await sb().rpc("set_next_number", { p_doc_type: docType, p_fy: fy.short, p_next: next });
      if (error) throw friendly(error, "Could not set the number.");
      return store.nextNumber(docType, isoDate);
    },
    async listLetterheads() {
      const { data, error } = await sb().from("letterheads").select("*").order("version", { ascending: false });
      if (error) throw friendly(error, "Could not load letterheads.");
      return (data as LhRow[]).map(toLh);
    },
    async addLetterhead(input) {
      const owner = await uid();
      const margins = validateMargins(input.margins, input.page);
      const { data: maxRow } = await sb().from("letterheads").select("version").order("version", { ascending: false }).limit(1);
      const version = ((maxRow?.[0]?.version as number | undefined) ?? 0) + 1;
      const path = `${owner}/letterheads/v${version}-${crypto.randomUUID()}.pdf`;
      // 1) upload the file  2) only then write the record. A failed upload leaves no record behind.
      const up = await sb().storage.from("files").upload(path, new Blob([input.pdf as BlobPart], { type: "application/pdf" }), {
        contentType: "application/pdf", upsert: false,
      });
      if (up.error) throw friendly(up.error, "Upload failed. Nothing was saved.");
      const { data, error } = await sb().from("letterheads").insert({
        version, label: input.label || `Letterhead v${version}`, source_type: input.sourceType, file_path: path,
        page: input.page, margins, is_active: false,
      }).select("*").single();
      if (error) throw friendly(error, "Could not save the letterhead. Nothing was saved.");
      const lh = toLh(data as LhRow);
      const { count } = await sb().from("letterheads").select("id", { count: "exact", head: true }).eq("is_active", true);
      if (input.makeActive || !count) { await store.activateLetterhead(lh.id); lh.isActive = true; }
      await audit("letterhead.add", "letterheads", lh.id, { version });
      return lh;
    },
    async updateLetterheadMargins(id, margins) {
      const { data: cur, error: e1 } = await sb().from("letterheads").select("*").eq("id", id).single();
      if (e1 || !cur) throw friendly(e1, "Letterhead not found.");
      const clean = validateMargins(margins, (cur as LhRow).page);
      const { data, error } = await sb().from("letterheads").update({ margins: clean }).eq("id", id).select("*").single();
      if (error) throw friendly(error, "Could not save margins.");
      await audit("letterhead.margins", "letterheads", id, clean);
      return toLh(data as LhRow);
    },
    async activateLetterhead(id) {
      const { error } = await sb().rpc("activate_letterhead", { p_id: id });
      if (error) throw friendly(error, "Could not switch letterhead.");
    },
    async letterheadBytes(lh) {
      const { data, error } = await sb().storage.from("files").download(lh.filePath);
      if (error || !data) throw friendly(error, "Could not download the letterhead file.");
      return new Uint8Array(await data.arrayBuffer());
    },
    async logEvent(action, details = {}) { await audit(action, "", "", details); },
    async checklist(): Promise<Checklist> {
      const [s, lh, t] = await Promise.all([
        store.getSettings(),
        sb().from("letterheads").select("id", { count: "exact", head: true }).eq("is_active", true),
        sb().from("audit_log").select("id", { count: "exact", head: true }).eq("action", "letterhead.tested"),
      ]);
      return {
        business: !!(s.business.legalName && s.business.gstin),
        bank: !!(s.bank.accountNumber && s.bank.ifsc),
        letterhead: (lh.count ?? 0) > 0,
        tested: (t.count ?? 0) > 0,
      };
    },
    async signOut() { await sb().auth.signOut(); },
  };
  return store;
}
