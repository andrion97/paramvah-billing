import { isValidGstin, isValidIfsc, isValidPan, panFromGstin, stateName } from "./gst";
import { isDesign, type DesignId } from "./pdf/designs";
import { isValidVpa } from "./upi";
import { DOC_TYPES, validateSeries, type DocType, type SeriesConfig } from "./numbering";

export type Business = {
  legalName: string; tradeName: string; addressLine1: string; addressLine2: string; city: string; pin: string;
  stateCode: string; phone: string; email: string; website: string; gstin: string; pan: string;
  signatoryName: string; signatoryTitle: string;
};
export type Bank = { accountName: string; accountNumber: string; ifsc: string; bankName: string; branch: string; upiId: string; /** Print a "scan to pay" UPI QR on invoices. */ showUpiQr?: boolean };
export type Gst = {
  enabled: boolean; registrationType: "regular" | "composition" | "unregistered"; rates: number[]; defaultRate: number;
  codeLabel: "HSN" | "SAC" | "HSN/SAC"; defaultCode: string; roundOff: boolean;
};
export type Numbering = Record<DocType, SeriesConfig>;
export type Terms = { quotation: string; invoice: string; quotationValidityDays: number; invoiceDueDays: number };
export type Appearance = { accentColor: string; darkColor: string; logoPath?: string; letterheadDesign?: DesignId };

export type Settings = {
  business: Business; bank: Bank; gst: Gst; numbering: Numbering; terms: Terms; appearance: Appearance;
};
export type SectionKey = keyof Settings;
export const SECTIONS: SectionKey[] = ["business", "bank", "gst", "numbering", "terms", "appearance"];

export function defaultSettings(): Settings {
  return {
    business: {
      legalName: "", tradeName: "", addressLine1: "", addressLine2: "", city: "", pin: "", stateCode: "",
      phone: "", email: "", website: "", gstin: "", pan: "", signatoryName: "", signatoryTitle: "Authorised Signatory",
    },
    bank: { accountName: "", accountNumber: "", ifsc: "", bankName: "", branch: "", upiId: "", showUpiQr: true },
    gst: { enabled: true, registrationType: "regular", rates: [0, 5, 18, 40], defaultRate: 18, codeLabel: "HSN/SAC", defaultCode: "", roundOff: true },
    numbering: {
      quotation: { prefix: "QT", pattern: "{PREFIX}/{FY}/{SEQ}", padding: 4 },
      invoice: { prefix: "INV", pattern: "{PREFIX}/{FY}/{SEQ}", padding: 4 },
      credit_note: { prefix: "CN", pattern: "{PREFIX}/{FY}/{SEQ}", padding: 4 },
    },
    terms: {
      quotation:
        "1. This quotation is valid for 30 days from the date above.\n2. Rates are exclusive of GST unless stated otherwise.\n3. Any work outside the scope above will be quoted separately.",
      invoice: "1. Payment is due within 15 days of the invoice date.\n2. Please quote the invoice number with your payment.",
      quotationValidityDays: 30,
      invoiceDueDays: 15,
    },
    appearance: { accentColor: "#1F4E9C", darkColor: "#1E2A3A", logoPath: "" },
  };
}

/** Settings for the public demo: a fictional business, so no real GSTIN appears on demo documents. */
export function demoSettings(): Settings {
  const s = defaultSettings();
  s.business = {
    legalName: "Northwind Builders", tradeName: "Northwind Builders", addressLine1: "42, Lakeview Road",
    addressLine2: "Indiranagar", city: "Bengaluru", pin: "560038", stateCode: "29", phone: "+91 98765 43210",
    email: "hello@northwind.example", website: "northwind.example", gstin: "29AAACN1234F1ZT", pan: "AAACN1234F",
    signatoryName: "A. Demo", signatoryTitle: "Proprietor",
  };
  s.bank = { accountName: "Northwind Builders", accountNumber: "000123456789", ifsc: "DEMO0001234", bankName: "Demo Bank", branch: "Indiranagar", upiId: "northwind@demo", showUpiQr: true };
  s.gst = { ...s.gst, codeLabel: "SAC", defaultCode: "9954" };
  s.appearance = { accentColor: "#1F4E9C", darkColor: "#1E2A3A", logoPath: "" };
  return s;
}

export function mergeSettings(stored: Partial<Record<SectionKey, unknown>>): Settings {
  const d = defaultSettings();
  const out = { ...d } as Record<SectionKey, unknown>;
  for (const k of SECTIONS) {
    const v = stored[k];
    if (v && typeof v === "object") out[k] = { ...(d[k] as object), ...(v as object) };
  }
  return out as Settings;
}

const clean = (s: unknown, max = 200) =>
  String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);

