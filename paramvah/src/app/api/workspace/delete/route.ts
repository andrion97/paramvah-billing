import { adminClient, adminConfigured, removeFolder, userClient } from "@/lib/supabase/server";

/** Deletes a workspace (owner only, checked by the database), then its stored files. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { orgId?: string; confirm?: string };
  if (!body.orgId || !/^[0-9a-f-]{36}$/.test(body.orgId)) return Response.json({ error: "Missing workspace." }, { status: 400 });
  const sb = await userClient();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const { data: paths, error } = await sb.rpc("delete_workspace", { p_org: body.orgId, p_confirm: body.confirm ?? "" });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  // The records are gone; now the files (PDFs, letterheads, logo).
  let filesLeft = false;
  if (adminConfigured) {
    try {
      const admin = adminClient();
      await removeFolder(admin, body.orgId);
      const legacy = ((paths as string[]) ?? []).filter((p) => !p.startsWith(`${body.orgId}/`));
      for (let i = 0; i < legacy.length; i += 500) await admin.storage.from("files").remove(legacy.slice(i, i + 500));
    } catch { filesLeft = true; }
  } else filesLeft = true;
  return Response.json({ ok: true, filesLeft });
}
