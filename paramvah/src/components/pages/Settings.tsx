"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { GST_STATES } from "@/lib/gst";
import { DOC_TYPES, PATTERNS, formatDocNo, type DocType } from "@/lib/numbering";
import { fyOf, todayIso } from "@/lib/dates";
import type { SectionKey, Settings as SettingsT } from "@/lib/settings";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { Button, Field, Skeleton, Toggle, useAction } from "../ui/controls";
import { LetterheadTab } from "./LetterheadTab";
import { LayoutEditor } from "../layout/LayoutEditor";
import { DataTab } from "./DataTab";
import { TeamTab } from "./TeamTab";
import { WorkspaceTab } from "./WorkspaceTab";

const TABS: [string, string, number?][] = [
  ["business", "Business"], ["bank", "Bank"], ["gst", "GST"], ["numbering", "Numbering"], ["terms", "Terms"],
  ["appearance", "Appearance"], ["letterhead", "Letterhead"], ["layout-quotation", "Quotation layout"], ["layout-invoice", "Invoice layout"],
  ["workspace", "Workspace & logo"], ["team", "Team"], ["data", "Data & privacy"],
];

export function SettingsPage() {
  const { settings, allowed } = useStore();
  const [tab, setTab] = useState("business");
  const layoutDirty = useRef(false);
  const onDirtyChange = useCallback((d: boolean) => { layoutDirty.current = d; }, []);

  useEffect(() => {
    const fromHash = () => { const h = location.hash.slice(1); if (TABS.some((t) => t[0] === h)) setTab(h); };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  // Keep the active tab visible on phones, where the tab bar scrolls sideways.
  useEffect(() => { document.querySelector('[role="tab"][aria-selected="true"]')?.scrollIntoView({ inline: "center", block: "nearest" }); }, [tab]);

  const pick = (t: string) => {
    if (t === tab) return;
    if (layoutDirty.current && !window.confirm("You have unsaved layout changes. Leave without saving?")) return;
    layoutDirty.current = false;
    setTab(t); history.replaceState(null, "", `#${t}`);
  };

  return (
    <>
      <PageHeader title="Settings" />
      <PageBody wide={tab.startsWith("layout")}>
        <div role="tablist" hidden={!allowed("settings")} className="mb-4.5 flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]">
          {TABS.map(([id, label, phase]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => pick(id)}
              className={`-mb-px border-b-2 px-3.5 py-2.5 font-semibold whitespace-nowrap ${tab === id ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {label}{phase ? <span className="ml-1.5 rounded-full bg-[#ececf0] px-1.5 text-[10px] text-muted">Phase {phase}</span> : null}
            </button>
          ))}
        </div>
        {!allowed("settings") ? (
          <div className="card text-[14px]"><h2 className="mb-1 text-[15px] font-semibold">Settings are managed by your owner or admin</h2>
            <p className="text-muted">Your role in this workspace lets you use documents but not change business details, layouts, numbering or the team. Ask the workspace owner if something needs changing.</p></div>
        ) : null}
        {!allowed("settings") ? (
          <div className="mt-4"><DataTab /></div>
        ) : !settings ? (
          <div className="card space-y-3"><Skeleton className="w-48" /><Skeleton /><Skeleton /><Skeleton className="w-1/2" /></div>
        ) : tab === "business" ? <BusinessForm s={settings} />
          : tab === "bank" ? <BankForm s={settings} />
          : tab === "gst" ? <GstForm s={settings} />
          : tab === "numbering" ? <NumberingForm s={settings} />
          : tab === "terms" ? <TermsForm s={settings} />
          : tab === "appearance" ? <AppearanceForm s={settings} />
          : tab === "letterhead" ? <LetterheadTab />
          : tab === "workspace" ? <WorkspaceTab />
          : tab === "team" ? <TeamTab />
          : tab === "data" ? <DataTab />
          : <LayoutEditor key={tab} docType={tab === "layout-quotation" ? "quotation" : "invoice"} onDirtyChange={onDirtyChange} />}
      </PageBody>
    </>
  );
}

/** Shared save logic for one settings section. */
function useSection<K extends SectionKey>(section: K, initial: SettingsT[K]) {
  const { store, setSettings } = useStore();
  const [v, setV] = useState<SettingsT[K]>(initial);
  const { busy, run } = useAction();
  const set = (k: string, val: unknown) => setV((x) => ({ ...x, [k]: val }));
  const save = (override?: SettingsT[K]) =>
    run("save", async () => { const s = await store.saveSettings(section, override ?? v); setSettings(s); setV(s[section]); }, "Saved");
  return { v, setV, set, save, saving: busy === "save" };
}

function FormCard({ title, sub, children, onSave, saving, extra }: { title: string; sub: string; children: React.ReactNode; onSave: () => unknown; saving: boolean; extra?: React.ReactNode }) {
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); onSave(); }} noValidate>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mb-4 text-[13px] text-muted">{sub}</p>
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">{children}</div>
      {extra}
      <div className="mt-4.5 flex justify-end gap-2.5 border-t border-line pt-4">
        <Button type="submit" variant="primary" loading={saving} busyText="Saving…">Save</Button>
      </div>
    </form>
  );
}

const T = (props: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; upper?: boolean; readOnly?: boolean; inputMode?: "numeric" | "email" | "tel"; type?: string }) => (
  <input id={props.id} className={`input ${props.upper ? "uppercase" : ""}`} value={props.value ?? ""} placeholder={props.placeholder} readOnly={props.readOnly}
    inputMode={props.inputMode} type={props.type ?? "text"} onChange={(e) => props.onChange(e.target.value)} />
);

function BusinessForm({ s }: { s: SettingsT }) {
  const f = useSection("business", s.business);
  const row = (k: keyof SettingsT["business"], label: string, o: Partial<Parameters<typeof T>[0]> & { help?: string; full?: boolean } = {}) => (
    <Field label={label} help={o.help} full={o.full}>{(id) => <T id={id} value={f.v[k]} onChange={(x) => f.set(k, x)} {...o} />}</Field>
  );
  return (
    <FormCard title="Business details" sub="Printed on documents and used for GST. Your letterhead design is not changed by these." onSave={() => f.save()} saving={f.saving}>
      {row("legalName", "Legal name")}{row("tradeName", "Trade name")}
      {row("addressLine1", "Address line 1", { full: true })}{row("addressLine2", "Address line 2", { full: true })}
      {row("city", "City / town")}{row("pin", "PIN code", { inputMode: "numeric" })}
      <Field label="State" help="Set automatically from the GSTIN.">{(id) => (
        <select id={id} className="input" value={f.v.stateCode} onChange={(e) => f.set("stateCode", e.target.value)}>
          {GST_STATES.map(([c, n]) => <option key={c} value={c}>{c} – {n}</option>)}
        </select>)}</Field>
      {row("gstin", "GSTIN", { upper: true })}
      {row("pan", "PAN", { readOnly: true, help: "Taken from the GSTIN." })}
      {row("phone", "Phone", { inputMode: "tel" })}{row("email", "Email", { inputMode: "email" })}{row("website", "Website")}
      {row("signatoryName", "Signatory name", { placeholder: "Printed under the signature" })}{row("signatoryTitle", "Signatory title")}
    </FormCard>
  );
}

function BankForm({ s }: { s: SettingsT }) {
  const f = useSection("bank", s.bank);
  const row = (k: Exclude<keyof SettingsT["bank"], "showUpiQr">, label: string, o: Partial<Parameters<typeof T>[0]> = {}) => (
    <Field label={label}>{(id) => <T id={id} value={f.v[k]} onChange={(x) => f.set(k, x)} {...o} />}</Field>
  );
  return (
    <FormCard title="Bank details" sub="Printed in the bank details section of invoices." onSave={() => f.save()} saving={f.saving}>
      {row("accountName", "Account name")}{row("accountNumber", "Account number", { inputMode: "numeric" })}
      {row("ifsc", "IFSC", { upper: true, placeholder: "e.g. SBIN0001234" })}{row("bankName", "Bank name")}
      {row("branch", "Branch")}{row("upiId", "UPI ID (optional)", { placeholder: "name@bank" })}
      <div className="sm:col-span-2">
        <Toggle checked={f.v.showUpiQr !== false} onChange={(x) => f.set("showUpiQr", x)} label="Print a “scan to pay” UPI QR code on invoices" />
        <p className="help mt-1">Customers scan it with any UPI app (GPay, PhonePe, Paytm, BHIM); the invoice amount and number are filled in for them. Needs a UPI ID above and the bank details section turned on in the invoice layout.</p>
      </div>
    </FormCard>
  );
}

function GstForm({ s }: { s: SettingsT }) {
  const f = useSection("gst", s.gst);
  const [ratesText, setRatesText] = useState(s.gst.rates.join(", "));
  const parsed = ratesText.split(",").filter((x) => x.trim() !== "").map((x) => Number(x.trim())).filter((n) => isFinite(n) && n >= 0 && n <= 100);
  return (
    <FormCard title="GST" sub="Same state as the customer → CGST + SGST. Different state → IGST. Worked out per document from the customer's state."
      onSave={() => f.save({ ...f.v, rates: parsed })} saving={f.saving}
      extra={<div className="mt-4 rounded-lg bg-[#eef3fb] px-3.5 py-3 text-[13px] text-[#24406b]">Please confirm the right rate and SAC code for each type of work with your CA; you can set them per item.</div>}>
      <Toggle checked={f.v.enabled} onChange={(x) => f.set("enabled", x)} label="Charge GST" help="Turn off if you are not registered." />
      <Field label="Registration type">{(id) => (
        <select id={id} className="input" value={f.v.registrationType} onChange={(e) => f.set("registrationType", e.target.value)}>
          <option value="regular">Regular (Tax Invoice)</option><option value="composition">Composition (Bill of Supply)</option><option value="unregistered">Not registered</option>
        </select>)}</Field>
      <Field label="Code column name">{(id) => (
        <select id={id} className="input" value={f.v.codeLabel} onChange={(e) => f.set("codeLabel", e.target.value)}>
          <option value="SAC">SAC (services)</option><option value="HSN">HSN (goods)</option><option value="HSN/SAC">HSN/SAC (both)</option>
        </select>)}</Field>
      <Field label="GST rates you use (%)" help="Comma separated, e.g. 0, 5, 18, 40">{(id) => <T id={id} value={ratesText} onChange={setRatesText} />}</Field>
      <Field label="Default rate">{(id) => (
        <select id={id} className="input" value={f.v.defaultRate} onChange={(e) => f.set("defaultRate", Number(e.target.value))}>
          {parsed.map((r) => <option key={r} value={r}>{r}%</option>)}
        </select>)}</Field>
      <Field label="Default HSN/SAC code" help="Pre-filled on new items, e.g. 9954 for construction services">{(id) => <T id={id} value={f.v.defaultCode} onChange={(x) => f.set("defaultCode", x)} inputMode="numeric" />}</Field>
      <Toggle checked={f.v.roundOff} onChange={(x) => f.set("roundOff", x)} label="Round the grand total to the nearest rupee" />
    </FormCard>
  );
}

function NumberingForm({ s }: { s: SettingsT }) {
  const { store } = useStore();
  const f = useSection("numbering", s.numbering);
  const { busy, run } = useAction();
  const [next, setNext] = useState<Record<DocType, string>>({ quotation: "", invoice: "", credit_note: "" });
  const [startAt, setStartAt] = useState<Record<DocType, string>>({ quotation: "", invoice: "", credit_note: "" });
  const fy = fyOf(todayIso());

  useEffect(() => {
    DOC_TYPES.forEach((t) =>
      store.nextNumber(t, todayIso()).then((r) => setNext((x) => ({ ...x, [t]: r.docNo }))).catch(() => setNext((x) => ({ ...x, [t]: "—" }))));
  }, [store, s.numbering]);

  const block = (t: DocType, label: string) => {
    const cfg = f.v[t];
    const sample = formatDocNo(cfg, fy, 1);
    const tooLong = t !== "quotation" && formatDocNo(cfg, fy, 9999).length > 16;
    const upd = (k: string, val: unknown) => f.setV((x) => ({ ...x, [t]: { ...x[t], [k]: val } }));
    return (
      <section className="card" key={t}>
        <h2 className="text-[15px] font-semibold">{label}</h2>
        <p className="mb-4 text-[13px] text-muted">Restarts at 1 every April. A number is given out only when a document is saved, so there are no gaps.</p>
        <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
          <Field label="Prefix">{(id) => <T id={id} value={cfg.prefix} onChange={(x) => upd("prefix", x.toUpperCase())} upper />}</Field>
          <Field label="Format">{(id) => (
            <select id={id} className="input" value={cfg.pattern} onChange={(e) => upd("pattern", e.target.value)}>
              {PATTERNS.map(([p, l]) => <option key={p} value={p}>{l}</option>)}
            </select>)}</Field>
          <Field label="Digits">{(id) => (
            <select id={id} className="input" value={cfg.padding} onChange={(e) => upd("padding", Number(e.target.value))}>
              {[3, 4, 5].map((n) => <option key={n} value={n}>{n} ({"1".padStart(n, "0")})</option>)}
            </select>)}</Field>
          <Field label="Looks like" error={tooLong ? "Too long: GST allows 16 characters for invoice and credit note numbers." : undefined}>{() => (
            <div><span className="inline-block rounded-lg border border-line bg-[#f6f6f8] px-2.5 py-1.5 font-mono">{sample}</span></div>)}</Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-line pt-3.5">
          <span className="text-muted">Next number this financial year:</span>
          {next[t] ? <b>{next[t]}</b> : <Skeleton className="w-28" />}
          <span className="flex-1" />
          <input className="input w-28!" type="number" min={1} placeholder="Start at" aria-label={`Start ${label.toLowerCase()} at`}
            value={startAt[t]} onChange={(e) => setStartAt((x) => ({ ...x, [t]: e.target.value }))} />
          <Button size="sm" type="button" loading={busy === t} disabled={!startAt[t]}
            onClick={() => run(t, async () => {
              const r = await store.setNextNumber(t, Math.floor(Number(startAt[t])), todayIso());
              setNext((x) => ({ ...x, [t]: r.docNo })); setStartAt((x) => ({ ...x, [t]: "" }));
            }, "Next number updated")}>Set</Button>
        </div>
      </section>
    );
  };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void f.save(); }}>
      {block("quotation", "Quotations")}{block("invoice", "Invoices")}{block("credit_note", "Credit notes")}
      <div className="rounded-lg bg-[#eef3fb] px-3.5 py-3 text-[13px] text-[#24406b]">Invoice and credit note numbers must be unique in the financial year and at most 16 characters (GST rules 46 and 53). The database enforces uniqueness.</div>
      <div className="flex justify-end"><Button type="submit" variant="primary" loading={f.saving} busyText="Saving…">Save formats</Button></div>
    </form>
  );
}

function TermsForm({ s }: { s: SettingsT }) {
  const f = useSection("terms", s.terms);
  return (
    <FormCard title="Default terms" sub="Pre-filled on new documents; you can still edit them per document." onSave={() => f.save()} saving={f.saving}>
      <Field label="Quotation terms" full>{(id) => <textarea id={id} className="input min-h-28" value={f.v.quotation} onChange={(e) => f.set("quotation", e.target.value)} />}</Field>
      <Field label="Invoice terms" full>{(id) => <textarea id={id} className="input min-h-28" value={f.v.invoice} onChange={(e) => f.set("invoice", e.target.value)} />}</Field>
      <Field label="Quotation valid for (days)">{(id) => <T id={id} type="number" value={String(f.v.quotationValidityDays)} onChange={(x) => f.set("quotationValidityDays", Number(x))} />}</Field>
      <Field label="Invoice due after (days)">{(id) => <T id={id} type="number" value={String(f.v.invoiceDueDays)} onChange={(x) => f.set("invoiceDueDays", Number(x))} />}</Field>
    </FormCard>
  );
}

function AppearanceForm({ s }: { s: SettingsT }) {
  const f = useSection("appearance", s.appearance);
  const presets = ["#B3080B", "#2B2B2E", "#0B6E4F", "#1F4E9C", "#6A2C91", "#C2410C"];
  const live = (k: "accentColor" | "darkColor", c: string) => {
    f.set(k, c);
    document.documentElement.style.setProperty(k === "accentColor" ? "--accent" : "--dark", c);
  };
  return (
    <FormCard title="Appearance" sub="The accent colour is used in the app and for titles and highlights in PDFs." onSave={() => f.save()} saving={f.saving}
      extra={<div className="mt-4 flex items-center gap-2"><span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-accent">Accent preview</span><Button type="button" size="sm" variant="primary">Button</Button></div>}>
      <Field label="Accent colour">{(id) => (
        <div className="flex flex-wrap items-center gap-2">
          <input id={id} type="color" value={f.v.accentColor} onChange={(e) => live("accentColor", e.target.value)} className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent p-0" />
          {presets.map((p) => (
            <button key={p} type="button" aria-label={`Use ${p}`} onClick={() => live("accentColor", p)}
              className={`size-7.5 rounded-lg border-2 border-white ${f.v.accentColor.toLowerCase() === p.toLowerCase() ? "ring-2 ring-ink" : "ring-1 ring-line"}`} style={{ background: p }} />
          ))}
        </div>)}</Field>
      <Field label="Table header colour" help="Used for the item table header row.">{(id) => (
        <input id={id} type="color" value={f.v.darkColor} onChange={(e) => live("darkColor", e.target.value)} className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent p-0" />)}</Field>
    </FormCard>
  );
}
