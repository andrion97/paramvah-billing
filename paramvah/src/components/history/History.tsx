"use client";
import { Download, FileMinus, FileText, Filter, Printer, ReceiptText, Search, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dmy } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import type { DocRecord } from "@/lib/store/types";
import { downloadBytes, getOrMakePdf, openPrintTab, pdfName, printBytes } from "../docs/pdfActions";
import { DateInput } from "../editor/DateInput";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { Button, EmptyState, Skeleton, useAction } from "../ui/controls";
import { DocDetails } from "./DocDetails";
import { balanceOf, isLive, isOverdue, StatusPill } from "./status";

const STATUS_FILTERS: [string, string, (d: DocRecord) => boolean][] = [
  ["all", "Any status", () => true],
  ["unpaid", "Unpaid invoices", (d) => d.docType === "invoice" && isLive(d) && balanceOf(d) > 0],
  ["overdue", "Overdue", (d) => isOverdue(d)],
  ["paid", "Paid", (d) => d.status === "paid"],
  ["credited", "Credited invoices", (d) => d.docType === "invoice" && (d.credited ?? 0) > 0],
  ["open", "Open quotations", (d) => d.docType === "quotation" && ["issued", "sent", "accepted"].includes(d.status)],
  ["converted", "Invoiced quotations", (d) => d.status === "converted"],
  ["cancelled", "Cancelled", (d) => d.status === "cancelled"],
  ["superseded", "Replaced", (d) => d.status === "superseded"],
];
const PAGE = 60;

