"use client";
import { FileUp, FileText, ImageUp, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { dmy } from "@/lib/dates";
import { letterheadFromImages, pdfPageSize } from "@/lib/pdf/compose";
import { DEFAULT_MARGINS, type Margins } from "@/lib/pdf/model";
import type { Letterhead } from "@/lib/store/types";
import { useStore } from "../StoreProvider";
import { MarginEditor } from "../pdf/MarginEditor";
import { PdfPreview } from "../pdf/PdfPreview";
import { Button, EmptyState, Field, Pill, Skeleton, useAction } from "../ui/controls";

const readBytes = async (f: File) => new Uint8Array(await f.arrayBuffer());

export function LetterheadTab() {
  const { store } = useStore();
  const [list, setList] = useState<Letterhead[] | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const sel = list?.find((l) => l.id === selId) ?? list?.find((l) => l.isActive) ?? list?.[0] ?? null;

  const refresh = useCallback(async (focus?: string) => {
    const l = await store.listLetterheads();
    setList(l);
    if (focus) setSelId(focus);
  }, [store]);

  useEffect(() => {
    let cancelled = false;
    store.listLetterheads().then((l) => { if (!cancelled) setList(l); }).catch(() => { if (!cancelled) setList([]); });
    return () => { cancelled = true; };
  }, [store]);

  if (!list) return <div className="card space-y-3"><Skeleton className="w-48" /><Skeleton /><Skeleton className="h-64!" /></div>;

  return (
    <div className="space-y-4">
      {sel ? <LetterheadEditor key={sel.id + JSON.stringify(sel.margins) + sel.isActive} lh={sel} onChanged={() => refresh(sel.id)} />
        : <section className="card"><EmptyState icon={<FileUp />} title="No letterhead yet">Upload your letterhead below. A PDF keeps your design exactly.</EmptyState></section>}

      <AddLetterhead onAdded={(id) => refresh(id)} />

      <section className="card">
        <h2 className="mb-3 text-[15px] font-semibold">All versions</h2>
        {list.length ? (
          <div className="overflow-hidden rounded-lg border border-line">
            {list.map((l) => (
              <div key={l.id} className={`flex items-center gap-3 border-t border-line px-3.5 py-3 first:border-t-0 ${l.id === sel?.id ? "bg-accent-soft/50" : "bg-white"}`}>
                <div className="min-w-0 flex-1"><b>{l.label}</b> <span className="text-[12.5px] text-muted">· v{l.version} · {l.sourceType === "pdf" ? "PDF" : l.sourceType === "builder" ? "made from logo" : "images"} · {dmy(l.createdAt)}</span></div>
                {l.isActive ? <Pill tone="ok">In use</Pill> : null}
                <Button size="sm" variant={l.id === sel?.id ? "default" : "ghost"} onClick={() => { setSelId(l.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{l.id === sel?.id ? "Editing" : "Open"}</Button>
              </div>
            ))}
          </div>
        ) : <p className="text-muted">No versions yet.</p>}
        <p className="mt-3 text-xs text-muted">Versions are never deleted, so documents keep the letterhead they were made with.</p>
      </section>
    </div>
  );
}

/** Margin editor + test PDF for one letterhead version. Remounted (via key) when the letterhead changes. */
function LetterheadEditor({ lh, onChanged }: { lh: Letterhead; onChanged: () => Promise<void> }) {
  const { store, settings } = useStore();
  const { busy, run } = useAction();
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [margins, setMargins] = useState<Margins>(lh.margins);
  const [rows, setRows] = useState(35);
  const [testPdf, setTestPdf] = useState<{ bytes: Uint8Array; ms: number; n: number } | null>(null);
  const dirty = JSON.stringify(lh.margins) !== JSON.stringify(margins);

  useEffect(() => {
    let cancelled = false;
    store.letterheadBytes(lh).then((b) => { if (!cancelled) setBytes(b); }).catch(() => {});
    return () => { cancelled = true; };
  }, [lh, store]);

  const makeTest = () => run("test", async () => {
    if (!bytes || !settings) return;
    const t = performance.now();
    const [{ renderPdf }, { sampleModel }] = await Promise.all([import("@/lib/pdf/render"), import("@/lib/pdf/sample")]);
    const pdf = await renderPdf({ model: sampleModel(settings, rows), page: lh.page, margins, letterhead: bytes });
    setTestPdf({ bytes: pdf, ms: Math.round(performance.now() - t), n: Date.now() });
    await store.logEvent("letterhead.tested", { letterheadId: lh.id, rows });
  });

  return (
    <section className="card">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">{lh.label} {lh.isActive ? <Pill tone="ok">In use</Pill> : <Pill>Not in use</Pill>}</h2>
          <p className="text-[13px] text-muted">Version {lh.version} · added {dmy(lh.createdAt)} · {Math.round(lh.page.width / 2.835)} × {Math.round(lh.page.height / 2.835)} mm</p>
        </div>
        {!lh.isActive ? <Button size="sm" loading={busy === "use"} onClick={() => run("use", async () => { await store.activateLetterhead(lh.id); await onChanged(); }, "Now using this letterhead")}>Use this letterhead</Button> : null}
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,360px)_1fr]">
        <div>
          {bytes ? <MarginEditor bytes={bytes} page={lh.page} margins={margins} onChange={setMargins} /> : <Skeleton className="aspect-[1/1.414] h-auto!" />}
        </div>
        <div className="space-y-4">
          <div>
            <h3 className="font-semibold">Content area</h3>
            <p className="text-[13px] text-muted">Drag the edges of the dashed box, or type the margins. Fields, the item table and sections are placed inside it; your header and footer stay untouched on every page.</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(["top", "bottom", "left", "right"] as const).map((k) => (
              <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} (mm)`}>{(id) => (
                <input id={id} className="input" type="number" min={0} max={200} step={1} value={margins[k]}
                  onChange={(e) => setMargins({ ...margins, [k]: Number(e.target.value) })} />)}</Field>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={!dirty} loading={busy === "margins"} busyText="Saving…"
              onClick={() => run("margins", async () => { await store.updateLetterheadMargins(lh.id, margins); await onChanged(); }, "Margins saved")}>Save margins</Button>
            {dirty ? <Button variant="ghost" onClick={() => setMargins(lh.margins)}>Undo changes</Button> : null}
          </div>
          <div className="rounded-lg border border-line p-3.5">
            <h3 className="font-semibold">Test PDF</h3>
            <p className="mb-3 text-[13px] text-muted">Makes a sample tax invoice with the margins above (saved or not) so you can check page breaks and long tables.</p>
            <div className="flex flex-wrap items-center gap-2">
              <select className="input w-auto!" value={rows} onChange={(e) => setRows(Number(e.target.value))} aria-label="Sample size">
                <option value={12}>Short (12 rows)</option><option value={35}>2–3 pages (35 rows)</option><option value={120}>Long (120 rows)</option><option value={300}>Stress test (300 rows)</option>
              </select>
              <Button variant="primary" loading={busy === "test"} busyText="Making PDF…" disabled={!bytes} onClick={makeTest}><FileText className="size-4" />Make test PDF</Button>
              {testPdf ? <span className="text-[13px] text-muted">Made in {(testPdf.ms / 1000).toFixed(1)}s</span> : null}
            </div>
          </div>
        </div>
      </div>
      {testPdf ? <div className="mt-5"><PdfPreview key={testPdf.n} bytes={testPdf.bytes} fileName={`test-${rows}-rows.pdf`} /></div> : null}
    </section>
  );
}

function AddLetterhead({ onAdded }: { onAdded: (id: string) => void }) {
  const { store } = useStore();
  const { busy, run } = useAction();
  const [mode, setMode] = useState<"pdf" | "images">("pdf");
  const [label, setLabel] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [head, setHead] = useState<File | null>(null);
  const [foot, setFoot] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const submit = () => run("add", async () => {
    let pdf: Uint8Array, margins: Margins;
    if (mode === "pdf") {
      if (!pdfFile) throw new Error("Choose a PDF file first.");
      if (pdfFile.size > 15 * 1024 * 1024) throw new Error("The PDF is larger than 15 MB.");
      pdf = await readBytes(pdfFile);
      margins = DEFAULT_MARGINS;
    } else {
      if (!head && !foot) throw new Error("Choose a header image, a footer image, or both.");
      const isPng = (f: File) => f.type === "image/png" || /\.png$/i.test(f.name);
      const r = await letterheadFromImages(head ? await readBytes(head) : null, foot ? await readBytes(foot) : null, !!head && isPng(head), !!foot && isPng(foot));
      pdf = r.pdf; margins = r.margins;
    }
    let size;
    try { size = (await pdfPageSize(pdf)).size; } catch { throw new Error("That file couldn't be read as a PDF."); }
    const lh = await store.addLetterhead({ label, sourceType: mode, pdf, page: size, margins, makeActive: true });
    setPdfFile(null); setHead(null); setFoot(null); setLabel("");
    onAdded(lh.id);
  }, "Letterhead added. Adjust the content area, then make a test PDF.");

  return (
    <section className="card">
      <h2 className="text-[15px] font-semibold">Add a new letterhead version</h2>
      <p className="mb-4 text-[13px] text-muted">Older documents keep the letterhead they were made with. If your letterhead is a Word file, open it in Word and choose File → Save as → PDF.</p>
      <div className="mb-4 inline-flex rounded-[10px] bg-[#ececf0] p-[3px]">
        {([["pdf", "PDF file"], ["images", "Header/footer images"]] as const).map(([m, l]) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-lg px-3 py-1.5 font-semibold ${mode === m ? "bg-white text-ink shadow-sm" : "text-muted"}`}>{l}</button>
        ))}
      </div>
      <div className="mb-3.5 max-w-sm"><Field label="Name for this version">{(id) => <input id={id} className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Letterhead Dec 2026" />}</Field></div>
      {mode === "pdf" ? (
        <div
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) setPdfFile(f); }}
          className={`block cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${over ? "border-accent bg-accent-soft" : "border-[#d3d3da] hover:border-accent hover:bg-accent-soft"}`}>
          <Upload className="mx-auto mb-1.5 size-7 text-muted" />
          <div><b>{pdfFile ? pdfFile.name : "Choose your letterhead PDF"}</b>{pdfFile ? null : <span className="text-muted"> or drop it here</span>}</div>
          <div className="text-xs text-muted">{pdfFile ? `${Math.round(pdfFile.size / 1024)} KB` : "A4 PDF, up to 15 MB. A 2-page PDF uses page 2 for continuation pages."}</div>
          <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)} />
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Header image (PNG/JPG)">{(id) => <input id={id} className="input" type="file" accept="image/png,image/jpeg" onChange={(e) => setHead(e.target.files?.[0] ?? null)} />}</Field>
          <Field label="Footer image (PNG/JPG)">{(id) => <input id={id} className="input" type="file" accept="image/png,image/jpeg" onChange={(e) => setFoot(e.target.files?.[0] ?? null)} />}</Field>
          <p className="text-xs text-muted sm:col-span-2"><ImageUp className="mr-1 inline size-3.5" />Images are placed full-width at the top and bottom of an A4 page. Use images at least 2000 px wide for sharp print.</p>
        </div>
      )}
      <div className="mt-4.5 flex justify-end border-t border-line pt-4">
        <Button variant="primary" loading={busy === "add"} busyText="Uploading…" disabled={mode === "pdf" ? !pdfFile : !head && !foot} onClick={submit}>Add letterhead</Button>
      </div>
    </section>
  );
}
