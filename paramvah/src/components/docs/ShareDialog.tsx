"use client";
import { Copy, Eye, Link2, Mail, MessageCircle, Share2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dmy } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { DOC_LABEL } from "@/lib/numbering";
import type { DocRecord, ShareLink } from "@/lib/store/types";
import { useStore } from "../StoreProvider";
import { Button, Field, useAction } from "../ui/controls";
import { Modal } from "../ui/modal";
import { useToast } from "../ui/toast";
import { getOrMakePdf, pdfName } from "./pdfActions";

const DAYS = [[7, "1 week"], [30, "30 days"], [90, "90 days"], [180, "6 months"]] as const;

/** Indian mobile numbers → 91XXXXXXXXXX for wa.me; anything else is left for the user to pick in WhatsApp. */
export function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, "").replace(/^0+/, "");
  if (/^[6-9]\d{9}$/.test(d)) return `91${d}`;
  if (/^91[6-9]\d{9}$/.test(d)) return d;
  return "";
}

/** Send a document: the PDF itself (phones), or a secure link by WhatsApp or email — with views tracked. */
export function ShareDialog({ doc, onClose }: { doc: DocRecord; onClose: () => void }) {
  const { store, settings } = useStore();
  const toast = useToast();
  const { busy, run } = useAction();
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [days, setDays] = useState<number>(30);
  const [url, setUrl] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [canShareFiles, setCanShareFiles] = useState(false);
  const label = DOC_LABEL[doc.docType];
  const party = doc.snapshot?.draft.billTo;
  const wa = waNumber(party?.phone ?? "");

  const load = useCallback(() => store.listShareLinks(doc.id).then(setLinks).catch(() => setLinks([])), [store, doc.id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const t = setTimeout(() => {
      try { setCanShareFiles(typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([new Uint8Array(1)], "x.pdf", { type: "application/pdf" })] })); }
      catch { setCanShareFiles(false); }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const template = useCallback((link: string) => {
    const b = settings?.business;
    const balance = Math.max(0, doc.grandTotal - doc.paid - (doc.credited ?? 0));
    const lines = [
      `Dear ${doc.customerName},`, "",
      `Please find ${label.toLowerCase()} ${doc.docNo} dated ${dmy(doc.date)} for ${formatINR(doc.grandTotal)}.`,
      `View or download: ${link}`,
    ];
    if (doc.docType === "invoice" && balance > 0 && settings?.bank.upiId) lines.push(`Pay by UPI: ${settings.bank.upiId}${doc.dueDate ? ` (due by ${dmy(doc.dueDate)})` : ""}`);
    lines.push("", "Thank you,", b?.tradeName || b?.legalName || "");
    if (b?.phone) lines.push(b.phone);
    return lines.join("\n");
  }, [doc, label, settings]);

  const create = () => run("create", async () => {
    const u = await store.createShareLink(doc.id, days);
    setUrl(u); setMessage(template(u)); await load();
  });
  const sharePdf = () => run("pdf", async () => {
    const { bytes } = await getOrMakePdf(store, doc);
    const file = new File([bytes as BlobPart], pdfName(doc), { type: "application/pdf" });
    try { await navigator.share({ files: [file], title: `${label} ${doc.docNo}` }); }
    catch (e) { if ((e as Error).name !== "AbortError") throw e; }
  });
  const copy = async (t: string, what: string) => { try { await navigator.clipboard.writeText(t); toast(`${what} copied`, "ok"); } catch { toast("Couldn't copy. Select the text and copy it.", "err"); } };
  const active = useMemo(() => (links ?? []).filter((l) => !l.revokedAt && l.expiresAt > new Date().toISOString()), [links]);
  const views = (links ?? []).reduce((a, l) => a + l.views, 0);

  return (
    <Modal open onClose={onClose} title={`Send ${label.toLowerCase()} ${doc.docNo}`}>
      <div className="space-y-5 text-[14px]">
        {canShareFiles ? (
          <section>
            <h3 className="mb-1 font-semibold">Send the PDF</h3>
            <p className="mb-2 text-[13px] text-muted">Opens your phone&apos;s share menu — WhatsApp, Gmail, anything.</p>
            <Button variant="primary" onClick={sharePdf} loading={busy === "pdf"}><Share2 className="size-4" />Share PDF…</Button>
          </section>
        ) : null}

        <section>
          <h3 className="mb-1 font-semibold">Send a link</h3>
          <p className="mb-3 text-[13px] text-muted">Your customer opens a page with the {label.toLowerCase()}, a download button{doc.docType === "invoice" ? " and a one-tap UPI payment on phones" : ""}. You can see when it&apos;s opened, and turn the link off any time.</p>
          {!url ? (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Link works for">{(id) => (
                <select id={id} className="input w-40!" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                  {DAYS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
                </select>)}</Field>
              <Button variant={canShareFiles ? "default" : "primary"} onClick={create} loading={busy === "create"}><Link2 className="size-4" />Create link</Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex gap-2"><input readOnly aria-label="Share link" className="input font-mono text-[12.5px]" value={url} onFocus={(e) => e.target.select()} />
                <Button type="button" onClick={() => copy(url, "Link")}><Copy className="size-4" /></Button></div>
              <Field label="Message">{(id) => <textarea id={id} className="input min-h-40 text-[13px]" value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>
              <div className="flex flex-wrap gap-2">
                <a className="inline-flex items-center gap-2 rounded-lg bg-[#1f8a4c] px-3.5 py-2 font-semibold text-white" target="_blank" rel="noreferrer"
                  href={`https://wa.me/${wa}?text=${encodeURIComponent(message)}`}><MessageCircle className="size-4" />WhatsApp{wa ? ` ${party?.phone}` : ""}</a>
                <a className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 font-semibold"
                  href={`mailto:${party?.email ?? ""}?subject=${encodeURIComponent(`${label} ${doc.docNo} from ${settings?.business.tradeName || settings?.business.legalName || ""}`)}&body=${encodeURIComponent(message)}`}><Mail className="size-4" />Email</a>
                <Button type="button" onClick={() => copy(message, "Message")}><Copy className="size-4" />Copy message</Button>
              </div>
              {!wa ? <p className="help">No mobile number saved for this customer, so WhatsApp will ask who to send it to.</p> : null}
            </div>
          )}
        </section>

        {links && links.length ? (
          <section>
            <h3 className="mb-2 flex items-center gap-2 font-semibold">Links for this {label.toLowerCase()}{views ? <span className="inline-flex items-center gap-1 rounded-full bg-[#eef3fb] px-2 py-0.5 text-[12px] text-[#24406b]"><Eye className="size-3.5" />Opened {views} time{views === 1 ? "" : "s"}</span> : null}</h3>
            <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
              {links.map((l) => {
                const on = active.includes(l);
                return (
                  <li key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <span className={on ? "" : "text-muted line-through"}>Made {dmy(l.createdAt.slice(0, 10))}</span>
                      <span className="text-muted"> · {l.revokedAt ? "turned off" : on ? `works until ${dmy(l.expiresAt.slice(0, 10))}` : "expired"}</span>
                      <div className="text-[12px] text-muted">{l.views ? `Opened ${l.views} time${l.views === 1 ? "" : "s"}, last ${new Date(l.lastViewedAt!).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : "Not opened yet"}</div>
                    </div>
                    {on ? <Button size="sm" variant="ghost" loading={busy === l.id} onClick={() => run(l.id, async () => { await store.revokeShareLink(l.id); await load(); }, "Link turned off")}>Turn off</Button> : null}
                  </li>
                );
              })}
            </ul>
            <p className="help mt-1.5">For safety, a link is shown only when it&apos;s made. Lost it? Make a new one.</p>
          </section>
        ) : null}
      </div>
    </Modal>
  );
}
