/**
 * Supabase clients for server code (route handlers). Never import this from a "use client" file.
 * - userClient(): acts as the signed-in user (their cookies), so Row Level Security applies.
 * - adminClient(): uses the secret key and bypasses Row Level Security. Only for share links,
 *   removing files when a workspace is deleted, and deleting an account.
 */
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

const SECRET = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
export const adminConfigured = Boolean(SUPABASE_URL && SECRET);

export async function userClient(): Promise<SupabaseClient> {
  const jar = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { list.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* read-only context */ } },
    },
  });
}

let admin: SupabaseClient | null = null;
export function adminClient(): SupabaseClient {
  if (!adminConfigured) throw new Error("The server isn't set up for this yet: add SUPABASE_SECRET_KEY in Vercel (see the guide).");
  if (!admin) admin = createClient(SUPABASE_URL, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/** Removes every file under a folder (storage has no recursive delete). */
export async function removeFolder(sb: SupabaseClient, prefix: string): Promise<number> {
  let removed = 0;
  const walk = async (dir: string): Promise<string[]> => {
    const out: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await sb.storage.from("files").list(dir, { limit: 1000, offset });
      if (error) throw error;
      for (const e of data ?? []) {
        const path = `${dir}/${e.name}`;
        if (e.id === null) out.push(...(await walk(path))); // a folder
        else out.push(path);
      }
      if (!data || data.length < 1000) break;
    }
    return out;
  };
  const files = await walk(prefix);
  for (let i = 0; i < files.length; i += 500) {
    const { error } = await sb.storage.from("files").remove(files.slice(i, i + 500));
    if (error) throw error;
    removed += Math.min(500, files.length - i);
  }
  return removed;
}
