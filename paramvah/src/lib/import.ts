/**
 * Importing customers and items from CSV or Excel (.xlsx):
 * read the file into a table → match columns to fields → validate every row → import the good ones.
 * The table/matching/validation parts are pure, so they're unit-tested; reading .xlsx needs the browser (DOMParser).
 */
import { unzipSync, strFromU8 } from "fflate";
import { GST_STATES } from "./gst";
import { validateCustomer, validateItem, type Customer, type Item } from "./records";

export type ImportKind = "customers" | "items";
export type Table = { headers: string[]; rows: string[][] };
export const MAX_IMPORT_ROWS = 2000;

type FieldDef = { key: string; label: string; required?: boolean; synonyms: string[] };
export const FIELDS: Record<ImportKind, FieldDef[]> = {
  customers: [
    { key: "name", label: "Name", required: true, synonyms: ["name", "customer", "customername", "party", "partyname", "company", "companyname", "client", "clientname", "firmname", "billto"] },
    { key: "contactPerson", label: "Contact person", synonyms: ["contactperson", "contact", "contactname", "attn", "attention"] },
    { key: "gstin", label: "GSTIN", synonyms: ["gstin", "gst", "gstno", "gstnumber", "gstinno", "gstinuin", "gstregno"] },
    { key: "state", label: "State", synonyms: ["state", "statename", "statecode", "placeofsupply", "pos"] },
    { key: "billingAddress", label: "Billing address", synonyms: ["address", "billingaddress", "billaddress", "address1", "addressline1", "fulladdress"] },
    { key: "shippingAddress", label: "Site / shipping address", synonyms: ["shippingaddress", "shipto", "siteaddress", "deliveryaddress", "site"] },
    { key: "phone", label: "Phone", synonyms: ["phone", "mobile", "mobileno", "phoneno", "contactno", "contactnumber", "whatsapp", "tel", "telephone", "cell"] },
    { key: "email", label: "Email", synonyms: ["email", "emailid", "emailaddress", "mail"] },
    { key: "notes", label: "Notes", synonyms: ["notes", "note", "remarks", "remark", "comments"] },
  ],
  items: [
    { key: "name", label: "Item name", required: true, synonyms: ["name", "item", "itemname", "product", "productname", "service", "servicename", "particulars", "title"] },
    { key: "description", label: "Description", synonyms: ["description", "desc", "details", "specification", "specs"] },
    { key: "hsnSac", label: "HSN/SAC", synonyms: ["hsn", "sac", "hsnsac", "hsncode", "saccode", "hsnsaccode"] },
    { key: "unit", label: "Unit", synonyms: ["unit", "units", "uom", "unitofmeasure", "per"] },
    { key: "rate", label: "Rate (₹)", synonyms: ["rate", "price", "unitprice", "sellingprice", "salerate", "amount", "mrp", "rateinr", "ratepereunit", "rateperunit"] },
    { key: "gstRate", label: "GST %", synonyms: ["gst", "gstrate", "gstpercent", "tax", "taxrate", "gstslab", "igst", "igstrate"] },
  ],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// ---------------------------------------------------------------- reading

/** RFC 4180 CSV with quotes; detects comma, semicolon or tab. Drops empty lines and a UTF-8 BOM. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "");
  const firstLine = t.slice(0, t.search(/\r?\n|$/));
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const out: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell === "") q = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out.filter((r) => r.some((c) => c.trim() !== ""));
}

/** First worksheet of an .xlsx file as rows of text. Browser only (uses DOMParser). */
export function parseXlsx(bytes: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes, { filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name) }); }
  catch { throw new Error("That Excel file couldn't be opened. Save it again as .xlsx or CSV and retry."); }
  const xml = (name: string) => (files[name] ? new DOMParser().parseFromString(strFromU8(files[name]), "application/xml") : null);
  const byTag = (n: Document | Element, tag: string) => Array.from(n.getElementsByTagNameNS("*", tag));

  const shared = (() => {
    const d = xml("xl/sharedStrings.xml");
    return d ? byTag(d, "si").map((si) => byTag(si, "t").map((t) => t.textContent ?? "").join("")) : [];
  })();

  // first sheet in the workbook's order
  let sheetPath = "xl/worksheets/sheet1.xml";
  const wb = xml("xl/workbook.xml"), rels = xml("xl/_rels/workbook.xml.rels");
  const first = wb ? byTag(wb, "sheet")[0] : undefined;
  const rid = first?.getAttribute("r:id") ?? first?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  if (rid && rels) {
    const target = byTag(rels, "Relationship").find((r) => r.getAttribute("Id") === rid)?.getAttribute("Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = xml(sheetPath);
  if (!sheet) throw new Error("No worksheet found in that Excel file.");

  const colIndex = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const out: string[][] = [];
  for (const r of byTag(sheet, "row")) {
    const row: string[] = [];
    for (const c of byTag(r, "c")) {
      const ref = c.getAttribute("r");
      const idx = ref ? colIndex(ref) : row.length;
      const type = c.getAttribute("t");
      const v = byTag(c, "v")[0]?.textContent ?? "";
      let val = "";
      if (type === "s") val = shared[Number(v)] ?? "";
      else if (type === "inlineStr") val = byTag(c, "t").map((t) => t.textContent ?? "").join("");
      else if (type === "b") val = v === "1" ? "TRUE" : "FALSE";
      else val = v;
      // numbers like 1180.0000000001 from Excel → tidy
      if (!type && /^-?\d+\.\d{6,}$/.test(val)) val = String(Math.round(Number(val) * 1e6) / 1e6);
      while (row.length < idx) row.push("");
      row[idx] = val;
    }
    out.push(row);
  }
  return out.filter((r) => r.some((c) => String(c).trim() !== ""));
}

/** Reads a CSV or .xlsx file into a header row + data rows. */
export async function readTable(file: File): Promise<Table> {
  if (file.size > 10 * 1024 * 1024) throw new Error("That file is larger than 10 MB.");
  const name = file.name.toLowerCase();
  let rows: string[][];
  if (name.endsWith(".xlsx")) rows = parseXlsx(new Uint8Array(await file.arrayBuffer()));
  else if (name.endsWith(".xls")) throw new Error("Old .xls files aren't supported. In Excel, use File → Save As → Excel Workbook (.xlsx) or CSV.");
  else if (name.endsWith(".csv") || name.endsWith(".txt") || file.type.includes("csv")) {
    const buf = new Uint8Array(await file.arrayBuffer());
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch { text = new TextDecoder("windows-1252").decode(buf); } // older Excel CSV exports
    rows = parseCsv(text);
  } else throw new Error("Choose a CSV or Excel (.xlsx) file.");
  if (rows.length < 2) throw new Error("The file needs a header row and at least one row of data.");
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => String(r[i] ?? "").trim());
  return { headers: pad(rows[0]), rows: rows.slice(1).map(pad) };
}

