"use client";
import { todayIso } from "@/lib/dates";
import type { DocRecord } from "@/lib/store/types";

/** What the customer still owes on an invoice, after payments and credit notes. */
export const balanceOf = (d: DocRecord) => Math.max(0, Math.round((d.grandTotal - d.paid - (d.credited ?? 0)) * 100) / 100);
/** Paid more than is now owed (after a credit note): a refund or adjustment is due. */
export const refundDue = (d: DocRecord) => Math.max(0, Math.round((d.paid + (d.credited ?? 0) - d.grandTotal) * 100) / 100);
export const isLive = (d: DocRecord) => d.status !== "cancelled" && d.status !== "superseded";
export const isOverdue = (d: DocRecord, today = todayIso()) =>
  d.docType === "invoice" && isLive(d) && balanceOf(d) > 0 && !!d.dueDate && d.dueDate < today;
export const daysLate = (d: DocRecord, today = todayIso()) =>
  d.dueDate ? Math.round((Date.parse(today) - Date.parse(d.dueDate)) / 86400000) : 0;

type Tone = "neutral" | "ok" | "warn" | "accent" | "danger" | "info";
export function statusOf(d: DocRecord): { label: string; tone: Tone } {
  if (d.status === "cancelled") return { label: "Cancelled", tone: "neutral" };
  if (d.status === "superseded") return { label: "Replaced", tone: "neutral" };
  if (d.docType === "invoice") {
    if (d.status === "credited") return { label: "Credited", tone: "neutral" };
    if (d.status === "paid") return { label: "Paid", tone: "ok" };
    if (isOverdue(d)) return { label: "Overdue", tone: "danger" };
    if (d.status === "partially_paid") return { label: "Part paid", tone: "warn" };
    return { label: "Unpaid", tone: "warn" };
  }
  if (d.docType === "credit_note") return { label: "Credit note", tone: "info" };
  return ({
    converted: { label: "Invoiced", tone: "ok" }, accepted: { label: "Accepted", tone: "info" }, rejected: { label: "Rejected", tone: "neutral" },
    sent: { label: "Sent", tone: "info" },
  } as Record<string, { label: string; tone: Tone }>)[d.status] ?? { label: "Open", tone: "accent" };
}

export function StatusPill({ d }: { d: DocRecord }) {
  const s = statusOf(d);
  const cls = {
    neutral: "bg-[#ececf0] text-[#4a4a55]", ok: "bg-[#e6f4ec] text-[#1f8a4c]", warn: "bg-[#fff4e0] text-[#a86400]",
    accent: "bg-accent-soft text-accent", danger: "bg-[#fdecea] text-[#b3261e]", info: "bg-[#eef3fb] text-[#24406b]",
  }[s.tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap ${cls}`}>{s.label}</span>;
}
