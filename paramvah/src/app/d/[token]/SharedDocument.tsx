"use client";
import { Download, ExternalLink, Loader2, Mail, Phone, Smartphone } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { APP_NAME } from "@/lib/brand";
import { dmy } from "@/lib/dates";
import { formatINR } from "@/lib/money";

type Info =
  | { status: "loading" | "invalid" | "revoked" | "expired" | "unavailable" | "error" | "demo" }
  | { status: "valid"; business: string; businessPhone: string; businessEmail: string; accent: string; docType: string; docNo: string; date: string; dueDate: string | null;
      customer: string; total: number; balance: number | null; docStatus: string; upi: { link: string; vpa: string; amountIncluded: boolean } | null; expiresAt: string };

const MESSAGES: Record<string, [string, string]> = {
  invalid: ["Link not found", "Check that the whole link was copied, or ask the sender for a new one."],
  revoked: ["This link was turned off", "Ask the sender for a new link."],
  expired: ["This link has expired", "Ask the sender for a new link."],
  unavailable: ["Not available right now", "This document can't be shown at the moment. Please contact the sender."],
  error: ["Something went wrong", "Please try again in a minute."],
  demo: ["This is a demo link", `Links made in the ${APP_NAME} demo aren't real. In the actual app, your customer sees their document here with buttons to view, download and pay.`],
};

export function SharedDocument() {
  const { token } = useParams<{ token: string }>();
  const [info, setInfo] = useState<Info>({ status: "loading" });
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch(`/d/${encodeURIComponent(token)}/info`, { cache: "no-store" }).then((r) => r.json()).then((j) => { if (!cancelled) setInfo(j); }).catch(() => { if (!cancelled) setInfo({ status: "error" }); });
    const t = setTimeout(() => setIsPhone(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)), 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [token]);

  if (info.status === "loading") return <main className="grid min-h-screen place-items-center bg-canvas text-muted"><Loader2 className="size-6 animate-spin" /></main>;
  if (info.status !== "valid") {
    const [t, d] = MESSAGES[info.status] ?? MESSAGES.invalid;
    return <main className="grid min-h-screen place-items-center bg-canvas p-5"><div className="card max-w-md text-center"><h1 className="text-lg font-bold">{t}</h1><p className="mt-1 text-[14px] text-muted">{d}</p></div></main>;
  }
  const pdf = `/d/${encodeURIComponent(token)}/pdf`;
  const settled = info.docStatus === "paid" || info.docStatus === "credited";
  const cancelled = info.docStatus === "cancelled" || info.docStatus === "superseded";
  return (
    <main className="min-h-screen bg-canvas px-4 py-8" style={{ ["--accent" as string]: info.accent }}>
      <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
        <div className="h-2" style={{ background: info.accent }} />
        <div className="p-6">
          <p className="text-[13px] font-semibold text-muted">{info.business}</p>
          <h1 className="mt-1 text-xl font-bold">{info.docType} {info.docNo}</h1>
          <p className="text-[14px] text-muted">For {info.customer} · {dmy(info.date)}</p>
          {cancelled ? <p className="mt-3 rounded-lg bg-[#fdecea] px-3 py-2 text-[13px] font-semibold text-[#b3261e]">This {info.docType.toLowerCase()} has been {info.docStatus === "cancelled" ? "cancelled" : "replaced by a newer one"}.</p> : null}

          <div className="mt-5 rounded-xl bg-[#f6f6f8] p-4">
            <div className="flex items-baseline justify-between gap-3"><span className="text-muted">{info.docType === "Credit note" ? "Credit amount" : "Total"}</span><b className="text-2xl tabular-nums">{formatINR(info.total)}</b></div>
            {info.balance !== null && !cancelled ? (
              <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[14px]">
                <span className="text-muted">{settled ? "Status" : "Amount due"}</span>
                {settled ? <b className="text-[#1f8a4c]">{info.docStatus === "paid" ? "Paid — thank you" : "Settled"}</b> : <b className="tabular-nums" style={{ color: info.accent }}>{formatINR(info.balance)}</b>}
              </div>) : null}
            {info.dueDate && !settled && !cancelled && info.balance ? <p className="mt-1 text-right text-[12.5px] text-muted">Due by {dmy(info.dueDate)}</p> : null}
          </div>

          <div className="mt-5 grid gap-2">
            <a href={pdf} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold text-white" style={{ background: info.accent }}><ExternalLink className="size-4" />View {info.docType.toLowerCase()}</a>
            <a href={`${pdf}?download=1`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-line px-4 py-3 font-semibold"><Download className="size-4" />Download PDF</a>
            {info.upi && !settled ? (isPhone ? (
              <a href={info.upi.link} className="inline-flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 font-semibold" style={{ borderColor: info.accent, color: info.accent }}>
                <Smartphone className="size-4" />Pay {info.upi.amountIncluded ? formatINR(info.balance ?? 0) : ""} with a UPI app</a>
            ) : (
              <p className="rounded-xl border border-dashed border-line px-4 py-3 text-center text-[13px] text-muted">Pay by UPI to <b className="text-ink">{info.upi.vpa}</b>, or open this link on your phone to pay in one tap. The PDF also has a QR code to scan.</p>
            )) : null}
          </div>

          {info.businessPhone || info.businessEmail ? (
            <div className="mt-5 flex flex-wrap justify-center gap-4 border-t border-line pt-4 text-[13px]">
              {info.businessPhone ? <a className="inline-flex items-center gap-1.5 font-semibold text-muted hover:text-ink" href={`tel:${info.businessPhone.replace(/[^\d+]/g, "")}`}><Phone className="size-4" />Call</a> : null}
              {info.businessEmail ? <a className="inline-flex items-center gap-1.5 font-semibold text-muted hover:text-ink" href={`mailto:${info.businessEmail}?subject=${encodeURIComponent(`${info.docType} ${info.docNo}`)}`}><Mail className="size-4" />Email</a> : null}
            </div>) : null}
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-muted">Shared securely with {APP_NAME} · link valid until {dmy(info.expiresAt.slice(0, 10))}</p>
    </main>
  );
}