// ---------------------------------------------------------------- matching columns

/** Field key → column index (or -1). Matches header names, including common Tally/Excel names. */
export function guessMapping(kind: ImportKind, headers: string[]): Record<string, number> {
  const used = new Set<number>();
  const m: Record<string, number> = {};
  const h = headers.map(norm);
  for (const f of FIELDS[kind]) {
    let idx = h.findIndex((x, i) => !used.has(i) && f.synonyms.includes(x));
    if (idx < 0) idx = h.findIndex((x, i) => !used.has(i) && x.length > 2 && f.synonyms.some((s) => s.length > 3 && x.includes(s)));
    m[f.key] = idx;
    if (idx >= 0) used.add(idx);
  }
  return m;
}

// ---------------------------------------------------------------- validating

const stateByName = new Map(GST_STATES.map(([c, n]) => [norm(n), c]));
const STATE_ALIASES: Record<string, string> = { orissa: "21", pondicherry: "34", uttaranchal: "05", delhi: "07", newdelhi: "07", jk: "01", jammukashmir: "01", ap: "37", tn: "33", up: "09", mp: "23" };
export function stateCodeFrom(v: string): string {
  const t = v.trim();
  if (!t) return "";
  if (/^\d{1,2}$/.test(t)) return t.padStart(2, "0");
  const code = t.match(/^(\d{2})\s*[-–]/)?.[1];
  if (code) return code;
  const n = norm(t);
  return stateByName.get(n) ?? STATE_ALIASES[n] ?? "?";
}

export type RowResult<T> = { line: number; status: "ok" | "error" | "duplicate"; message?: string; value?: T; label: string };

