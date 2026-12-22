import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from "@/lib/supabase/env";

/**
 * Keep-alive: Vercel calls this once a day (see vercel.json), which runs one tiny database query.
 * Supabase pauses free projects after about a week without database activity; this prevents that.
 */
export async function GET() {
  if (!supabaseConfigured) return Response.json({ ok: false, reason: "not configured" }, { status: 503 });
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.rpc("ping");
  return Response.json({ ok: !error, at: data ?? null, error: error?.message }, { status: error ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
