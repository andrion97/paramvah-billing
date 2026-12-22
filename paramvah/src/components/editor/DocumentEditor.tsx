"use client";
import { AlertTriangle, CheckCircle2, Download, ExternalLink, Eye, EyeOff, FilePlus2, Loader2, Pencil, Printer, Save, Send, UserPlus } from "lucide-react";
import { ShareDialog } from "../docs/ShareDialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { dmy, fyOf } from "@/lib/dates";
import {
  buildRenderModel, computeDocument, newDraft, validateForIssue,
  type Computed, type DocDraft, type DocSnapshot, type DraftRow,
} from "@/lib/document";
import { GST_STATES, isValidGstin, stateName } from "@/lib/gst";
import type { Layout } from "@/lib/layout";
import { formatINR } from "@/lib/money";
import { DOC_LABEL, layoutTypeOf, type DocType } from "@/lib/numbering";
import { A4, DEFAULT_MARGINS } from "@/lib/pdf/model";
import type { Customer, Item } from "@/lib/records";
import type { DocRecord, Letterhead, NextNumber } from "@/lib/store/types";
import { getOrMakePdf, openPrintTab, printBytes } from "../docs/pdfActions";
import { CustomerForm } from "../records/CustomerForm";
import { PdfPreview } from "../pdf/PdfPreview";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { Button, EmptyState, Field, Pill, Skeleton, useAction } from "../ui/controls";
import { Confirm, Modal } from "../ui/modal";
import { useToast } from "../ui/toast";
import { CustomerPicker } from "./CustomerPicker";
import { DateInput } from "./DateInput";
import { ItemsTable } from "./ItemsTable";
import { LivePreview } from "./LivePreview";

type Ctx = { layout: Layout; letterhead: Letterhead | null; lhBytes: Uint8Array | null; customers: Customer[]; items: Item[] };
const LABEL = DOC_LABEL;

export function DocumentEditor({ docType }: { docType: DocType }) {
  const { allowed } = useStore();
  if (docType === "invoice" && !allowed("issueInvoice")) {
    return <><PageHeader title="New Invoice" /><PageBody><div className="card"><EmptyState icon={<AlertTriangle />} title="Invoices are made by the accounts team">
      Your role can create quotations but not invoices. Ask an accountant, admin or the owner to convert your quotation.</EmptyState></div></PageBody></>;
  }
  if (docType === "credit_note" && !allowed("revise")) {
    return <><PageHeader title="Credit note" /><PageBody><div className="card"><EmptyState icon={<AlertTriangle />} title="Credit notes are made by the accounts team">
      Your role can&apos;t issue credit notes. Ask an accountant, admin or the owner.</EmptyState></div></PageBody></>;
  }
  return <Editor docType={docType} />;
}

