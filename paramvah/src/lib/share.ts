/** Shared by the share-link routes. */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const validToken = (t: string) => /^[A-Za-z0-9_-]{16,64}$/.test(t);

export type OpenLink = { status: "valid" | "invalid" | "revoked" | "expired" | "unavailable"; documentId: string | null; orgId: string | null; expiresAt: string | null };
export async function openLink(sb: SupabaseClient, token: string, count: boolean): Promise<OpenLink> {
  if (!validToken(token)) return { status: "invalid", documentId: null, orgId: null, expiresAt: null };
  const { data, error } = await sb.rpc("open_share_link", { p_token_hash: hashToken(token), p_count: count });
  if (error) throw new Error(error.message);
  const r = (data as { status: OpenLink["status"]; document_id: string | null; org_id: string | null; expires_at: string | null }[])[0];
  return { status: r?.status ?? "invalid", documentId: r?.document_id ?? null, orgId: r?.org_id ?? null, expiresAt: r?.expires_at ?? null };
}

export const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
