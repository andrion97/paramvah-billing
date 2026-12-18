"use client";
import { Check, Download, ExternalLink, FilePen, FileText, IndianRupee, ReceiptText, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dmy, fyOf, todayIso } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import type { Checklist, DocRecord, DraftRecord } from "@/lib/store/types";
import { downloadBytes, getOrMakePdf, pdfName } from "../docs/pdfActions";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { Button, EmptyState, Pill, Skeleton, useAction } from "../ui/controls";

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

export function Dashboard() {
  const { store, settings } = useStore();
  const { busy, run } = useAction();
  const [check, setCheck] = useState<Checklist | null>(null);
  const [docs, setDocs] = useState<DocRecord[] | null>(null);
  const [drafts, setDrafts] = useState<DraftRecord[] | null>(null);

  const load = useCallback(() => {
    store.checklist().then(setCheck).catch(() => setCheck(null));
    store.listDocuments({ limit: 500 }).then(setDocs).catch(() => setDocs([]));
    store.listDrafts().then(setDrafts).catch(() => setDrafts([]));
  }, [store]);
  useEffect(() => { load(); }, [load, settings]);

  const base = store.basePath;
  const steps = check ? [
    { done: check.business, t: "Check your business details", d: "Name, address, GSTIN and signatory.", tab: "business" },
    { done: check.bank, t: "Add bank details", d: "Printed on invoices so customers can pay you.", tab: "bank" },
    { done: check.letterhead, t: "Add your letterhead", d: "Upload your letterhead as a PDF.", tab: "letterhead" },
    { done: check.tested, t: "Make a test PDF", d: "Check margins, page breaks and long tables.", tab: "letterhead" },
  ] : [];
  const done = steps.filter((s) => s.done).length;

  const stats = useMemo(() => {
    if (!docs) return null;
    const fy = fyOf(todayIso()).short;
    const live = (d: DocRecord) => d.status !== "cancelled" && d.status !== "superseded";
    const inv = docs.filter((d) => d.docType === "invoice" && d.fy === fy && live(d));
    const invoiced = inv.reduce((a, d) => a + d.grandTotal, 0);
    const received = inv.reduce((a, d) => a + d.paid, 0);
    const quotes = docs.filter((d) => d.docType === "quotation" && d.fy === fy && (d.status === "issued" || d.status === "sent"));
    const unpaid = docs.filter((d) => d.docType === "invoice" && live(d) && d.grandTotal - d.paid > 0.005).sort((a, b) => a.date.localeCompare(b.date));
    return { fy, invoiced, received, outstanding: invoiced - received, invCount: inv.length, quotes, unpaid };
  }, [docs]);

  const openPdf = (d: DocRecord) => run(`pdf-${d.id}`, async () => {
    const { bytes, doc } = await getOrMakePdf(store, d);
    downloadBytes(bytes, pdfName(doc));
    if (!d.pdfPath) load();
  });

  return (
    <>
      <PageHeader title="Dashboard" sub={settings ? settings.business.tradeName || settings.business.legalName : undefined}
        actions={<>
          <Link href={`${base}/quotations/new`} className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2 font-semibold hover:bg-[#fafafb]"><FileText className="size-4" /><span className="hidden sm:inline">New quotation</span></Link>
          <Link href={`${base}/invoices/new`} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 font-semibold text-white hover:brightness-110"><ReceiptText className="size-4" />New invoice</Link>
        </>} />
      <PageBody>
        <div className="space-y-4">
          {store.mode === "demo" ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#f0d9a8] bg-[#fff8e8] px-4 py-3 text-[13px] text-[#6b4500]">
              <b>You&apos;re in demo mode.</b> Everything you do stays in this browser. The business shown is fictional.
              <span className="flex-1" />
              <button className="font-semibold underline" onClick={async () => { await store.reset?.(); location.reload(); }}>Reset demo</button>
            </div>
          ) : null}

          {!check ? null : done < steps.length ? (
            <section className="card">
              <h2 className="text-[15px] font-semibold">Finish setting up</h2>
              <p className="text-[13px] text-muted">{done} of {steps.length} done</p>
              <div className="my-3.5 h-1.5 overflow-hidden rounded-full bg-[#ececf0]"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
              {steps.map((s) => (
                <div key={s.t} className="flex items-start gap-3 border-t border-line py-3 first:border-t-0">
                  <div className={`mt-0.5 grid size-5.5 shrink-0 place-items-center rounded-full border-2 ${s.done ? "border-[#1f8a4c] bg-[#1f8a4c] text-white" : "border-[#cfcfd6]"}`}>{s.done ? <Check className="size-3.5" strokeWidth={3} /> : null}</div>
                  <div className="flex-1"><b>{s.t}</b><div className="text-[12.5px] text-muted">{s.d}</div></div>
                  {s.done ? <Pill tone="ok">Done</Pill> : <Link href={`${base}/settings#${s.tab}`} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[13px] font-semibold hover:bg-[#fafafb]">Open</Link>}
                </div>
              ))}
            </section>
          ) : null}

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {!stats ? [0, 1, 2, 3].map((i) => <div key={i} className="card space-y-2"><Skeleton className="w-24" /><Skeleton className="h-7! w-32" /></div>) : ([
              [`Invoiced in FY ${stats.fy}`, formatINR(stats.invoiced), `${stats.invCount} invoice${stats.invCount === 1 ? "" : "s"}`],
              ["Received", formatINR(stats.received), "Payment tracking arrives in Phase 4"],
              ["Outstanding", formatINR(stats.outstanding), `${stats.unpaid.length} unpaid`],
              ["Open quotations", String(stats.quotes.length), formatINR(stats.quotes.reduce((a, d) => a + d.grandTotal, 0))],
            ] as const).map(([k, v, h]) => (
              <div key={k} className="card"><div className="text-[12.5px] font-medium text-muted">{k}</div><div className="mt-1 truncate text-2xl font-bold tracking-tight">{v}</div><div className="text-xs text-muted">{h}</div></div>
            ))}
          </div>

          {drafts && drafts.length ? (
            <section className="card">
              <h2 className="mb-3 text-[15px] font-semibold">Drafts <span className="font-normal text-muted">· not issued yet</span></h2>
              <div className="overflow-hidden rounded-lg border border-line">
                {drafts.slice(0, 6).map((d) => (
                  <div key={d.id} className="flex items-center gap-3 border-t border-line bg-white px-3.5 py-2.5 first:border-t-0">
                    <FilePen className="size-4 shrink-0 text-muted" />
                    <div className="min-w-0 flex-1"><b className="capitalize">{d.docType}</b> <span className="text-muted">· {d.data.billTo.name || "No customer yet"} · {d.data.rows.length} row{d.data.rows.length === 1 ? "" : "s"} · edited {dmy(d.updatedAt)}</span></div>
                    <Link href={`${base}/${d.docType}s/new?draft=${d.id}`} className="rounded-lg border border-line px-2.5 py-1.5 text-[13px] font-semibold hover:bg-[#fafafb]">Continue</Link>
                    <Button size="sm" variant="ghost" aria-label="Delete draft" loading={busy === `del-${d.id}`} onClick={() => run(`del-${d.id}`, async () => { await store.deleteDraft(d.id); load(); }, "Draft deleted")}><Trash2 className="size-4" /></Button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card">
              <h2 className="mb-3 text-[15px] font-semibold">Recent documents</h2>
              {!docs ? <div className="space-y-2"><Skeleton /><Skeleton /><Skeleton /></div> : !docs.length ? (
                <EmptyState icon={<FileText />} title="No documents yet" action={<Link href={`${base}/quotations/new`} className="inline-flex rounded-lg bg-accent px-3.5 py-2 font-semibold text-white">Make your first quotation</Link>}>
                  Quotations and invoices you issue appear here, with their PDFs.
                </EmptyState>
              ) : (
                <div className="overflow-hidden rounded-lg border border-line">
                  {docs.slice(0, 8).map((d) => (
                    <div key={d.id} className="flex items-center gap-3 border-t border-line bg-white px-3.5 py-2.5 first:border-t-0">
                      <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${d.docType === "invoice" ? "bg-accent-soft text-accent" : "bg-[#eef3fb] text-[#24406b]"}`}>{d.docType === "invoice" ? <ReceiptText className="size-4" /> : <FileText className="size-4" />}</div>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">{d.docNo} {d.status === "cancelled" ? <Pill tone="warn">Cancelled</Pill> : null}</div>
                        <div className="truncate text-[12.5px] text-muted">{d.customerName} · {dmy(d.date)}</div>
                      </div>
                      <div className="text-right font-semibold tabular-nums">{formatINR(d.grandTotal)}</div>
                      <Button size="sm" variant="ghost" aria-label={`Download ${d.docNo}`} title={d.pdfPath ? "Download PDF" : "Make PDF"} loading={busy === `pdf-${d.id}`} onClick={() => openPdf(d)}>
                        {d.pdfPath ? <Download className="size-4" /> : <><ExternalLink className="size-4" /><span className="text-xs">Make PDF</span></>}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {docs && docs.length > 8 ? <p className="mt-2 text-xs text-muted">Full search and filters arrive with History in Phase 4.</p> : null}
            </section>
            <section className="card">
              <h2 className="mb-3 text-[15px] font-semibold">Unpaid invoices</h2>
              {!stats ? <div className="space-y-2"><Skeleton /><Skeleton /></div> : !stats.unpaid.length ? (
                <EmptyState icon={<IndianRupee />} title="All clear">Invoices awaiting payment appear here, oldest first.</EmptyState>
              ) : (
                <div className="overflow-hidden rounded-lg border border-line">
                  {stats.unpaid.slice(0, 8).map((d) => {
                    const age = daysBetween(d.date, todayIso());
                    return (
                      <div key={d.id} className="flex items-center gap-3 border-t border-line bg-white px-3.5 py-2.5 first:border-t-0">
                        <div className="min-w-0 flex-1"><div className="font-semibold">{d.docNo}</div><div className="truncate text-[12.5px] text-muted">{d.customerName}</div></div>
                        <Pill tone={age > 30 ? "warn" : "neutral"}>{age <= 0 ? "Today" : `${age} day${age === 1 ? "" : "s"}`}</Pill>
                        <div className="w-28 text-right font-semibold tabular-nums">{formatINR(d.grandTotal - d.paid)}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
          {store.mode === "live" ? (
            <p className="text-xs text-muted">Data is stored in your Supabase project. <a className="inline-flex items-center gap-1 underline" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Open Supabase <ExternalLink className="size-3" /></a></p>
          ) : null}
        </div>
      </PageBody>
    </>
  );
}