function Editor({ docType }: { docType: DocType }) {
  const { store, settings } = useStore();
  const router = useRouter();
  const toast = useToast();
  const { busy, run } = useAction();
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [draft, setDraftState] = useState<DocDraft | null>(null);
  const [next, setNext] = useState<NextNumber | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [issued, setIssued] = useState<{ doc: DocRecord; pdf?: Uint8Array; pdfError?: string } | null>(null);
  const [newCust, setNewCust] = useState<string | null>(null);
  const [editParty, setEditParty] = useState(false);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [full, setFull] = useState<Uint8Array | null>(null);
  // Side-by-side preview needs a wide screen; on laptops it starts collapsed so the item table has room.
  const [sidePreview, setSidePreview] = useState(() => typeof window !== "undefined" && window.innerWidth >= 1536);
  const [savedBody, setSavedBody] = useState("");
  /** Credit notes: the invoice being credited (for how much can still be credited). */
  const [srcInvoice, setSrcInvoice] = useState<DocRecord | null>(null);
  const [sharing, setSharing] = useState(false);
  const frozen = useRef(false); // stops autosave once issuing starts

  const setDraft = useCallback((fn: (d: DocDraft) => DocDraft) => { setDraftState((d) => (d ? fn(d) : d)); setDirty(true); }, []);
  const setRows = useCallback((fn: (r: DraftRow[]) => DraftRow[]) => setDraft((d) => ({ ...d, rows: fn(d.rows) })), [setDraft]);

  // ---- load everything the editor needs ----
  useEffect(() => {
    if (!settings) return;
    let cancelled = false;
    (async () => {
      const draftId = new URLSearchParams(window.location.search).get("draft");
      const [layout, lhs, customers, items, saved] = await Promise.all([
        store.getLayout(docType), store.listLetterheads(), store.listCustomers(), store.listItems(),
        draftId ? store.getDraft(draftId).catch(() => null) : Promise.resolve(null),
      ]);
      const letterhead = lhs.find((l) => l.isActive) ?? null;
      const lhBytes = letterhead ? await store.letterheadBytes(letterhead).catch(() => null) : null;
      const d = saved && saved.docType === docType ? saved.data : newDraft(docType, settings, layout);
      const inv = docType === "credit_note" && d.links?.sourceDocId ? await store.getDocument(d.links.sourceDocId).catch(() => null) : null;
      if (cancelled) return;
      setSrcInvoice(inv);
      setSavedBody(saved ? JSON.stringify({ ...d, draftId: null }) : "");
      setCtx({ layout, letterhead, lhBytes, customers, items });
      setDraftState(d);
      if (saved) setSavedAt(saved.updatedAt);
      if (draftId && !saved) toast("That draft no longer exists, so a new one was started.", "err");
    })().catch((e) => { if (!cancelled) setLoadErr(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, settings === null, docType]);

  // ---- next number for the document's financial year ----
  const fy = draft ? fyOf(draft.date).short : "";
  useEffect(() => {
    if (!draft || !fy) return;
    let cancelled = false;
    store.nextNumber(docType, draft.date).then((n) => { if (!cancelled) setNext(n); }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, docType, fy, settings?.numbering]);

  // ---- autosave drafts (2 s after you stop typing) ----
  useEffect(() => {
    if (!draft || !dirty || frozen.current) return;
    const body = JSON.stringify({ ...draft, draftId: null });
    const meaningful = draft.billTo.name.trim() || draft.rows.some((r) => Object.entries(r.cells).some(([k, v]) => k !== "hsn" && k !== "gst" && String(v).trim()));
    if (!meaningful || body === savedBody) return;
    const t = setTimeout(async () => {
      if (frozen.current) return;
      try {
        const id = await store.saveDraft(draft);
        setSavedBody(body);
        setSavedAt(new Date().toISOString());
        if (!draft.draftId) {
          setDraftState((d) => (d ? { ...d, draftId: id } : d));
          window.history.replaceState(null, "", `?draft=${id}`);
        }
      } catch { /* shown as "not saved" */ }
    }, 2000);
    return () => clearTimeout(t);
  }, [draft, dirty, store, savedBody]);

  // ---- calculations & preview ----
  const calcResult = useMemo((): { c: Computed | null; err: string | null } => {
    if (!draft || !ctx || !settings) return { c: null, err: null };
    try { return { c: computeDocument(draft, ctx.layout, settings), err: null }; }
    catch (e) { return { c: null, err: e instanceof Error ? e.message : String(e) }; }
  }, [draft, ctx, settings]);
  const computed = calcResult.c;
  const calcMap = useMemo(() => {
    const m = new Map<string, Record<string, number>>();
    if (computed && draft && ctx) {
      const calcCols = ctx.layout.columns.filter((c) => c.type === "calculated").map((c) => c.id);
      for (const r of computed.rows) m.set(draft.rows[r.index].id, Object.fromEntries(calcCols.map((k) => [k, r.values[k] ?? 0])));
    }
    return m;
  }, [computed, draft, ctx]);

  const deferredDraft = useDeferredValue(draft);
  const previewModel = useMemo(() => {
    if (!deferredDraft || !ctx || !settings) return null;
    try {
      const c = computeDocument(deferredDraft, ctx.layout, settings);
      return buildRenderModel({ draft: deferredDraft, layout: ctx.layout, settings, computed: c, docNo: next?.docNo ?? "—", watermark: "PREVIEW" });
    } catch { return null; }
  }, [deferredDraft, ctx, settings, next]);
  const longDoc = (draft?.rows.length ?? 0) > 80;

  // ---- actions ----
  const pickCustomer = (c: Customer) => setDraft((d) => ({
    ...d, customerId: c.id,
    billTo: { name: c.name, address: c.billingAddress, gstin: c.gstin, stateCode: c.stateCode, phone: c.phone, email: c.email },
    placeOfSupply: c.stateCode || settings!.business.stateCode,
    shipTo: c.shippingAddress ? { name: "", address: c.shippingAddress } : d.shipTo,
  }));

  const saveDraftNow = () => run("draft", async () => {
    if (!draft) return;
    const id = await store.saveDraft(draft);
    setSavedBody(JSON.stringify({ ...draft, draftId: null }));
    setSavedAt(new Date().toISOString());
    if (!draft.draftId) { setDraftState((d) => (d ? { ...d, draftId: id } : d)); window.history.replaceState(null, "", `?draft=${id}`); }
  }, "Draft saved");

  const startIssue = () => {
    if (!draft || !ctx || !settings || !computed) { toast(calcResult.err ?? "Not ready yet.", "err"); return; }
    const errs = validateForIssue(draft, ctx.layout, settings, computed);
    if (docType === "credit_note" && srcInvoice && computed.grandTotal > creditRoom(srcInvoice) + 0.005)
      errs.push(`The credit amount is more than can still be credited on ${srcInvoice.docNo} (${formatINR(creditRoom(srcInvoice))}). Reduce quantities or rates.`);
    setErrors(errs);
    if (errs.length) { setTab("edit"); window.scrollTo({ top: 0, behavior: "smooth" }); toast(`Please fix ${errs.length === 1 ? "1 thing" : `${errs.length} things`} before saving.`, "err"); return; }
    setConfirm(true);
  };

  const makePdf = async (doc: DocRecord) => {
    const { bytes, doc: saved } = await getOrMakePdf(store, doc);
    return { doc: saved, pdf: bytes };
  };

  const doIssue = () => run("issue", async () => {
    if (!draft || !ctx || !settings || !computed) return;
    frozen.current = true;
    const lh = ctx.letterhead;
    const snap: Omit<DocSnapshot, "schema"> = {
      draft, layout: ctx.layout,
      settings: { business: settings.business, bank: settings.bank, gst: settings.gst, appearance: settings.appearance },
      letterhead: lh ? { id: lh.id, version: lh.version, page: lh.page, margins: lh.margins, filePath: lh.filePath } : null,
      computed,
    };
    let doc: DocRecord;
    try { doc = await store.issueDocument(snap); }
    catch (e) { frozen.current = false; setConfirm(false); throw e; }
    setConfirm(false);
    setDirty(false);
    setIssued({ doc });
    try { setIssued(await makePdf(doc)); }
    catch (e) { setIssued({ doc, pdfError: e instanceof Error ? e.message : String(e) }); }
  });

  /** Starts a fresh document in place (after issuing one). */
  const startNew = () => {
    if (!ctx || !settings) return;
    frozen.current = false;
    setIssued(null); setErrors([]); setSavedAt(null); setSavedBody(""); setDirty(false); setEditParty(false);
    setDraftState(newDraft(docType, settings, ctx.layout));
    window.history.replaceState(null, "", window.location.pathname);
    store.nextNumber(docType, new Date().toISOString().slice(0, 10)).then(setNext).catch(() => {});
    window.scrollTo({ top: 0 });
  };

  const retryPdf = () => run("pdf", async () => { if (issued) setIssued(await makePdf(issued.doc)); }, "PDF saved");

  // ---- render ----
  const base = store.basePath;
  const title = docType === "credit_note" ? `Credit note${draft?.links?.sourceDocNo ? ` for ${draft.links.sourceDocNo}` : ""}`
    : draft?.links?.revisionOfNo ? `Revise ${draft.links.revisionOfNo}` : draft?.links?.sourceDocNo ? `Invoice from ${draft.links.sourceDocNo}` : `New ${LABEL[docType].toLowerCase()}`;
  if (loadErr) return <><PageHeader title={title} /><PageBody><div className="card"><EmptyState icon={<AlertTriangle />} title="Couldn't open the editor">{loadErr}</EmptyState></div></PageBody></>;
  if (!draft || !ctx || !settings) {
    return <><PageHeader title={title} /><PageBody><div className="grid gap-4 lg:grid-cols-[1fr_420px]"><div className="card space-y-3"><Skeleton className="w-40" /><Skeleton /><Skeleton /><Skeleton className="h-40!" /></div><div className="card"><Skeleton className="aspect-[1/1.414] h-auto!" /></div></div></PageBody></>;
  }
  const taxEnabled = computed?.taxEnabled ?? (settings.gst.enabled && settings.gst.registrationType === "regular");
  const mode = draft.placeOfSupply === settings.business.stateCode ? "CGST + SGST (same state)" : "IGST (other state)";
  const dueLabel = docType === "quotation" ? "Valid until" : "Due date";
  const isCN = docType === "credit_note";
  if (isCN && !draft.links?.sourceDocId) {
    return <><PageHeader title="Credit note" /><PageBody><div className="card"><EmptyState icon={<AlertTriangle />} title="Start from the invoice">
      A credit note is always made against an invoice. Open the invoice in <Link className="font-semibold text-accent" href={`${base}/history`}>History</Link> and choose <b>Credit note</b>.</EmptyState></div></PageBody></>;
  }

  return (
    <>
      <PageHeader title={title} sub={draft.draftId ? (savedAt ? `Draft saved ${new Date(savedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}${dirty && JSON.stringify({ ...draft, draftId: null }) !== savedBody ? " · saving soon…" : ""}` : "Draft") : "Not saved yet — drafts save automatically"}
        actions={<>
          <Button onClick={saveDraftNow} loading={busy === "draft"} busyText="Saving…"><Save className="size-4" />Save draft</Button>
          <span className="hidden sm:block"><Button variant="primary" onClick={startIssue}><Send className="size-4" />Save & issue</Button></span>
        </>} />
      <PageBody wide>
        {!ctx.letterhead ? (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#f0d9a8] bg-[#fff8e8] px-4 py-3 text-[13px] text-[#6b4500]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>No letterhead is set, so the PDF will be plain. <Link className="font-semibold underline" href={`${base}/settings#letterhead`}>Add your letterhead</Link></span>
          </div>
        ) : null}
        {isCN ? (
          <div className="mb-4 rounded-xl border border-[#c9d8f0] bg-[#eef3fb] px-4 py-3 text-[13px] text-[#24406b]">
            <b>Credit note against invoice {draft.links?.sourceDocNo}{draft.links?.sourceDocDate ? ` dated ${dmy(draft.links.sourceDocDate)}` : ""}.</b>{" "}
            The items are copied from the invoice. Keep only what you are crediting — for returned goods change the quantities; for a price correction change the rates to the difference.
            {srcInvoice ? <> Up to <b>{formatINR(creditRoom(srcInvoice))}</b> can still be credited.</> : null}
          </div>
        ) : draft.links?.sourceDocNo ? (
          <div className="mb-4 rounded-xl border border-[#c9d8f0] bg-[#eef3fb] px-4 py-3 text-[13px] text-[#24406b]">
            <b>Converting quotation {draft.links.sourceDocNo} into an invoice.</b> When you issue this invoice, the quotation is marked as invoiced. Check quantities and rates before issuing.
          </div>
        ) : null}
        {draft.links?.revisionOfNo ? (
          <div className="mb-4 rounded-xl border border-[#f0d9a8] bg-[#fff8e8] px-4 py-3 text-[13px] text-[#6b4500]">
            <b>Revising invoice {draft.links.revisionOfNo}.</b> The revised invoice gets the next number and says which invoice it replaces. The original stays on record, marked “Replaced”.
          </div>
        ) : null}
        {errors.length ? (
          <div role="alert" className="mb-4 rounded-xl border border-[#f3c2bf] bg-[#fdf1f0] px-4 py-3 text-[13px] text-[#8a1f17]">
            <b>Before saving, please fix:</b>
            <ul className="mt-1 list-disc pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        ) : null}
        {calcResult.err ? <div className="mb-4 rounded-xl bg-[#fdf1f0] px-4 py-3 text-[13px] text-[#8a1f17]">Calculation problem: {calcResult.err}</div> : null}

        <div className="mb-4 inline-flex rounded-[10px] bg-[#ececf0] p-[3px] lg:hidden">
          {(["edit", "preview"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-lg px-4 py-1.5 font-semibold ${tab === t ? "bg-white text-ink shadow-sm" : "text-muted"}`}>{t === "edit" ? "Edit" : "Preview"}</button>
          ))}
        </div>

        <div className={`grid gap-5 ${sidePreview ? "lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]" : "lg:grid-cols-[minmax(0,1fr)_52px]"}`}>
          <div className={`min-w-0 space-y-4 ${tab === "preview" ? "hidden lg:block" : ""}`}>
            {/* Details */}
            <section className="card">
              <div className="mb-3.5 flex flex-wrap items-center gap-2">
                <h2 className="flex-1 text-[15px] font-semibold">{LABEL[docType]} details</h2>
                <span className="text-[13px] text-muted">Number when saved:</span>
                {next ? <Pill tone="accent">{next.docNo}</Pill> : <Skeleton className="w-28" />}
              </div>
              {settings.gst.enabled && settings.gst.registrationType === "regular" && !isCN ? (
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <div className="inline-flex rounded-[10px] bg-[#ececf0] p-[3px]" role="radiogroup" aria-label="GST on this document">
                    {([[true, "With GST"], [false, "Without GST"]] as const).map(([v, l]) => (
                      <button key={l} type="button" role="radio" aria-checked={(draft.withGst !== false) === v} onClick={() => setDraft((d) => ({ ...d, withGst: v }))}
                        className={`rounded-lg px-3.5 py-1.5 font-semibold ${(draft.withGst !== false) === v ? "bg-white text-ink shadow-sm" : "text-muted"}`}>{l}</button>
                    ))}
                  </div>
                  <span className="text-[12.5px] text-muted">{draft.withGst !== false
                    ? `GST is added to each row (${docType === "invoice" ? "Tax Invoice" : "quotation"}).`
                    : docType === "invoice" ? "No GST column or tax; titled “Invoice”." : "No GST; the PDF says prices exclude GST."}</span>
                </div>
              ) : null}
              <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
                <Field label="Date">{(id) => <DateInput id={id} value={draft.date} onChange={(v) => setDraft((d) => ({ ...d, date: v }))} />}</Field>
                {isCN ? (
                  <Field label="Reason for the credit">{(id) => (
                    <>
                      <input id={id} className="input" list="cn-reasons" maxLength={120} placeholder="e.g. Goods returned" value={draft.reason ?? ""} onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))} />
                      <datalist id="cn-reasons">{["Goods returned", "Rate difference / discount after billing", "Excess quantity billed", "Deficiency in service", "Wrong GST rate charged"].map((r) => <option key={r} value={r} />)}</datalist>
                    </>)}</Field>
                ) : (
                  <Field label={dueLabel} help="Leave empty to leave it off the document.">{(id) => <DateInput id={id} allowEmpty value={draft.dueDate} onChange={(v) => setDraft((d) => ({ ...d, dueDate: v }))} />}</Field>
                )}
                {ctx.layout.headerFields.map((f) => (
                  <Field key={f.id} label={f.label}>{(id) => f.type === "date"
                    ? <DateInput id={id} allowEmpty value={draft.header[f.id] ?? ""} onChange={(v) => setDraft((d) => ({ ...d, header: { ...d.header, [f.id]: v } }))} />
                    : <input id={id} className="input" inputMode={f.type === "number" ? "decimal" : undefined} value={draft.header[f.id] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, header: { ...d.header, [f.id]: e.target.value } }))} />}
                  </Field>
                ))}
              </div>
            </section>

            {/* Customer */}
            <section className="card">
              <h2 className="mb-3 text-[15px] font-semibold">Customer</h2>
              <div className={`flex flex-wrap gap-2 ${isCN ? "hidden" : ""}`}>
                <div className="min-w-60 flex-1"><CustomerPicker customers={ctx.customers} selectedName={draft.billTo.name} onPick={pickCustomer} onNew={(q) => setNewCust(q)} /></div>
                <Button onClick={() => setNewCust("")}><UserPlus className="size-4" /><span className="hidden sm:inline">New customer</span></Button>
              </div>
              {draft.billTo.name || editParty ? (
                <div className="mt-3.5 rounded-lg border border-line bg-[#fafafb] p-3.5">
                  {!editParty ? (
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1 text-[13px]">
                        <div className="font-semibold">{draft.billTo.name}</div>
                        <div className="whitespace-pre-line text-muted">{draft.billTo.address || "No address"}</div>
                        <div className="text-muted">{draft.billTo.gstin ? `GSTIN ${draft.billTo.gstin}` : "Unregistered"}{draft.billTo.stateCode ? ` · ${stateName(draft.billTo.stateCode)}` : ""}</div>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => setEditParty(true)}><Pencil className="size-3.5" />Edit for this {LABEL[docType].toLowerCase()}</Button>
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Name" full>{(id) => <input id={id} className="input" value={draft.billTo.name} onChange={(e) => setDraft((d) => ({ ...d, billTo: { ...d.billTo, name: e.target.value } }))} />}</Field>
                      <Field label="Address" full>{(id) => <textarea id={id} className="input min-h-16" value={draft.billTo.address} onChange={(e) => setDraft((d) => ({ ...d, billTo: { ...d.billTo, address: e.target.value } }))} />}</Field>
                      <Field label="GSTIN">{(id) => <input id={id} className="input uppercase" value={draft.billTo.gstin} onChange={(e) => {
                        const g = e.target.value.toUpperCase();
                        setDraft((d) => ({ ...d, billTo: { ...d.billTo, gstin: g, stateCode: isValidGstin(g) ? g.slice(0, 2) : d.billTo.stateCode }, placeOfSupply: isValidGstin(g) ? g.slice(0, 2) : d.placeOfSupply }));
                      }} />}</Field>
                      <Field label="Phone">{(id) => <input id={id} className="input" value={draft.billTo.phone} onChange={(e) => setDraft((d) => ({ ...d, billTo: { ...d.billTo, phone: e.target.value } }))} />}</Field>
                      <div className="sm:col-span-2"><Button size="sm" onClick={() => setEditParty(false)}>Done</Button> <span className="text-xs text-muted">Changes apply to this document only.</span></div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-[13px] text-muted">Pick a saved customer, or <button type="button" className="font-semibold text-accent" onClick={() => setEditParty(true)}>type the details just for this {LABEL[docType].toLowerCase()}</button>.</p>
              )}
              <div className="mt-3.5 grid gap-3.5 sm:grid-cols-2">
                <Field label="Place of supply" help={taxEnabled ? `Tax: ${mode}` : "GST is off in Settings."}>{(id) => (
                  <select id={id} className="input" value={draft.placeOfSupply} onChange={(e) => setDraft((d) => ({ ...d, placeOfSupply: e.target.value }))}>
                    {GST_STATES.map(([c, n]) => <option key={c} value={c}>{c} – {n}</option>)}
                  </select>)}</Field>
                <div className="flex items-end">
                  <label className="flex cursor-pointer items-center gap-2 pb-2.5 text-[13px] font-semibold">
                    <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={!!draft.shipTo} onChange={(e) => setDraft((d) => ({ ...d, shipTo: e.target.checked ? { name: "", address: "" } : null }))} />
                    Add a separate site / ship-to address
                  </label>
                </div>
                {draft.shipTo ? (
                  <>
                    <Field label="Site / ship-to name">{(id) => <input id={id} className="input" value={draft.shipTo!.name} onChange={(e) => setDraft((d) => ({ ...d, shipTo: { ...d.shipTo!, name: e.target.value } }))} />}</Field>
                    <Field label="Site / ship-to address">{(id) => <textarea id={id} className="input min-h-16" value={draft.shipTo!.address} onChange={(e) => setDraft((d) => ({ ...d, shipTo: { ...d.shipTo!, address: e.target.value } }))} />}</Field>
                  </>
                ) : null}
              </div>
            </section>

            {/* Items */}
            <section className="card">
              <div className="mb-3 flex items-center gap-2">
                <h2 className="flex-1 text-[15px] font-semibold">Items</h2>
                <Link href={`${base}/items`} className="text-[13px] font-semibold text-accent">Manage items</Link>
              </div>
              <ItemsTable layout={ctx.layout} rows={draft.rows} setRows={setRows} items={ctx.items} settings={settings} taxEnabled={taxEnabled} calc={calcMap} />
            </section>

            {/* Totals */}
            {computed ? <Totals c={computed} docType={docType} /> : null}

            {/* Sections */}
            <section className="card">
              <h2 className="mb-3 text-[15px] font-semibold">Terms, notes and other sections</h2>
              <div className="space-y-3.5">
                {ctx.layout.sections.filter((s) => s.visible && !(isCN && s.kind === "bank")).map((s) => s.kind === "bank" ? (
                  <p key={s.id} className="text-[13px] text-muted"><b className="text-ink">{s.title}:</b> {settings.bank.accountNumber ? `printed from Settings (A/c ${settings.bank.accountNumber.slice(-4).padStart(8, "•")}, ${settings.bank.ifsc}).` : <>not printed — <Link className="font-semibold text-accent" href={`${base}/settings#bank`}>add bank details</Link>.</>}</p>
                ) : s.kind === "signature" ? (
                  <p key={s.id} className="text-[13px] text-muted"><b className="text-ink">Signature:</b> “For {settings.business.legalName}”{settings.business.signatoryName ? `, ${settings.business.signatoryName}` : ""}.</p>
                ) : (
                  <Field key={s.id} label={s.title}>{(id) => <textarea id={id} className="input min-h-20" placeholder={s.kind === "notes" ? "Optional notes for the customer" : ""} value={draft.sectionText[s.id] ?? s.text ?? ""} onChange={(e) => setDraft((d) => ({ ...d, sectionText: { ...d.sectionText, [s.id]: e.target.value } }))} />}</Field>
                ))}
                <p className="text-xs text-muted">Change columns, fields and sections in <Link className="font-semibold text-accent" href={`${base}/settings#layout-${layoutTypeOf(docType)}`}>Settings → {LABEL[layoutTypeOf(docType)]} layout</Link>.</p>
              </div>
            </section>
          </div>

          {/* Preview */}
          <aside className={`${tab === "edit" ? "hidden lg:block" : ""}`}>
            {!sidePreview ? (
              <button type="button" onClick={() => setSidePreview(true)} className="sticky top-20 hidden w-full flex-col items-center gap-2 rounded-xl border border-line bg-white py-4 text-[12px] font-semibold text-muted shadow-sm hover:text-accent lg:flex" aria-label="Show live preview">
                <Eye className="size-5" /><span className="[writing-mode:vertical-rl]">Show live preview</span>
              </button>
            ) : null}
            <div className={`card sticky top-20 p-3.5 ${!sidePreview ? "lg:hidden" : ""}`}>
              <div className="mb-2 flex items-center gap-2"><h2 className="flex-1 text-[15px] font-semibold">Live preview</h2>{longDoc ? <Pill tone="warn">Long document</Pill> : null}
                <button type="button" onClick={() => setSidePreview(false)} className="hidden rounded-md p-1 text-muted hover:bg-black/5 lg:block" aria-label="Hide live preview" title="Hide preview"><EyeOff className="size-4" /></button></div>
              <LivePreview model={previewModel} page={ctx.letterhead?.page ?? A4} margins={ctx.letterhead?.margins ?? DEFAULT_MARGINS} letterhead={ctx.lhBytes} auto={!longDoc && (sidePreview || tab === "preview")} onExpand={setFull} />
              {longDoc ? <p className="mt-2 text-xs text-muted">With over 80 rows the preview updates when you press Refresh, so typing stays quick.</p> : null}
            </div>
          </aside>
        </div>

        {/* Sticky action bar */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-5 flex items-center gap-3 border-t border-line bg-white/95 px-4 py-3 backdrop-blur md:-mx-7 md:px-7">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted">{docType === "quotation" ? "Total amount" : isCN ? "Credit amount" : "Grand total"}</div>
            <div className="text-lg font-bold tabular-nums">{formatINR(computed?.grandTotal ?? 0)}</div>
          </div>
          <Button onClick={saveDraftNow} loading={busy === "draft"} className="sm:hidden" aria-label="Save draft"><Save className="size-4" /></Button>
          <Button variant="primary" onClick={startIssue}><Send className="size-4" />Save & issue</Button>
        </div>
      </PageBody>

      {newCust !== null ? (
        <CustomerForm key={`new-${newCust}`} open initial={null} onClose={() => setNewCust(null)}
          onSaved={(c) => { setCtx((x) => (x ? { ...x, customers: [...x.customers, c].sort((a, b) => a.name.localeCompare(b.name)) } : x)); pickCustomer(c); }} />
      ) : null}

      <Confirm open={confirm} title={`Issue this ${LABEL[docType].toLowerCase()}?`} confirmText={`Issue ${LABEL[docType].toLowerCase()}`} busy={busy === "issue"} onClose={() => setConfirm(false)} onConfirm={doIssue}>
        <div className="space-y-3 text-[14px]">
          <div className="rounded-lg bg-[#f6f6f8] p-3.5">
            <div className="flex justify-between gap-3"><span className="text-muted">Number</span><b>{next?.docNo ?? "next in series"}</b></div>
            <div className="flex justify-between gap-3"><span className="text-muted">Customer</span><b className="text-right">{draft.billTo.name}</b></div>
            <div className="flex justify-between gap-3"><span className="text-muted">Date</span><b>{dmy(draft.date)}</b></div>
            <div className="flex justify-between gap-3"><span className="text-muted">Total</span><b>{formatINR(computed?.grandTotal ?? 0)}</b></div>
            <div className="flex justify-between gap-3"><span className="text-muted">GST</span><b>{computed?.taxEnabled ? `Included (${formatINR(computed.taxTotal)})` : "Without GST"}</b></div>
          </div>
          {isCN ? <p>The amount still owed on invoice <b>{draft.links?.sourceDocNo}</b> goes down by <b>{formatINR(computed?.grandTotal ?? 0)}</b>.</p>
            : draft.links?.sourceDocNo ? <p>Quotation <b>{draft.links.sourceDocNo}</b> will be marked as invoiced.</p> : null}
          {draft.links?.revisionOfNo ? <p>Invoice <b>{draft.links.revisionOfNo}</b> will be marked as replaced by this one.</p> : null}
          <p className="text-muted">Once issued, the {LABEL[docType].toLowerCase()} keeps its own copy of these details and can&apos;t be edited or deleted{docType === "invoice" ? " — only cancelled or revised" : isCN ? " — only cancelled" : ""}. The number is confirmed when you click Issue.</p>
        </div>
      </Confirm>

      {issued && !sharing ? <IssuedModal issued={issued} docType={docType} retry={retryPdf} retrying={busy === "pdf"} onNew={startNew} onDone={() => router.push(base)} onShare={() => setSharing(true)} /> : null}
      {issued && sharing ? <ShareDialog doc={issued.doc} onClose={() => setSharing(false)} /> : null}
      {full ? <Modal open onClose={() => setFull(null)} title="Preview" wide><PdfPreview key={full.length} bytes={full} fileName="preview.pdf" /></Modal> : null}
    </>
  );
}

/** How much can still be credited on an invoice. */
const creditRoom = (inv: DocRecord) => Math.max(0, Math.round((inv.grandTotal - (inv.credited ?? 0)) * 100) / 100);

function Totals({ c, docType }: { c: Computed; docType: DocType }) {
  const line = (k: string, v: number, strong = false) => (
    <div className={`flex justify-between gap-4 py-1 ${strong ? "mt-1 border-t border-line pt-2 text-base font-bold" : ""}`}><span className={strong ? "" : "text-muted"}>{k}</span><span className="tabular-nums">{formatINR(v)}</span></div>
  );
  return (
    <section className="card">
      <h2 className="mb-2 text-[15px] font-semibold">Totals</h2>
      <div className="ml-auto max-w-md text-[14px]">
        {line(c.taxEnabled ? "Taxable value" : "Total", c.subtotal)}
        {c.taxLines.filter((t) => t.rate > 0).map((t) => c.mode === "IGST"
          ? <div key={t.rate}>{line(`IGST @ ${t.rate}% on ${formatINR(t.taxable)}`, t.igst)}</div>
          : <div key={t.rate}>{line(`CGST @ ${t.rate / 2}%`, t.cgst)}{line(`SGST @ ${t.rate / 2}%`, t.sgst)}</div>)}
        {c.roundOff !== 0 ? line("Round off", c.roundOff) : null}
        {line(docType === "quotation" ? "Total amount" : docType === "credit_note" ? "Credit amount" : "Grand total", c.grandTotal, true)}
      </div>
    </section>
  );
}

function IssuedModal({ issued, docType, retry, retrying, onNew, onDone, onShare }: { issued: { doc: DocRecord; pdf?: Uint8Array; pdfError?: string }; docType: DocType; retry: () => void; retrying: boolean; onNew: () => void; onDone: () => void; onShare: () => void }) {
  const { doc, pdf, pdfError } = issued;
  const url = useMemo(() => (pdf ? URL.createObjectURL(new Blob([pdf as BlobPart], { type: "application/pdf" })) : null), [pdf]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const fileName = `${doc.docNo.replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;
  return (
    <Modal open onClose={onDone} title={`${LABEL[docType]} saved`}>
      <div className="text-center">
        <CheckCircle2 className="mx-auto mb-2 size-12 text-[#1f8a4c]" />
        <div className="text-xl font-bold">{doc.docNo}</div>
        <div className="text-muted">{doc.customerName} · {formatINR(doc.grandTotal)} · {dmy(doc.date)}</div>
        <div className="mt-5">
          {pdf && url ? (
            <div className="flex flex-wrap justify-center gap-2">
              <a href={url} download={fileName} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-2 font-semibold text-white"><Download className="size-4" />Download PDF</a>
              <button type="button" onClick={onShare} className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 font-semibold"><Send className="size-4" />Send</button>
              <button type="button" onClick={() => printBytes(pdf, openPrintTab())} className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 font-semibold"><Printer className="size-4" />Print</button>
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 font-semibold"><ExternalLink className="size-4" />Open PDF</a>
            </div>
          ) : pdfError ? (
            <div className="rounded-lg bg-[#fff8e8] p-3 text-left text-[13px] text-[#6b4500]">
              <b>The {LABEL[docType].toLowerCase()} is saved with its number,</b> but the PDF couldn&apos;t be stored: {pdfError}
              <div className="mt-2"><Button size="sm" variant="primary" loading={retrying} onClick={retry}>Make PDF again</Button></div>
            </div>
          ) : (
            <span className="inline-flex items-center gap-2 text-muted"><Loader2 className="size-4 animate-spin" />Making the PDF…</span>
          )}
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2 border-t border-line pt-4">
          {docType !== "credit_note" ? <button className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 font-semibold" onClick={onNew}><FilePlus2 className="size-4" />New {LABEL[docType].toLowerCase()}</button> : null}
          <button className="rounded-lg px-3.5 py-2 font-semibold text-muted hover:bg-black/5" onClick={onDone}>Go to dashboard</button>
        </div>
      </div>
    </Modal>
  );
}