function cell(row: string[], m: Record<string, number>, key: string) { const i = m[key]; return i >= 0 ? String(row[i] ?? "").trim() : ""; }

/** Validates every row. Rows whose name already exists (in the file above, or saved already) are marked duplicate and skipped. */
export function checkRows(kind: "customers", t: Table, m: Record<string, number>, opts: { existing: string[] }): RowResult<Omit<Customer, "id" | "updatedAt">>[];
export function checkRows(kind: "items", t: Table, m: Record<string, number>, opts: { existing: string[]; rates: number[]; defaultRate: number | null }): RowResult<Omit<Item, "id" | "updatedAt">>[];
export function checkRows(kind: ImportKind, t: Table, m: Record<string, number>, opts: { existing: string[]; rates?: number[]; defaultRate?: number | null }): RowResult<Omit<Customer, "id" | "updatedAt"> | Omit<Item, "id" | "updatedAt">>[] {
  const seen = new Set(opts.existing.map((x) => norm(x)));
  return t.rows.slice(0, MAX_IMPORT_ROWS).map((row, i) => {
    const line = i + 2; // row 1 is the header
    const name = cell(row, m, "name");
    const label = name || `(row ${line})`;
    try {
      if (kind === "customers") {
        const st = stateCodeFrom(cell(row, m, "state"));
        if (st === "?") throw new Error(`State “${cell(row, m, "state")}” not recognised. Use the name (Karnataka) or code (29).`);
        const v = validateCustomer({
          name, contactPerson: cell(row, m, "contactPerson"), gstin: cell(row, m, "gstin").replace(/\s/g, ""), stateCode: st,
          billingAddress: cell(row, m, "billingAddress"), shippingAddress: cell(row, m, "shippingAddress"),
          phone: cell(row, m, "phone"), email: cell(row, m, "email"), notes: cell(row, m, "notes"),
        });
        const key = norm(v.name);
        if (seen.has(key)) return { line, label, status: "duplicate" as const, message: "Already in your customers (or earlier in the file)" };
        seen.add(key);
        return { line, label, status: "ok" as const, value: v };
      }
      const gstRaw = cell(row, m, "gstRate").replace(/%/g, "").trim();
      let gst: number | null = gstRaw === "" ? opts.defaultRate ?? null : Number(gstRaw);
      if (gst !== null && gst > 0 && gst < 1) gst = Math.round(gst * 1000) / 10; // 0.18 from Excel percent cells
      if (gst !== null && Number.isNaN(gst)) throw new Error(`GST “${gstRaw}” is not a number.`);
      if (gst !== null && opts.rates && !opts.rates.includes(gst)) throw new Error(`GST ${gst}% is not one of your rates (${opts.rates.join(", ")}%). Change it in the file, or add the rate in Settings → GST.`);
      const rateRaw = cell(row, m, "rate").replace(/[₹,\s]|rs\.?|inr/gi, "");
      if (rateRaw && Number.isNaN(Number(rateRaw))) throw new Error(`Rate “${cell(row, m, "rate")}” is not a number.`);
      const v = validateItem({
        name, description: cell(row, m, "description"), hsnSac: cell(row, m, "hsnSac").replace(/\s/g, ""),
        unit: cell(row, m, "unit") || "nos", rate: Number(rateRaw || 0), gstRate: gst,
      }, opts.rates ?? []);
      const key = norm(v.name);
      if (seen.has(key)) return { line, label, status: "duplicate" as const, message: "Already in your items (or earlier in the file)" };
      seen.add(key);
      return { line, label, status: "ok" as const, value: v };
    } catch (e) {
      return { line, label, status: "error" as const, message: e instanceof Error ? e.message : String(e) };
    }
  });
}

/** A CSV template with the expected columns and one example row. */
export function templateCsv(kind: ImportKind): string {
  const head = FIELDS[kind].map((f) => f.label);
  const example = kind === "customers"
    ? ["Sharma Traders", "R. Sharma", "29ABCDE1234F1ZW", "Karnataka", "12 MG Road, Mangaluru 575001", "", "+91 98450 00000", "accounts@sharma.example", ""]
    : ["Vitrified tiles 600x600", "Grade A, glossy", "6907", "sqm", "1150", "18"];
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return "\uFEFF" + [head, example].map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
}
