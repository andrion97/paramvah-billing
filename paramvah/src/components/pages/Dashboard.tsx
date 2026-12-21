"use client";
import { Check, Download, ExternalLink, FilePen, FileText, IndianRupee, ReceiptText, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dmy, fyOf, todayIso } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import type { Checklist, DocRecord, DraftRecord, Payment } from "@/lib/store/types";
import { DocDetails } from "../history/DocDetails";
import { balanceOf, daysLate, isLive, isOverdue, StatusPill } from "../history/status";
import { downloadBytes, getOrMakePdf, pdfName } from "../docs/pdfActions";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { Button, EmptyState, Pill, Skeleton, useAction } from "../ui/controls";


export function Dashboard() {
  const { store, settings, allowed } = useStore();
  const { busy, run } = useAction();
  const [check, setCheck] = useState<Checklist | null>(null);
  const [docs, setDocs] = useState<DocRecord[] | null>(null);
  const [drafts, setDrafts] = useState<DraftRecord[] | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [open, setOpen] = useState<DocRecord | null>(null);

  const load = useCallback(() => {
    store.checklist().then(setCheck).catch(() => setCheck(null));
    store.listDocuments({ limit: 500 }).then(setDocs).catch(() => setDocs([]));
    store.listDrafts().then(setDrafts).catch(() => setDrafts([]));
    store.listPayments().then(setPayments).catch(() => setPayments([]));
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
    if (!docs || !payments) return null;
    const today = todayIso();
    const fyNow = fyOf(today);
    const inv = docs.filter((d) => d.docType === "invoice" && isLive(d));
    const invFy = inv.filter((d) => d.fy === fyNow.short);
    // Net of credit notes issued this year
    const cns = docs.filter((d) => d.docType === "credit_note" && isLive(d));
    const invoiced = invFy.reduce((a, d) => a + d.grandTotal, 0) - cns.filter((d) => d.fy === fyNow.short).reduce((a, d) => a + d.grandTotal, 0);
    const fyStart = `${fyNow.start}-04-01`;
    const received = payments.filter((p) => p.date >= fyStart).reduce((a, p) => a + p.amount, 0);
    const unpaid = inv.filter((d) => balanceOf(d) > 0).sort((a, b) => (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date));
    const overdue = unpaid.filter((d) => isOverdue(d, today));
    const quotes = docs.filter((d) => d.docType === "quotation" && ["issued", "sent", "accepted"].includes(d.status));
    // last 6 months, invoiced (live invoices) and received
    const months: { key: string; label: string; invoiced: number; received: number }[] = [];
    const [y, m] = today.split("-").map(Number);
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(Date.UTC(y, m - 1 - i, 1));
      const key = dt.toISOString().slice(0, 7);
      months.push({ key, label: dt.toLocaleString("en-IN", { month: "short", timeZone: "UTC" }), invoiced: 0, received: 0 });
    }
    for (const d of inv) { const mo = months.find((x) => x.key === d.date.slice(0, 7)); if (mo) mo.invoiced += d.grandTotal; }
    for (const d of cns) { const mo = months.find((x) => x.key === d.date.slice(0, 7)); if (mo) mo.invoiced = Math.max(0, mo.invoiced - d.grandTotal); }
    for (const p of payments) { const mo = months.find((x) => x.key === p.date.slice(0, 7)); if (mo) mo.received += p.amount; }
    return {
      fy: fyNow.short, invoiced, invCount: invFy.length, received, unpaid, overdue, quotes, months,
      outstanding: unpaid.reduce((a, d) => a + balanceOf(d), 0), overdueAmt: overdue.reduce((a, d) => a + balanceOf(d), 0),
    };
  }, [docs, payments]);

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
          {allowed("issueInvoice") ? <Link href={`${base}/invoices/new`} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 font-semibold text-white hover:brightness-110"><ReceiptText className="size-4" />New invoice</Link> : null}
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
              [`Invoiced in FY ${stats.fy}`, formatINR(stats.invoiced), `${stats.invCount} invoice${stats.invCount === 1 ? "" : "s"}, net of credit notes`, `${base}/history?type=invoice`],
              [`Received in FY ${stats.fy}`, formatINR(stats.received), (() => { const n = payments?.filter((p) => p.date >= `20${stats.fy.slice(0, 2)}-04-01`).length ?? 0; return `${n} payment${n === 1 ? "" : "s"}`; })(), null],
              ["Outstanding", formatINR(stats.outstanding), `${stats.unpaid.length} unpaid invoice${stats.unpaid.length === 1 ? "" : "s"}`, `${base}/history?status=unpaid`],
              ["Overdue", formatINR(stats.overdueAmt), stats.overdue.length ? `${stats.overdue.length} past due date` : "Nothing overdue", `${base}/history?status=overdue`],
            ] as const).map(([k, v, h, href]) => {
              const body = <><div className="text-[12.5px] font-medium text-muted">{k}</div><div className={`mt-1 truncate text-2xl font-bold tracking-tight ${k === "Overdue" && stats.overdue.length ? "text-[#b3261e]" : ""}`}>{v}</div><div className="text-xs text-muted">{h}</div></>;
              return href ? <Link key={k} href={href} className="card block transition hover:border-[#cfcfd6] hover:shadow-md">{body}</Link> : <div key={k} className="card">{body}</div>;
            })}
          </div>

          {stats ? <MonthlyChart months={stats.months} /> : null}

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
                    <div key={d.id} role="button" tabIndex={0} onClick={() => setOpen(d)} onKeyDown={(e) => { if (e.key === "Enter") setOpen(d); }}
                      className="flex cursor-pointer items-center gap-3 border-t border-line bg-white px-3.5 py-2.5 first:border-t-0 hover:bg-[#fafafb]">
                      <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${d.docType === "invoice" ? "bg-accent-soft text-accent" : "bg-[#eef3fb] text-[#24406b]"}`}>{d.docType === "invoice" ? <ReceiptText className="size-4" /> : <FileText className="size-4" />}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 font-semibold">{d.docNo} <StatusPill d={d} /></div>
                        <div className="truncate text-[12.5px] text-muted">{d.customerName} · {dmy(d.date)}</div>
                      </div>
                      <div className="text-right font-semibold tabular-nums">{formatINR(d.grandTotal)}</div>
                      <span onClick={(e) => e.stopPropagation()}><Button size="sm" variant="ghost" aria-label={`Download ${d.docNo}`} title={d.pdfPath ? "Download PDF" : "Make PDF"} loading={busy === `pdf-${d.id}`} onClick={() => openPdf(d)}>
                        {d.pdfPath ? <Download className="size-4" /> : <><ExternalLink className="size-4" /><span className="text-xs">Make PDF</span></>}
                      </Button></span>
                    </div>
                  ))}
                </div>
              )}
              {docs && docs.length ? <Link href={`${base}/history`} className="mt-3 inline-block text-[13px] font-semibold text-accent">See all in History →</Link> : null}
            </section>
            <section className="card">
              <h2 className="mb-3 text-[15px] font-semibold">Unpaid invoices</h2>
              {!stats ? <div className="space-y-2"><Skeleton /><Skeleton /></div> : !stats.unpaid.length ? (
                <EmptyState icon={<IndianRupee />} title="All clear">Invoices awaiting payment appear here, oldest first.</EmptyState>
              ) : (
                <div className="overflow-hidden rounded-lg border border-line">
                  {stats.unpaid.slice(0, 8).map((d) => {
                    const late = isOverdue(d) ? daysLate(d) : 0;
                    return (
                      <div key={d.id} role="button" tabIndex={0} onClick={() => setOpen(d)} onKeyDown={(e) => { if (e.key === "Enter") setOpen(d); }}
                        className="flex cursor-pointer items-center gap-3 border-t border-line bg-white px-3.5 py-2.5 first:border-t-0 hover:bg-[#fafafb]">
                        <div className="min-w-0 flex-1"><div className="font-semibold">{d.docNo}</div><div className="truncate text-[12.5px] text-muted">{d.customerName}{d.dueDate ? ` · due ${dmy(d.dueDate)}` : ""}</div></div>
                        {late > 0 ? <Pill tone="warn">{late} day{late === 1 ? "" : "s"} late</Pill> : <Pill>Not due</Pill>}
                        <div className="w-28 text-right font-semibold tabular-nums">{formatINR(balanceOf(d))}</div>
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
      {open ? <DocDetails key={open.id} doc={open} all={docs ?? []} onClose={() => setOpen(null)} onChanged={load} /> : null}
    </>
  );
}

/** Invoiced per month for the last six months (one series, so no legend). Hover a bar for invoiced and received. */
function MonthlyChart({ months }: { months: { key: string; label: string; invoiced: number; received: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...months.map((m) => m.invoiced));
  const lakh = (n: number) => (n >= 100000 ? `₹${(n / 100000).toFixed(n >= 1000000 ? 0 : 1)}L` : n >= 1000 ? `₹${Math.round(n / 1000)}k` : `₹${Math.round(n)}`);
  const peak = months.reduce((a, m, i) => (m.invoiced > months[a].invoiced ? i : a), 0);
  return (
    <section className="card">
      <div className="mb-3 flex items-baseline gap-2"><h2 className="text-[15px] font-semibold">Invoiced per month</h2><span className="text-[12.5px] text-muted">last 6 months · hover a bar for details</span></div>
      <div className="relative flex h-44 items-end gap-3 border-b border-line px-1" role="img" aria-label="Bar chart of amounts invoiced in each of the last six months">
        {months.map((m, i) => (
          <div key={m.key} className="relative flex h-full flex-1 flex-col items-center justify-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}>
            {i === peak && m.invoiced > 0 && hover === null ? <span className="mb-1 text-[11px] font-semibold text-ink tabular-nums">{lakh(m.invoiced)}</span> : null}
            <div className={`w-full max-w-14 rounded-t-[4px] transition ${hover === i ? "opacity-100" : "opacity-85"}`}
              style={{ height: `${Math.max(m.invoiced ? 2 : 0, (m.invoiced / max) * 85)}%`, background: "var(--accent)" }} />
            {hover === i ? (
              <div className="pointer-events-none absolute bottom-full z-10 mb-1 w-max rounded-lg bg-[#1d1d21] px-2.5 py-1.5 text-[12px] text-white shadow-lg">
                <b>{m.label}</b><br />Invoiced {formatINR(m.invoiced)}<br />Received {formatINR(m.received)}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-3 px-1">{months.map((m) => <span key={m.key} className="flex-1 text-center text-[12px] text-muted">{m.label}</span>)}</div>
      <table className="sr-only"><caption>Invoiced and received per month</caption><thead><tr><th>Month</th><th>Invoiced</th><th>Received</th></tr></thead>
        <tbody>{months.map((m) => <tr key={m.key}><td>{m.label}</td><td>{formatINR(m.invoiced)}</td><td>{formatINR(m.received)}</td></tr>)}</tbody></table>
    </section>
  );
}
