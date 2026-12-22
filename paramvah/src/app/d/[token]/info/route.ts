import type { NextRequest } from "next/server";
import type { DocSnapshot } from "@/lib/document";
import { DOC_LABEL, type DocType } from "@/lib/numbering";
import { adminClient, adminConfigured } from "@/lib/supabase/server";
import { NO_STORE, openLink } from "@/lib/share";
import { UPI_AMOUNT_LIMIT, upiLink } from "@/lib/upi";

/** What a customer sees when they open a shared link (counts as a view). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (token.startsWith("demo-")) return Response.json({ status: "demo" }, { headers: NO_STORE });
  if (!adminConfigured) return Response.json({ status: "unavailable" }, { headers: NO_STORE });
  try {
    const sb = adminClient();
    const link = await openLink(sb, token, true);
    if (link.status !== "valid") return Response.json({ status: link.status }, { headers: NO_STORE });
    const { data: d, error } = await sb.from("documents")
      .select("doc_type, doc_no, doc_date, due_date, customer_name, grand_total, paid, credited, status, snapshot")
      .eq("id", link.documentId!).single();
    if (error || !d) return Response.json({ status: "invalid" }, { headers: NO_STORE });
    const snap = d.snapshot as DocSnapshot;
    const s = snap.settings;
    const total = Number(d.grand_total), balance = Math.max(0, Math.round((total - Number(d.paid) - Number(d.credited ?? 0)) * 100) / 100);
    const live = !["cancelled", "superseded"].includes(d.status);
    const payable = d.doc_type === "invoice" && live && balance > 0 && !!s.bank?.upiId;
    return Response.json({
      status: "valid",
      business: s.business.tradeName || s.business.legalName,
      businessPhone: s.business.phone, businessEmail: s.business.email,
      accent: s.appearance.accentColor,
      docType: DOC_LABEL[d.doc_type as DocType], docNo: d.doc_no, date: d.doc_date, dueDate: d.due_date,
      customer: d.customer_name, total, balance: d.doc_type === "invoice" ? balance : null,
      docStatus: d.status,
      upi: payable ? {
        link: upiLink({ vpa: s.bank.upiId, payee: s.bank.accountName || s.business.legalName, amount: balance <= UPI_AMOUNT_LIMIT ? balance : 0, note: `Invoice ${d.doc_no}` }),
        vpa: s.bank.upiId, amountIncluded: balance <= UPI_AMOUNT_LIMIT,
      } : null,
      expiresAt: link.expiresAt,
    }, { headers: NO_STORE });
  } catch {
    return Response.json({ status: "error" }, { status: 500, headers: NO_STORE });
  }
}
