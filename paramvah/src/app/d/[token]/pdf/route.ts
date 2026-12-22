import type { NextRequest } from "next/server";
import type { DocSnapshot } from "@/lib/document";
import { renderSnapshotPdf } from "@/lib/pdf/server";
import { adminClient, adminConfigured } from "@/lib/supabase/server";
import { NO_STORE, openLink } from "@/lib/share";

/** The shared document's PDF. If it was never stored (e.g. the upload failed when it was issued), it's made here and stored. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!adminConfigured) return new Response("Sharing isn't set up on this site yet.", { status: 503, headers: NO_STORE });
  const sb = adminClient();
  const link = await openLink(sb, token, false).catch(() => null);
  if (!link || link.status !== "valid") return new Response("This link isn't valid any more. Ask the sender for a new one.", { status: 404, headers: NO_STORE });
  const { data: d } = await sb.from("documents").select("id, org_id, doc_type, doc_no, fy, snapshot, pdf_path").eq("id", link.documentId!).single();
  if (!d) return new Response("Not found.", { status: 404, headers: NO_STORE });

  let bytes: Uint8Array | null = null;
  if (d.pdf_path) {
    const { data } = await sb.storage.from("files").download(d.pdf_path);
    if (data) bytes = new Uint8Array(await data.arrayBuffer());
  }
  if (!bytes) {
    const snap = d.snapshot as DocSnapshot;
    let lh: Uint8Array | null = null;
    if (snap.letterhead?.filePath) {
      const { data } = await sb.storage.from("files").download(snap.letterhead.filePath);
      if (data) lh = new Uint8Array(await data.arrayBuffer());
    }
    try {
      bytes = await renderSnapshotPdf(snap, d.doc_no, lh, req.nextUrl.origin);
    } catch {
      return new Response("The PDF couldn't be made right now. Please try again in a minute.", { status: 500, headers: NO_STORE });
    }
    if (!d.pdf_path) {
      const path = `${d.org_id}/documents/${d.fy}/${d.doc_type}s/${d.doc_no.replace(/[^A-Za-z0-9-]+/g, "-")}-${d.id.slice(0, 8)}.pdf`;
      const up = await sb.storage.from("files").upload(path, bytes, { contentType: "application/pdf", upsert: false });
      if (!up.error || /exists/i.test(up.error.message)) await sb.from("documents").update({ pdf_path: path }).eq("id", d.id).is("pdf_path", null);
    }
  }
  const name = `${d.doc_no.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;
  const download = req.nextUrl.searchParams.get("download") === "1";
  return new Response(bytes as BlobPart, {
    headers: { ...NO_STORE, "Content-Type": "application/pdf", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"` },
  });
}
