"use client";
/** Account-level actions (not tied to one workspace): list/create workspaces and accept invites. */
import { getSupabase } from "./supabase/client";
import type { Role, Workspace } from "./store/types";
import type { Settings } from "./settings";

const CURRENT = "app-current-workspace";

export async function myWorkspaces(): Promise<Workspace[]> {
  const sb = getSupabase();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error("Your session has expired. Please sign in again.");
  const { data, error } = await sb.from("memberships").select("role, organizations(id, name, suspended_at, suspended_reason)").eq("user_id", u.user.id);
  if (error) throw new Error(/fetch/i.test(error.message) ? "Can't reach the server. Check your connection." : error.message);
  return ((data ?? []) as unknown as { role: Role; organizations: { id: string; name: string; suspended_at: string | null; suspended_reason: string | null } | null }[])
    .filter((r) => r.organizations)
    .map((r) => ({ id: r.organizations!.id, name: r.organizations!.name, role: r.role, suspended: r.organizations!.suspended_at ? (r.organizations!.suspended_reason || "Suspended") : null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function rememberWorkspace(id: string) { try { localStorage.setItem(CURRENT, id); } catch { /* private mode */ } }
export function rememberedWorkspace(): string | null { try { return localStorage.getItem(CURRENT); } catch { return null; } }

export async function createWorkspace(name: string, settings: Partial<Settings>): Promise<string> {
  const { data, error } = await getSupabase().rpc("create_workspace", { p_name: name, p_settings: settings });
  if (error) throw new Error(error.message);
  rememberWorkspace(data as string);
  return data as string;
}

export type InviteInfo = { workspace: string | null; role: Role | null; email: string | null; status: "valid" | "invalid" | "used" | "revoked" | "expired" };
export async function inviteInfo(token: string): Promise<InviteInfo> {
  const { data, error } = await getSupabase().rpc("invite_info", { p_token: token });
  if (error) throw new Error(error.message);
  return (data as InviteInfo[])[0] ?? { workspace: null, role: null, email: null, status: "invalid" };
}

export async function acceptInvite(token: string): Promise<string> {
  const { data, error } = await getSupabase().rpc("accept_invite", { p_token: token });
  if (error) throw new Error(error.message);
  rememberWorkspace(data as string);
  return data as string;
}

/** Whether the signed-in user runs this site (Admin console). */
export async function isPlatformAdmin(): Promise<boolean> {
  const { data, error } = await getSupabase().rpc("is_platform_admin");
  return !error && data === true;
}
