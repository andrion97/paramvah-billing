import { adminClient, adminConfigured, userClient } from "@/lib/supabase/server";

/** Deletes the signed-in user's own account. Workspaces they own must be deleted first; data they created in other workspaces stays. */
export async function POST() {
  const sb = await userClient();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const { data: owned, error } = await sb.from("memberships").select("org_id").eq("user_id", u.user.id).eq("role", "owner");
  if (error) return Response.json({ error: error.message }, { status: 400 });
  if (owned?.length) return Response.json({ error: `You own ${owned.length} workspace${owned.length === 1 ? "" : "s"}. Delete ${owned.length === 1 ? "it" : "them"} first (Settings → Data & privacy).` }, { status: 409 });
  if (!adminConfigured) return Response.json({ error: "Account deletion isn't set up on this site yet. Contact support." }, { status: 503 });
  const { error: delErr } = await adminClient().auth.admin.deleteUser(u.user.id);
  if (delErr) return Response.json({ error: delErr.message }, { status: 500 });
  await sb.auth.signOut().catch(() => {});
  return Response.json({ ok: true });
}