/** Validates and normalises one section. Throws Error with a readable message. */
export function validateSection<K extends SectionKey>(section: K, raw: unknown, base = defaultSettings()): Settings[K] {
  const v = (raw ?? {}) as Record<string, unknown>;
  if (section === "business") {
    const o = {} as Record<string, string>;
    for (const k of Object.keys(base.business)) o[k] = clean(v[k]);
    if (!o.legalName) throw new Error("Business name is required.");
    o.gstin = o.gstin.toUpperCase();
    o.pan = o.pan.toUpperCase();
    if (o.gstin) {
      if (!isValidGstin(o.gstin)) throw new Error("The GSTIN does not look valid. Please check it.");
      o.stateCode = o.gstin.slice(0, 2);
      o.pan = panFromGstin(o.gstin);
    }
    if (!stateName(o.stateCode)) throw new Error("Please choose your state.");
    if (o.pan && !isValidPan(o.pan)) throw new Error("The PAN does not look valid.");
    if (o.pin && !/^\d{6}$/.test(o.pin)) throw new Error("PIN code must be 6 digits.");
    if (o.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) throw new Error("Email address does not look valid.");
    return o as unknown as Settings[K];
  }
  if (section === "bank") {
    const o = {} as Record<string, string | boolean>;
    for (const k of Object.keys(base.bank)) if (k !== "showUpiQr") o[k] = clean(v[k], 120);
    o.showUpiQr = v.showUpiQr !== false;
    o.ifsc = String(o.ifsc).toUpperCase();
    o.accountNumber = String(o.accountNumber).replace(/\s/g, "");
    if (o.upiId && !isValidVpa(String(o.upiId))) throw new Error("UPI ID should look like name@bank.");
    if (o.ifsc && !isValidIfsc(String(o.ifsc))) throw new Error("IFSC should look like SBIN0001234 (11 characters).");
    if (o.accountNumber && !/^\d{6,20}$/.test(String(o.accountNumber))) throw new Error("Account number should be 6–20 digits.");
    return o as unknown as Settings[K];
  }
  if (section === "gst") {
    const rawRates = Array.isArray(v.rates) ? v.rates : String(v.rates ?? "").split(",");
    const rates = Array.from(new Set(rawRates.map((x) => Number(String(x).trim())).filter((n) => String(n) !== "" && isFinite(n) && n >= 0 && n <= 100))).sort((a, b) => a - b);
    if (!rates.length) throw new Error("Add at least one GST rate.");
    const defaultRate = Number(v.defaultRate);
    if (!rates.includes(defaultRate)) throw new Error("The default rate must be one of your rates.");
    const defaultCode = clean(v.defaultCode, 8);
    if (defaultCode && !/^\d{4,8}$/.test(defaultCode)) throw new Error("HSN/SAC code should be 4–8 digits.");
    const reg = ["regular", "composition", "unregistered"].includes(String(v.registrationType)) ? v.registrationType : "regular";
    const label = ["HSN", "SAC", "HSN/SAC"].includes(String(v.codeLabel)) ? v.codeLabel : "SAC";
    return { enabled: !!v.enabled, registrationType: reg, rates, defaultRate, codeLabel: label, defaultCode, roundOff: !!v.roundOff } as Settings[K];
  }
  if (section === "numbering") {
    const out = {} as Numbering;
    for (const t of DOC_TYPES) {
      const s = (v[t] ?? base.numbering[t]) as Record<string, unknown>;
      out[t] = { prefix: clean(s.prefix, 8).toUpperCase(), pattern: clean(s.pattern, 40) || base.numbering[t].pattern, padding: Number(s.padding) || 4 };
      validateSeries(t, out[t]);
    }
    const prefixes = DOC_TYPES.map((t) => out[t].prefix).filter(Boolean);
    if (new Set(prefixes).size !== prefixes.length) throw new Error("Quotations, invoices and credit notes each need their own prefix.");
    return out as Settings[K];
  }
  if (section === "terms") {
    const days = (x: unknown) => Math.max(0, Math.min(365, Math.floor(Number(x)) || 0));
    return { quotation: clean(v.quotation, 4000), invoice: clean(v.invoice, 4000), quotationValidityDays: days(v.quotationValidityDays), invoiceDueDays: days(v.invoiceDueDays) } as Settings[K];
  }
  if (section === "appearance") {
    const hex = (x: unknown, d: string) => (/^#[0-9a-fA-F]{6}$/.test(String(x)) ? String(x) : d);
    const logo = String(v.logoPath ?? "");
    if (logo && !/^[0-9a-f-]{36}\/brand\/[\w.-]+$|^demo-/.test(logo)) throw new Error("Invalid logo file.");
    return { accentColor: hex(v.accentColor, base.appearance.accentColor), darkColor: hex(v.darkColor, base.appearance.darkColor), logoPath: logo, letterheadDesign: isDesign(v.letterheadDesign) ? v.letterheadDesign : "classic" } as Settings[K];
  }
  throw new Error("Unknown settings section.");
}
