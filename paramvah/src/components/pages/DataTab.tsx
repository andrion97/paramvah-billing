"use client";
import { AlertTriangle, Download, FileArchive, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { customersCsv, documentsCsv, exportReadme, gstSummaryCsv, itemsCsv, paymentsCsv } from "@/lib/exportFiles";
import { useStore } from "../StoreProvider";
import { Button, Field, useAction } from "../ui/controls";
import { Modal } from "../ui/modal";
import { useToast } from "../ui/toast";

/** Builds the export ZIP in the browser: CSVs, full JSON and every stored PDF. */
async function buildZip(store: ReturnType<typeof useStore>["store"], onProgress: (t: string) => void): Promise<{ zip: Uint8Array; name: string }> {
  const { zipSync, strToU8 } = await import("fflate");
  onProgress("Reading your records…");
  const b = await store.exportRecords();
  const files: Record<string, Uint8Array> = {
    "documents.csv": strToU8(documentsCsv(b)), "gst-by-rate.csv": strToU8(gstSummaryCsv(b)),
    "customers.csv": strToU8(customersCsv(b)), "items.csv": strToU8(itemsCsv(b)), "payments.csv": strToU8(paymentsCsv(b)),
    "data.json": strToU8(JSON.stringify(b, null, 1)),
  };
  const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "-");
  const withPdf = b.documents.filter((d) => d.pdfPath);
  const missing = b.documents.filter((d) => !d.pdfPath).map((d) => d.docNo);
  let done = 0;
  for (let i = 0; i < withPdf.length; i += 6) {
    await Promise.all(withPdf.slice(i, i + 6).map(async (d) => {
      try { files[`pdfs/${d.docType}s/${d.fy}/${safe(d.docNo)}.pdf`] = await store.fileBytes(d.pdfPath!); }
      catch { missing.push(d.docNo); }
      done++;
    }));
    onProgress(`Adding PDFs… ${done} of ${withPdf.length}`);
  }
  for (const l of b.letterheads) {
    try { files[`letterheads/v${l.version}-${safe(l.label)}.pdf`] = await store.letterheadBytes(l); } catch { /* skip */ }
  }
  files["README.txt"] = strToU8(exportReadme(b, withPdf.length - missing.filter((m) => withPdf.some((d) => d.docNo === m)).length, missing));
  onProgress("Compressing…");
  await new Promise((r) => setTimeout(r, 30));
  const zip = zipSync(files, { level: 6 });
  return { zip, name: `${safe(b.workspace.name)}-export-${new Date().toISOString().slice(0, 10)}.zip` };
}

export function DataTab() {
  const { store, allowed } = useStore();
  const router = useRouter();
  const toast = useToast();
  const { busy, run } = useAction();
  const [progress, setProgress] = useState<string | null>(null);
  const [delWs, setDelWs] = useState(false);
  const [delMe, setDelMe] = useState(false);
  const [confirm, setConfirm] = useState("");
  const isOwner = store.workspace.role === "owner";

  const exportAll = () => run("export", async () => {
    try {
      const { zip, name } = await buildZip(store, setProgress);
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
      const a = document.createElement("a"); a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      await store.logEvent("workspace.export", { bytes: zip.length }).catch(() => {});
    } finally { setProgress(null); }
  }, "Export downloaded");

  return (
    <div className="space-y-4">
      {allowed("settings") ? (
        <section className="card">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold"><FileArchive className="size-4 text-accent" />Export everything</h2>
          <p className="mb-4 text-[13px] text-muted">
            One ZIP with your sales register (with GST split), GST by rate for returns, customers, items, payments, the PDF of every issued document,
            your letterheads, and a full data file. Opens in Excel. A good habit: download it at the end of every month and keep it somewhere safe.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={exportAll} loading={busy === "export"} busyText="Preparing…"><Download className="size-4" />Download export (.zip)</Button>
            {progress ? <span className="text-[13px] text-muted">{progress}</span> : null}
          </div>
        </section>
      ) : null}

      <section className="card">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><ShieldCheck className="size-4 text-accent" />Your privacy</h2>
        <p className="text-[13px] text-muted">
          How we look after your data, and your customers&apos;, is explained in the <Link className="font-semibold text-accent" href="/privacy" target="_blank">Privacy notice</Link> and <Link className="font-semibold text-accent" href="/terms" target="_blank">Terms</Link>.
          Only people you invite can see this workspace. Shared links show one document and can be turned off any time.
        </p>
      </section>

      <section className="card border-[#f3c2bf]!">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#b3261e]"><AlertTriangle className="size-4" />Danger zone</h2>
        <div className="mt-3 space-y-4 text-[13px]">
          {isOwner ? (
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-60 flex-1"><b className="text-[14px]">Delete this workspace</b>
                <p className="text-muted">Permanently removes “{store.workspace.name}”: every document, PDF, customer, item, payment and team member access. This can&apos;t be undone.</p></div>
              <Button variant="danger" onClick={() => { setConfirm(""); setDelWs(true); }}><Trash2 className="size-4" />Delete workspace</Button>
            </div>
          ) : null}
          <div className="flex flex-wrap items-start gap-3 border-t border-line pt-4 first:border-0 first:pt-0">
            <div className="min-w-60 flex-1"><b className="text-[14px]">Delete my account</b>
              <p className="text-muted">Removes your sign-in. Documents you made in other people&apos;s workspaces stay with those workspaces. If you own a workspace, delete it first.</p></div>
            <Button variant="danger" onClick={() => setDelMe(true)}>Delete my account</Button>
          </div>
        </div>
      </section>

      {delWs ? (
        <Modal open onClose={() => setDelWs(false)} title="Delete this workspace?" footer={<>
          <Button onClick={() => setDelWs(false)}>Keep it</Button>
          <Button variant="danger" disabled={confirm.trim() !== store.workspace.name} loading={busy === "delws"} busyText="Deleting…"
            onClick={() => run("delws", async () => {
              const r = await store.deleteWorkspace(confirm);
              toast(r.filesLeft ? "Workspace deleted. Some stored files couldn't be removed; the site admin can clear them." : "Workspace deleted", r.filesLeft ? "err" : "ok");
              window.location.href = store.mode === "demo" ? "/demo" : "/app";
            })}>Delete forever</Button>
        </>}>
          <div className="space-y-3 text-[14px]">
            <p className="rounded-lg bg-[#fff8e8] px-3 py-2.5 text-[13px] text-[#6b4500]">
              <b>Download an export first.</b> GST law requires a business to keep its invoices and accounts for several years (generally 72 months from the due date of the annual return). Once deleted, we can&apos;t get them back.
            </p>
            <Field label={`Type “${store.workspace.name}” to confirm`}>{(id) => <input id={id} className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />}</Field>
          </div>
        </Modal>
      ) : null}

      {delMe ? (
        <Modal open onClose={() => setDelMe(false)} title="Delete your account?" footer={<>
          <Button onClick={() => setDelMe(false)}>Cancel</Button>
          <Button variant="danger" loading={busy === "delme"} busyText="Deleting…" onClick={() => run("delme", async () => { await store.deleteAccount(); router.replace("/?account=deleted"); })}>Delete my account</Button>
        </>}>
          <p className="text-[14px]">Your sign-in is removed and you&apos;re signed out. You can sign up again later with the same email, but you&apos;d need to be invited back to any team workspace.</p>
        </Modal>
      ) : null}
    </div>
  );
}