export function HistoryPage() {
  const { store, allowed } = useStore();
  const { busy, run } = useAction();
  const [docs, setDocs] = useState<DocRecord[] | null>(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | "quotation" | "invoice" | "credit_note">("all");
  const [status, setStatus] = useState("all");
  const [fy, setFy] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<DocRecord | null>(null);

  const load = useCallback(() => store.listDocuments({ limit: 5000 }).then(setDocs).catch(() => setDocs([])), [store]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    // deep links from the dashboard, e.g. /history?status=overdue
    const p = new URLSearchParams(window.location.search);
    const st = p.get("status"), ty = p.get("type");
    const t = setTimeout(() => {
      if (st && STATUS_FILTERS.some((f) => f[0] === st)) setStatus(st);
      if (ty === "quotation" || ty === "invoice" || ty === "credit_note") setType(ty);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const years = useMemo(() => [...new Set((docs ?? []).map((d) => d.fy))].sort().reverse(), [docs]);
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    const pred = STATUS_FILTERS.find((f) => f[0] === status)![2];
    return (docs ?? []).filter((d) =>
      (type === "all" || d.docType === type) && pred(d) && (fy === "all" || d.fy === fy) &&
      (!from || d.date >= from) && (!to || d.date <= to) &&
      (!t || d.docNo.toLowerCase().includes(t) || d.customerName.toLowerCase().includes(t) || String(d.grandTotal).includes(t)));
  }, [docs, q, type, status, fy, from, to]);
  const sums = useMemo(() => {
    const live = filtered.filter(isLive);
    return { invoiced: live.filter((d) => d.docType === "invoice").reduce((a, d) => a + d.grandTotal, 0),
      quoted: live.filter((d) => d.docType === "quotation").reduce((a, d) => a + d.grandTotal, 0),
      credited: live.filter((d) => d.docType === "credit_note").reduce((a, d) => a + d.grandTotal, 0),
      paid: live.filter((d) => d.docType === "invoice").reduce((a, d) => a + d.paid, 0),
      balance: live.filter((d) => d.docType === "invoice").reduce((a, d) => a + balanceOf(d), 0) };
  }, [filtered]);
  const anyFilter = q || type !== "all" || status !== "all" || fy !== "all" || from || to;
  const clear = () => { setQ(""); setType("all"); setStatus("all"); setFy("all"); setFrom(""); setTo(""); setShown(PAGE); };
  const pr = (d: DocRecord) => {
    const tab = openPrintTab();
    void run(`pr-${d.id}`, async () => { const r = await getOrMakePdf(store, d); printBytes(r.bytes, tab); if (!d.pdfPath) void load(); })
      .then((ok) => { if (ok === undefined) tab?.close(); });
  };
  const dl = (d: DocRecord) => run(`dl-${d.id}`, async () => { const r = await getOrMakePdf(store, d); downloadBytes(r.bytes, pdfName(d)); if (!d.pdfPath) void load(); });

  return (
    <>
      <PageHeader title="History" sub={docs ? `${docs.length} document${docs.length === 1 ? "" : "s"}` : undefined}
        actions={<>
          <Link href={`${store.basePath}/quotations/new`} className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2 font-semibold hover:bg-[#fafafb]"><FileText className="size-4" /><span className="hidden sm:inline">New quotation</span></Link>
          {allowed("issueInvoice") ? <Link href={`${store.basePath}/invoices/new`} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 font-semibold text-white hover:brightness-110"><ReceiptText className="size-4" />New invoice</Link> : null}
        </>} />
      <PageBody>
        <div className="card mb-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="relative min-w-56 flex-[2]">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input className="input pl-9!" placeholder="Number, customer or amount" aria-label="Search documents" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} />
            </label>
            <div className="inline-flex rounded-[10px] bg-[#ececf0] p-[3px]">
              {([["all", "All"], ["quotation", "Quotations"], ["invoice", "Invoices"], ["credit_note", "Credit notes"]] as const).map(([v, l]) => (
                <button key={v} type="button" onClick={() => { setType(v); setShown(PAGE); }} className={`rounded-lg px-3 py-1.5 font-semibold ${type === v ? "bg-white text-ink shadow-sm" : "text-muted"}`}>{l}</button>
              ))}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <label><span className="label">Status</span>
              <select className="input mt-1" value={status} onChange={(e) => { setStatus(e.target.value); setShown(PAGE); }}>{STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label><span className="label">Financial year</span>
              <select className="input mt-1" value={fy} onChange={(e) => { setFy(e.target.value); setShown(PAGE); }}>
                <option value="all">All years</option>{years.map((y) => <option key={y} value={y}>FY 20{y.replace("-", "–")}</option>)}</select></label>
            <div><span className="label">From</span><div className="mt-1"><DateInput ariaLabel="From date" allowEmpty value={from} onChange={setFrom} /></div></div>
            <div><span className="label">To</span><div className="mt-1"><DateInput ariaLabel="To date" allowEmpty value={to} onChange={setTo} /></div></div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line pt-3 text-[13px]">
            <span className="text-muted"><Filter className="mr-1 inline size-3.5" />{filtered.length} shown</span>
            {type === "all" || type === "invoice" ? <span>Invoiced <b className="tabular-nums">{formatINR(sums.invoiced)}</b></span> : null}
            {(type === "all" || type === "credit_note") && sums.credited ? <span>Credit notes <b className="tabular-nums">{formatINR(sums.credited)}</b></span> : null}
            {type === "all" || type === "quotation" ? <span>Quoted <b className="tabular-nums">{formatINR(sums.quoted)}</b></span> : null}
            {type === "all" || type === "invoice" ? <><span>Received <b className="tabular-nums">{formatINR(sums.paid)}</b></span>
            <span>Balance <b className="tabular-nums text-accent">{formatINR(sums.balance)}</b></span></> : null}
            <span className="flex-1" />
            {anyFilter ? <button type="button" onClick={clear} className="inline-flex items-center gap-1 font-semibold text-accent"><X className="size-3.5" />Clear filters</button> : null}
          </div>
          <p className="mt-1 text-[11.5px] text-muted">Totals leave out cancelled and replaced documents.</p>
        </div>

        <div className="card p-0">
          {!docs ? <div className="space-y-3 p-5"><Skeleton /><Skeleton /><Skeleton /><Skeleton className="w-2/3" /></div>
            : !docs.length ? (
              <EmptyState icon={<FileText />} title="No documents yet" action={<Link href={`${store.basePath}/quotations/new`} className="inline-flex rounded-lg bg-accent px-3.5 py-2 font-semibold text-white">Make your first quotation</Link>}>
                Every quotation and invoice you issue is listed here with its PDF, payments and status.
              </EmptyState>
            ) : !filtered.length ? (
              <EmptyState icon={<Search />} title="Nothing matches" action={<Button onClick={clear}>Clear filters</Button>}>Try a different search or fewer filters.</EmptyState>
            ) : (
              <>
                <div className="hidden grid-cols-[150px_96px_1fr_100px_130px_120px_80px] gap-3 border-b border-line bg-[#f6f6f8] px-5 py-2.5 text-xs font-semibold text-muted lg:grid">
                  <span>Number</span><span>Date</span><span>Customer</span><span>Status</span><span className="text-right">Total</span><span className="text-right">Balance</span><span />
                </div>
                {filtered.slice(0, shown).map((d) => (
                  <div key={d.id} role="button" tabIndex={0} onClick={() => setOpen(d)} onKeyDown={(e) => { if (e.key === "Enter") setOpen(d); }}
                    className={`grid cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 border-t border-line px-5 py-3 first:border-t-0 hover:bg-[#fafafb] lg:grid-cols-[150px_96px_1fr_100px_130px_120px_80px] ${!isLive(d) ? "text-muted" : ""}`}>
                    <div className="flex items-center gap-2 font-semibold">
                      {d.docType === "invoice" ? <ReceiptText className="size-4 shrink-0 text-accent" /> : d.docType === "credit_note" ? <FileMinus className="size-4 shrink-0 text-[#a86400]" /> : <FileText className="size-4 shrink-0 text-[#24406b]" />}
                      <span className={d.status === "cancelled" ? "line-through" : ""}>{d.docNo}</span>
                    </div>
                    <span className="text-right text-[13px] tabular-nums lg:text-left">{dmy(d.date)}</span>
                    <span className="truncate text-[13px] lg:text-sm">{d.customerName}</span>
                    <span className="justify-self-end lg:justify-self-start"><StatusPill d={d} /></span>
                    <span className="hidden text-right font-semibold tabular-nums lg:block">{d.docType === "credit_note" ? "− " : ""}{formatINR(d.grandTotal)}</span>
                    <span className="text-right text-[13px] tabular-nums lg:text-sm">
                      <span className="font-semibold lg:hidden">{d.docType === "credit_note" ? "− " : ""}{formatINR(d.grandTotal)}</span>
                      <span className="hidden lg:inline">{d.docType === "invoice" && isLive(d) ? formatINR(balanceOf(d)) : "—"}</span>
                    </span>
                    <span className="hidden justify-self-end lg:flex" onClick={(e) => e.stopPropagation()}>
                      <Button size="sm" variant="ghost" aria-label={`Print ${d.docNo}`} title="Print" loading={busy === `pr-${d.id}`} onClick={() => pr(d)}><Printer className="size-4" /></Button>
                      <Button size="sm" variant="ghost" aria-label={`Download ${d.docNo}`} title="Download PDF" loading={busy === `dl-${d.id}`} onClick={() => dl(d)}><Download className="size-4" /></Button>
                    </span>
                  </div>
                ))}
                {filtered.length > shown ? (
                  <div className="border-t border-line p-3 text-center"><Button onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, filtered.length - shown)} more</Button></div>
                ) : null}
              </>
            )}
        </div>
      </PageBody>
      {open ? <DocDetails key={open.id} doc={open} all={docs ?? []} onClose={() => setOpen(null)} onChanged={() => void load()} /> : null}
    </>
  );
}
