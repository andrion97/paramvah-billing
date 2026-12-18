"use client";
import { Check, ExternalLink, FileText, IndianRupee, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { EmptyState, Pill, Skeleton } from "../ui/controls";
import type { Checklist } from "@/lib/store/types";

export function Dashboard() {
  const { store, settings } = useStore();
  const [check, setCheck] = useState<Checklist | null>(null);
  useEffect(() => { store.checklist().then(setCheck).catch(() => setCheck(null)); }, [store, settings]);

  const base = store.basePath;
  const steps = check ? [
    { done: check.business, t: "Check your business details", d: "Name, address, GSTIN and signatory.", tab: "business" },
    { done: check.bank, t: "Add bank details", d: "Printed on invoices so customers can pay you.", tab: "bank" },
    { done: check.letterhead, t: "Add your letterhead", d: "Upload your letterhead as a PDF.", tab: "letterhead" },
    { done: check.tested, t: "Make a test PDF", d: "Check margins, page breaks and long tables.", tab: "letterhead" },
  ] : [];
  const done = steps.filter((s) => s.done).length;

  return (
    <>
      <PageHeader title="Dashboard" sub={settings ? settings.business.tradeName || settings.business.legalName : undefined} />
      <PageBody>
        <div className="space-y-4">
          {store.mode === "demo" ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#f0d9a8] bg-[#fff8e8] px-4 py-3 text-[13px] text-[#6b4500]">
              <b>You&apos;re in demo mode.</b> Everything you do stays in this browser. The business shown is fictional.
              <span className="flex-1" />
              <button className="font-semibold underline" onClick={async () => { await store.reset?.(); location.reload(); }}>Reset demo</button>
            </div>
          ) : null}

          {!check ? (
            <div className="card space-y-3"><Skeleton className="w-40" /><Skeleton className="w-full" /><Skeleton className="w-2/3" /></div>
          ) : done < steps.length ? (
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

          <div className="flex flex-wrap gap-2.5">
            <Link href={`${base}/quotations/new`} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 font-semibold text-white hover:brightness-110"><FileText className="size-4" />New quotation</Link>
            <Link href={`${base}/invoices/new`} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 font-semibold text-white hover:brightness-110"><ReceiptText className="size-4" />New invoice</Link>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[["Invoiced this FY", "₹0.00", "No invoices yet"], ["Received", "₹0.00", "No payments yet"], ["Outstanding", "₹0.00", "Nothing unpaid"], ["Open quotations", "0", "None sent yet"]].map(([k, v, h]) => (
              <div key={k} className="card"><div className="text-[12.5px] font-medium text-muted">{k}</div><div className="mt-1 text-2xl font-bold tracking-tight">{v}</div><div className="text-xs text-muted">{h}</div></div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card"><h2 className="text-[15px] font-semibold">Recent documents</h2>
              <EmptyState icon={<FileText />} title="No documents yet">Quotations and invoices you create will appear here. Creating documents arrives in Phase 2.</EmptyState></section>
            <section className="card"><h2 className="text-[15px] font-semibold">Unpaid invoices</h2>
              <EmptyState icon={<IndianRupee />} title="All clear">Invoices awaiting payment will be listed here with how many days they&apos;re overdue.</EmptyState></section>
          </div>
          {store.mode === "live" ? (
            <p className="text-xs text-muted">Data is stored in your Supabase project. <a className="inline-flex items-center gap-1 underline" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Open Supabase <ExternalLink className="size-3" /></a></p>
          ) : null}
        </div>
      </PageBody>
    </>
  );
}
