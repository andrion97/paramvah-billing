"use client";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { checkRows, FIELDS, guessMapping, MAX_IMPORT_ROWS, readTable, templateCsv, type ImportKind, type RowResult, type Table } from "@/lib/import";
import { formatINR } from "@/lib/money";
import type { Customer, Item } from "@/lib/records";
import { useStore } from "../StoreProvider";
import { Button, useAction } from "../ui/controls";
import { Modal } from "../ui/modal";

const NOUN: Record<ImportKind, [string, string]> = { customers: ["customer", "customers"], items: ["item", "items"] };

/** Upload → match columns → check rows → import. Nothing is added until the last step, and then all at once. */
export function ImportDialog({ kind, existingNames, onClose, onDone }: { kind: ImportKind; existingNames: string[]; onClose: () => void; onDone: () => void }) {
  const { store, settings } = useStore();
  const { busy, run } = useAction();
  const [file, setFile] = useState<{ name: string; table: Table } | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"pick" | "map" | "done">("pick");
  const [added, setAdded] = useState(0);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [one, many] = NOUN[kind];

  const open = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    try {
      const table = await readTable(f);
      setFile({ name: f.name, table });
      setMap(guessMapping(kind, table.headers));
      setStep("map");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  const results = useMemo((): RowResult<unknown>[] => {
    if (!file || map.name === undefined || map.name < 0 || !settings) return [];
    return kind === "customers"
      ? checkRows("customers", file.table, map, { existing: existingNames })
      : checkRows("items", file.table, map, { existing: existingNames, rates: settings.gst.rates, defaultRate: settings.gst.enabled ? settings.gst.defaultRate : null });
  }, [file, map, kind, existingNames, settings]);
  const ok = results.filter((r) => r.status === "ok");
  const bad = results.filter((r) => r.status === "error");
  const dup = results.filter((r) => r.status === "duplicate");
  const tooMany = (file?.table.rows.length ?? 0) > MAX_IMPORT_ROWS;

  const doImport = () => run("import", async () => {
    const values = ok.map((r) => r.value);
    const n = kind === "customers" ? await store.importCustomers(values as Omit<Customer, "id" | "updatedAt">[]) : await store.importItems(values as Omit<Item, "id" | "updatedAt">[]);
    setAdded(n); setStep("done"); onDone();
  });

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([templateCsv(kind)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `${many}-template.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const preview = (r: RowResult<unknown>) => {
    if (r.status !== "ok" || !r.value) return r.message;
    if (kind === "items") { const v = r.value as Item; return [v.unit, formatINR(v.rate), v.gstRate !== null ? `GST ${v.gstRate}%` : "", v.hsnSac].filter(Boolean).join(" · "); }
    const v = r.value as Customer; return [v.gstin || "Unregistered", v.phone, v.billingAddress.split("\n")[0]].filter(Boolean).join(" · ");
  };

  return (
    <Modal open onClose={onClose} wide title={`Import ${many}`} footer={
      step === "map" ? <>
        <Button onClick={() => { setStep("pick"); setFile(null); }}>Choose another file</Button>
        <Button variant="primary" disabled={!ok.length} loading={busy === "import"} busyText="Importing…" onClick={doImport}>
          Import {ok.length} {ok.length === 1 ? one : many}</Button>
      </> : step === "done" ? <Button variant="primary" onClick={onClose}>Done</Button> : undefined}>
      {step === "pick" ? (
        <div className="space-y-4">
          <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void open(e.dataTransfer.files[0]); }}
            className={`grid place-items-center rounded-xl border-2 border-dashed px-4 py-10 text-center ${drag ? "border-accent bg-accent-soft" : "border-[#c9c9d2] bg-[#fafafb]"}`}>
            <FileSpreadsheet className="mb-2 size-8 text-muted" />
            <p className="mb-3 text-[14px]">Drop a <b>CSV</b> or <b>Excel (.xlsx)</b> file here</p>
            <Button variant="primary" onClick={() => input.current?.click()}><Upload className="size-4" />Choose file</Button>
            <input ref={input} type="file" hidden accept=".csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          {error ? <div role="alert" className="rounded-lg bg-[#fdf1f0] px-3 py-2.5 text-[13px] text-[#8a1f17]">{error}</div> : null}
          <div className="text-[13px] text-muted">
            <p>The first row should be column names. We match common names automatically (for example “Party Name”, “GST No.”, “Mobile”, “HSN Code”, “Selling Price”) and you can fix any match before importing.</p>
            <p className="mt-2">Exporting from Tally or another app? Export the ledger or stock list to Excel, then import it here. Up to {MAX_IMPORT_ROWS.toLocaleString("en-IN")} rows at a time.</p>
            <button type="button" className="mt-2 inline-flex items-center gap-1.5 font-semibold text-accent" onClick={downloadTemplate}><Download className="size-4" />Download a template</button>
          </div>
        </div>
      ) : step === "map" && file ? (
        <div className="space-y-4">
          <p className="text-[13px] text-muted"><b className="text-ink">{file.name}</b> · {file.table.rows.length} row{file.table.rows.length === 1 ? "" : "s"}{tooMany ? ` (only the first ${MAX_IMPORT_ROWS} are imported)` : ""}</p>
          <div>
            <h3 className="mb-2 text-[14px] font-semibold">Match columns</h3>
            <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {FIELDS[kind].map((f) => (
                <label key={f.key} className="block text-[13px]">
                  <span className="font-semibold">{f.label}{f.required ? <span className="text-[#b3261e]"> *</span> : null}</span>
                  <select className="input mt-1" value={map[f.key] ?? -1} onChange={(e) => setMap((m) => ({ ...m, [f.key]: Number(e.target.value) }))}>
                    <option value={-1}>— Not in file —</option>
                    {file.table.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </select>
                </label>
              ))}
            </div>
            {map.name < 0 ? <p className="mt-2 text-[13px] text-[#b3261e]">Choose which column has the {kind === "items" ? "item name" : "customer name"}.</p> : null}
          </div>

          {results.length ? (
            <div>
              <div className="mb-2 flex flex-wrap gap-2 text-[13px]">
                <span className="rounded-full bg-[#e6f4ec] px-2.5 py-0.5 font-semibold text-[#1f8a4c]">{ok.length} ready</span>
                {dup.length ? <span className="rounded-full bg-[#ececf0] px-2.5 py-0.5 font-semibold text-[#4a4a55]">{dup.length} already exist — skipped</span> : null}
                {bad.length ? <span className="rounded-full bg-[#fdecea] px-2.5 py-0.5 font-semibold text-[#b3261e]">{bad.length} with problems — skipped</span> : null}
              </div>
              <div className="max-h-[42vh] overflow-auto rounded-lg border border-line text-[13px]">
                {[...bad, ...dup, ...ok].slice(0, 300).map((r) => (
                  <div key={r.line} className="flex items-start gap-3 border-t border-line px-3 py-2 first:border-t-0">
                    <span className="w-12 shrink-0 text-muted tabular-nums">Row {r.line}</span>
                    {r.status === "ok" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#1f8a4c]" /> : <AlertTriangle className={`mt-0.5 size-4 shrink-0 ${r.status === "error" ? "text-[#b3261e]" : "text-muted"}`} />}
                    <div className="min-w-0 flex-1"><b>{r.label}</b> <span className={r.status === "error" ? "text-[#b3261e]" : "text-muted"}>— {preview(r)}</span></div>
                  </div>
                ))}
              </div>
              {bad.length ? <p className="mt-2 text-xs text-muted">Rows with problems are left out. Fix them in your file and import it again — rows already added are skipped as duplicates.</p> : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="py-6 text-center">
          <CheckCircle2 className="mx-auto mb-2 size-12 text-[#1f8a4c]" />
          <p className="text-lg font-bold">{added} {added === 1 ? one : many} added</p>
          {bad.length || dup.length ? <p className="text-muted">{[bad.length ? `${bad.length} with problems` : "", dup.length ? `${dup.length} already existed` : ""].filter(Boolean).join(", ")} — not imported.</p> : null}
        </div>
      )}
    </Modal>
  );
}
