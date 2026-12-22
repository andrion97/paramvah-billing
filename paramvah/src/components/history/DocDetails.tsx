"use client";
import { Ban, Copy, Download, Eye, FileMinus, FileText, IndianRupee, PenLine, Printer, ReceiptText, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { dmy } from "@/lib/dates";
import { draftFromDocument, type DraftMode } from "@/lib/document";
import { stateName } from "@/lib/gst";
import { formatINR } from "@/lib/money";
import type { DocRecord, Payment } from "@/lib/store/types";
import { downloadBytes, getOrMakePdf, pdfName, openPrintTab, printBytes } from "../docs/pdfActions";
import { ShareDialog } from "../docs/ShareDialog";
import { PdfPreview } from "../pdf/PdfPreview";
import { useStore } from "../StoreProvider";
import { Button, Field, Skeleton, useAction } from "../ui/controls";
import { Modal } from "../ui/modal";
import { PaymentForm } from "./PaymentForm";
import { DOC_LABEL } from "@/lib/numbering";
import { balanceOf, daysLate, isLive, isOverdue, refundDue, StatusPill } from "./status";

/** Everything about one issued document, with the actions allowed for its type and status. */
export function DocDetails({ doc: initial, all, onClose, onChanged }: {
  doc: DocRecord; all: DocRecord[]; onClose: () => void; onChanged: () => void;
}) {
  const { store, settings, allowed } = useStore();
  const router = useRouter();
  const { busy, run } = useAction();
  const [doc, setDoc] = useState<DocRecord>(initial);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [tab, setTab] = useState<"overview" | "pdf" | "payments">("overview");
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [sharing, setSharing] = useState(false);
  const [views, setViews] = useState<{ n: number; last: string | null }>({ n: 0, last: null });
  useEffect(() => {
    let cancelled = false;
    store.listShareLinks(initial.id).then((ls) => {
      if (cancelled) return;
      const last = ls.map((l) => l.lastViewedAt).filter(Boolean).sort().pop() ?? null;
      setViews({ n: ls.reduce((a, l) => a + l.views, 0), last });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [store, initial.id, sharing]);

  const refresh = useCallback(async () => {
    const full = await store.getDocument(initial.id);
    setDoc(full);
    if (full.docType === "invoice") setPayments(await store.listPayments(full.id));
  }, [store, initial.id]);
  useEffect(() => {
    let cancelled = false;
    Promise.all([store.getDocument(initial.id), initial.docType === "invoice" ? store.listPayments(initial.id) : Promise.resolve([] as Payment[])])
      .then(([d, p]) => { if (!cancelled) { setDoc(d); setPayments(p); } }).catch(() => {});
    return () => { cancelled = true; };
  }, [store, initial.id, initial.docType]);

  const changed = async () => { await refresh(); onChanged(); };
  const snap = doc.snapshot;
  const label = DOC_LABEL[doc.docType];
  const live = isLive(doc);
  const bal = balanceOf(doc);
  const find = (pred: (d: DocRecord) => boolean) => all.find(pred);
  const source = doc.sourceDocId ? find((d) => d.id === doc.sourceDocId) : undefined;
  const convertedTo = find((d) => d.sourceDocId === doc.id && d.docType === "invoice");
  const creditNotes = all.filter((d) => d.docType === "credit_note" && d.sourceDocId === doc.id);
  const room = Math.max(0, Math.round((doc.grandTotal - (doc.credited ?? 0)) * 100) / 100);
  const replaces = doc.revisionOf ? find((d) => d.id === doc.revisionOf) : undefined;
  const replacedBy = find((d) => d.revisionOf === doc.id);

  const showPdf = () => run("pdf", async () => { const r = await getOrMakePdf(store, doc); setPdf(r.bytes); setTab("pdf"); if (!doc.pdfPath) await changed(); });
  const download = () => run("dl", async () => { const r = await getOrMakePdf(store, doc); downloadBytes(r.bytes, pdfName(doc)); if (!doc.pdfPath) await changed(); });
  const print = () => {
    const tab = openPrintTab();
    void run("print", async () => { const r = await getOrMakePdf(store, doc); printBytes(r.bytes, tab); if (!doc.pdfPath) await changed(); })
      .then((ok) => { if (ok === undefined) tab?.close(); });
  };
  const makeDraft = (mode: DraftMode) => run(mode, async () => {
    if (!snap || !settings) throw new Error("This document's data hasn't loaded yet.");
    const type = mode === "convert" ? "invoice" : mode === "credit" ? "credit_note" : doc.docType;
    const layout = await store.getLayout(type);
    const draftId = await store.saveDraft(draftFromDocument(mode, snap, doc.id, doc.docNo, layout, settings));
    router.push(`${store.basePath}/${{ quotation: "quotations", invoice: "invoices", credit_note: "credit-notes" }[type]}/new?draft=${draftId}`);
  });

  const row = (k: React.ReactNode, v: React.ReactNode) => <div className="flex justify-between gap-4 border-t border-line py-2 first:border-t-0"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>;

  return (
    <>
      <Modal open onClose={onClose} wide title={`${label} ${doc.docNo}`}>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <StatusPill d={doc} />
          <span className="text-[13px] text-muted">{doc.customerName} · {dmy(doc.date)}</span>
          {views.n ? <span className="inline-flex items-center gap-1 rounded-full bg-[#eef3fb] px-2 py-0.5 text-[11.5px] font-semibold text-[#24406b]" title={views.last ? `Last opened ${new Date(views.last).toLocaleString("en-IN")}` : undefined}><Eye className="size-3.5" />Opened {views.n}×</span> : null}
          <span className="flex-1" />
          <b className="text-lg tabular-nums">{formatINR(doc.grandTotal)}</b>
        </div>

        {/* actions */}
        <div className="mb-4 flex flex-wrap gap-2">
          {live ? <Button size="sm" variant="primary" onClick={() => setSharing(true)}><Send className="size-4" />Send</Button> : null}
          <Button size="sm" onClick={download} loading={busy === "dl"}><Download className="size-4" />Download PDF</Button>
          <Button size="sm" onClick={print} loading={busy === "print"}><Printer className="size-4" />Print</Button>
          {doc.docType === "quotation" || (doc.docType === "invoice" && allowed("issueInvoice")) ? <Button size="sm" onClick={() => makeDraft("duplicate")} loading={busy === "duplicate"}><Copy className="size-4" />Duplicate</Button> : null}
          {doc.docType === "quotation" && live && doc.status !== "converted" && allowed("issueInvoice") ? (
            <Button size="sm" variant="primary" onClick={() => makeDraft("convert")} loading={busy === "convert"}><ReceiptText className="size-4" />Convert to invoice</Button>
          ) : null}
          {doc.docType === "invoice" && live && bal > 0 && allowed("payments") ? <Button size="sm" variant="primary" onClick={() => setPaying(true)}><IndianRupee className="size-4" />Record payment</Button> : null}
          {doc.docType === "invoice" && live && doc.paid === 0 && !doc.credited && allowed("revise") ? <Button size="sm" onClick={() => makeDraft("revise")} loading={busy === "revise"}><PenLine className="size-4" />Revise</Button> : null}
          {doc.docType === "invoice" && live && room > 0 && allowed("revise") ? <Button size="sm" onClick={() => makeDraft("credit")} loading={busy === "credit"}><FileMinus className="size-4" />Credit note</Button> : null}
          {live && doc.paid === 0 && !(doc.docType === "invoice" && doc.credited) && doc.status !== "converted" && allowed("cancel") ? <Button size="sm" variant="danger" onClick={() => setCancelling(true)}><Ban className="size-4" />Cancel</Button> : null}
        </div>
        {doc.docType === "quotation" && live && doc.status !== "converted" ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-muted">Quotation status:</span>
            {(["issued", "sent", "accepted", "rejected"] as const).map((s) => (
              <button key={s} type="button" disabled={busy !== null} onClick={() => run(`st-${s}`, async () => { await store.setQuotationStatus(doc.id, s); await changed(); }, "Status updated")}
                className={`rounded-full border px-2.5 py-1 font-semibold ${doc.status === s ? "border-accent bg-accent-soft text-accent" : "border-line hover:bg-[#fafafb]"}`}>
                {{ issued: "Open", sent: "Sent", accepted: "Accepted", rejected: "Rejected" }[s]}
              </button>
            ))}
          </div>
        ) : null}

        <div role="tablist" className="mb-3 flex gap-1 border-b border-line">
          {([["overview", "Overview"], ["pdf", "PDF"], ...(doc.docType === "invoice" ? [["payments", `Payments${payments?.length ? ` (${payments.length})` : ""}`]] : [])] as [typeof tab, string][]).map(([t, l]) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => (t === "pdf" && !pdf ? showPdf() : setTab(t))}
              className={`-mb-px border-b-2 px-3 py-2 font-semibold ${tab === t ? "border-accent" : "border-transparent text-muted"}`}>{l}{t === "pdf" && busy === "pdf" ? "…" : ""}</button>
          ))}
        </div>

        {tab === "overview" ? (
          !snap ? <div className="space-y-2"><Skeleton /><Skeleton /><Skeleton /></div> : (
            <div className="grid gap-5 text-[13.5px] md:grid-cols-2">
              <div>
                {row("Customer", <span><b>{snap.draft.billTo.name}</b>{snap.draft.billTo.gstin ? <><br /><span className="text-muted">GSTIN {snap.draft.billTo.gstin}</span></> : null}</span>)}
                {row("Date", dmy(doc.date))}
                {doc.dueDate ? row(doc.docType === "quotation" ? "Valid until" : "Due date", <span>{dmy(doc.dueDate)}{isOverdue(doc) ? <span className="ml-1.5 font-semibold text-[#b3261e]">{daysLate(doc)} days overdue</span> : null}</span>) : null}
                {row("Place of supply", `${snap.draft.placeOfSupply} – ${stateName(snap.draft.placeOfSupply)}`)}
                {row("GST", snap.computed.taxEnabled ? (snap.computed.mode === "IGST" ? "With GST · IGST" : "With GST · CGST + SGST") : "Without GST")}
                {row("Items", `${snap.computed.rows.length} row${snap.computed.rows.length === 1 ? "" : "s"}`)}
                {source ? row(doc.docType === "credit_note" ? "Against invoice" : "From quotation", source.docNo) : null}
                {doc.docType === "credit_note" && snap.draft.reason ? row("Reason", snap.draft.reason) : null}
                {creditNotes.length ? row("Credit notes", <span>{creditNotes.map((c) => <span key={c.id} className="block">{c.docNo} · {formatINR(c.grandTotal)}{c.status === "cancelled" ? " (cancelled)" : ""}</span>)}</span>) : null}
                {convertedTo ? row("Converted to", convertedTo.docNo) : null}
                {replaces ? row("Replaces", replaces.docNo) : null}
                {replacedBy ? row("Replaced by", replacedBy.docNo) : null}
                {doc.cancelReason ? row("Cancelled because", <span className="text-[#b3261e]">{doc.cancelReason}</span>) : null}
              </div>
              <div>
                {row(snap.computed.taxEnabled ? "Taxable value" : "Total", formatINR(doc.subtotal))}
                {snap.computed.taxEnabled ? row("GST", formatINR(doc.taxTotal)) : null}
                {snap.computed.roundOff ? row("Round off", formatINR(snap.computed.roundOff)) : null}
                {row(<b>{doc.docType === "credit_note" ? "Credit amount" : "Grand total"}</b>, <b>{formatINR(doc.grandTotal)}</b>)}
                {doc.docType === "invoice" ? <>
                  {doc.credited ? row("Credit notes", `− ${formatINR(doc.credited)}`) : null}
                  {row("Received", formatINR(doc.paid))}
                  {row(<b>Balance</b>, <b className={bal > 0 ? "text-accent" : "text-[#1f8a4c]"}>{formatINR(bal)}</b>)}
                  {refundDue(doc) > 0 ? row(<span className="text-[#a86400]">Refund or adjust</span>, <b className="text-[#a86400]">{formatINR(refundDue(doc))}</b>) : null}
                </> : null}
              </div>
            </div>
          )
        ) : tab === "pdf" ? (
          pdf ? <PdfPreview key={doc.id} bytes={pdf} fileName={pdfName(doc)} /> : <Skeleton className="h-64!" />
        ) : (
          !payments ? <Skeleton /> : !payments.length ? (
            <div className="py-8 text-center text-muted"><IndianRupee className="mx-auto mb-2 size-6" />No payments yet.{live && bal > 0 && allowed("payments") ? <div className="mt-3"><Button variant="primary" size="sm" onClick={() => setPaying(true)}>Record payment</Button></div> : null}</div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-line">
              {payments.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-3 border-t border-line px-3.5 py-2.5 first:border-t-0">
                  <div className="min-w-0 flex-1"><b className="tabular-nums">{formatINR(p.amount)}</b> <span className="text-muted">· {p.mode} · {dmy(p.date)}</span>
                    {p.reference || p.note ? <div className="text-[12.5px] text-muted">{[p.reference && `Ref ${p.reference}`, p.note].filter(Boolean).join(" · ")}</div> : null}</div>
                  {live && allowed("payments") ? <Button size="sm" variant="ghost" aria-label="Remove payment" loading={busy === `del-${p.id}`}
                    onClick={() => run(`del-${p.id}`, async () => { await store.deletePayment(p.id); await changed(); }, "Payment removed")}><Trash2 className="size-4" /></Button> : null}
                </div>
              ))}
            </div>
          )
        )}
        <p className="mt-4 flex items-center gap-1.5 text-xs text-muted"><FileText className="size-3.5" />Issued documents can&apos;t be edited or deleted. Use Duplicate, Revise, Credit note or Cancel.</p>
      </Modal>

      {sharing ? <ShareDialog doc={doc} onClose={() => setSharing(false)} /> : null}
      {paying ? <PaymentForm doc={doc} onClose={() => setPaying(false)} onSaved={async () => { await changed(); setTab("payments"); }} /> : null}
      {cancelling ? (
        <Modal open onClose={() => setCancelling(false)} title={`Cancel ${doc.docNo}?`} footer={<>
          <Button onClick={() => setCancelling(false)}>Keep it</Button>
          <Button variant="danger" disabled={!reason.trim()} loading={busy === "cancel"} busyText="Cancelling…"
            onClick={() => run("cancel", async () => { await store.cancelDocument(doc.id, reason); setCancelling(false); await changed(); }, `${doc.docNo} cancelled`)}>Cancel {label.toLowerCase()}</Button>
        </>}>
          <p className="mb-3 text-[14px]">The {label.toLowerCase()} stays in your records marked <b>Cancelled</b> and its number is not reused. This can&apos;t be undone.</p>
          <Field label="Reason (kept with the record)">{(id) => <textarea id={id} className="input min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer cancelled the order" />}</Field>
        </Modal>
      ) : null}
    </>
  );
}
