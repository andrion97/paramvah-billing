import type { FinancialYear } from "./dates";

export type DocType = "quotation" | "invoice" | "credit_note";
/** Credit notes use the invoice layout. */
export type LayoutType = "quotation" | "invoice";
export const layoutTypeOf = (t: DocType): LayoutType => (t === "quotation" ? "quotation" : "invoice");
export const DOC_LABEL: Record<DocType, string> = { quotation: "Quotation", invoice: "Invoice", credit_note: "Credit note" };
export const DOC_TYPES: DocType[] = ["quotation", "invoice", "credit_note"];
export type SeriesConfig = { prefix: string; pattern: string; padding: number };

export const PATTERNS: [string, string][] = [
  ["{PREFIX}/{FY}/{SEQ}", "PREFIX/26-27/0001"],
  ["{PREFIX}-{FY}-{SEQ}", "PREFIX-26-27-0001"],
  ["{PREFIX}/{SEQ}/{FY}", "PREFIX/0001/26-27"],
];

export function formatDocNo(cfg: SeriesConfig, fy: Pick<FinancialYear, "short" | "long">, seq: number): string {
  const pad = Math.max(1, Math.min(8, Number(cfg.padding) || 4));
  return String(cfg.pattern || "{PREFIX}/{FY}/{SEQ}")
    .replace("{PREFIX}", cfg.prefix || "")
    .replace("{FYL}", fy.long)
    .replace("{FY}", fy.short)
    .replace("{SEQ}", String(seq).padStart(pad, "0"));
}

/** Throws a readable message if the series is invalid. GST rule 46: invoice no. max 16 chars. */
export function validateSeries(docType: DocType, cfg: SeriesConfig): string {
  if (!/^[A-Za-z0-9]{0,8}$/.test(cfg.prefix || "")) throw new Error("Prefix may use only letters and digits (max 8).");
  if (!String(cfg.pattern || "").includes("{SEQ}")) throw new Error("The format must contain {SEQ}.");
  const sample = formatDocNo(cfg, { short: "26-27", long: "2026-27" }, 9999);
  if (!/^[A-Za-z0-9/-]+$/.test(sample)) throw new Error('Numbers may contain only letters, digits, "/" and "-".');
  if (docType !== "quotation" && sample.length > 16)
    throw new Error(`${DOC_LABEL[docType]} numbers must be 16 characters or fewer (GST rule). "${sample}" is ${sample.length}.`);
  return sample;
}
