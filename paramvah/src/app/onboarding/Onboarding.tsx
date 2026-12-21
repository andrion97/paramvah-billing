"use client";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Loader2, LogOut, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { PdfPreview } from "@/components/pdf/PdfPreview";
import { useQueryParam } from "@/components/auth/useQuery";
import { createWorkspace, myWorkspaces, rememberWorkspace } from "@/lib/account";
import { APP_NAME } from "@/lib/brand";
import { GST_STATES, isValidGstin } from "@/lib/gst";
import { loadFonts, logoToPng } from "@/lib/image";
import { A4 } from "@/lib/pdf/model";
import { defaultSettings, validateSection, type Settings } from "@/lib/settings";
import { createLiveStore } from "@/lib/store/live";
import { getSupabase } from "@/lib/supabase/client";

const STEPS = ["Business", "Brand", "Documents", "Review"];
const PRESETS = ["#1F4E9C", "#B3080B", "#0B6E4F", "#6A2C91", "#C2410C", "#2B2B2E"];

export function Onboarding() {
  const router = useRouter();
  const isNew = useQueryParam("new") === "1";
  const [step, setStep] = useState(0);
  const [s, setS] = useState<Settings>(() => defaultSettings());
  const [logo, setLogo] = useState<{ png: Uint8Array; url: string; colors: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<Uint8Array | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null); // set once the workspace exists (so a retry doesn't create a second one)
  const [checking, setChecking] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  // Already in a workspace and not creating another one → go to the app. Pre-fill the email.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data }, list] = await Promise.all([getSupabase().auth.getUser(), myWorkspaces().catch(() => [])]);
      if (cancelled) return;
      if (list.length && !new URLSearchParams(window.location.search).get("new")) { router.replace("/app"); return; }
      const email = data.user?.email ?? "";
      setS((x) => ({ ...x, business: { ...x.business, email: x.business.email || email } }));
      setChecking(false);
    })().catch((e) => { if (!cancelled) { setError((e as Error).message); setChecking(false); } });
    return () => { cancelled = true; };
  }, [router]);

  const b = s.business;
  const setB = (k: keyof Settings["business"], v: string) => setS((x) => {
    const business = { ...x.business, [k]: v };
    if (k === "gstin" && isValidGstin(v)) business.stateCode = v.toUpperCase().slice(0, 2);
    return { ...x, business };
  });
  const reg = s.gst.registrationType;

  const stepError = useMemo(() => {
    try {
      if (step === 0) {
        if (!b.tradeName.trim()) return "Enter your business name.";
        if (reg !== "unregistered" && !b.gstin.trim()) return "Enter your GSTIN, or choose “Not registered”.";
        validateSection("business", { ...b, legalName: b.legalName || b.tradeName });
        if (!b.addressLine1.trim()) return "Enter your address.";
      }
      if (step === 2) validateSection("numbering", s.numbering);
      return null;
    } catch (e) { return (e as Error).message; }
  }, [step, b, reg, s.numbering]);

  // Build a sample invoice on the generated letterhead for the Review step.
  useEffect(() => {
    if (step !== 3) return;
    let cancelled = false;
    (async () => {
      const [{ buildLetterhead }, { renderPdf }, { sampleModel }] = await Promise.all([import("@/lib/pdf/builder"), import("@/lib/pdf/render"), import("@/lib/pdf/sample")]);
      const lh = await buildLetterhead({ business: { ...b, legalName: b.legalName || b.tradeName }, accent: s.appearance.accentColor, dark: s.appearance.darkColor, logoPng: logo?.png, fonts: await loadFonts() });
      const pdf = await renderPdf({ model: { ...sampleModel({ ...s, business: { ...b, legalName: b.legalName || b.tradeName } }, 6), title: s.gst.registrationType === "regular" ? "TAX INVOICE (SAMPLE)" : "INVOICE (SAMPLE)" }, page: A4, margins: lh.margins, letterhead: lh.pdf });
      if (!cancelled) setPreview(pdf);
    })().catch((e) => { if (!cancelled) setError(`Preview failed: ${(e as Error).message}`); });
    return () => { cancelled = true; };
  }, [step, b, s, logo]);

  const pickLogo = async (f: File | undefined) => {
    if (!f) return;
    setError(null); setBusy("logo");
    try {
      const r = await logoToPng(f);
      if (logo) URL.revokeObjectURL(logo.url);
      setLogo({ png: r.png, colors: r.colors, url: URL.createObjectURL(new Blob([r.png as BlobPart], { type: "image/png" })) });
      if (r.colors[0]) setS((x) => ({ ...x, appearance: { ...x.appearance, accentColor: r.colors[0] } }));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  };

  const finish = async () => {
    setError(null); setBusy("create");
    try {
      const business = validateSection("business", { ...b, legalName: b.legalName || b.tradeName });
      const settings: Settings = {
        ...s, business,
        gst: { ...s.gst, enabled: reg !== "unregistered" },
        bank: { ...s.bank, accountName: s.bank.accountName || business.legalName },
      };
      const id = orgId ?? (await createWorkspace(business.tradeName || business.legalName, settings));
      setOrgId(id);
      const store = createLiveStore({ id, name: business.tradeName, role: "owner" });
      let logoPath = "";
      if (logo) {
        logoPath = await store.uploadLogo(logo.png);
        await store.saveSettings("appearance", { ...settings.appearance, logoPath });
      }
      if (!(await store.listLetterheads()).length) {
        const { buildLetterhead } = await import("@/lib/pdf/builder");
        const lh = await buildLetterhead({ business, accent: settings.appearance.accentColor, dark: settings.appearance.darkColor, logoPng: logo?.png, fonts: await loadFonts() });
        await store.addLetterhead({ label: "Letterhead (made from your logo)", sourceType: "builder", pdf: lh.pdf, page: A4, margins: lh.margins, makeActive: true });
      }
      rememberWorkspace(id);
      router.replace("/app");
    } catch (e) {
      setError(`${(e as Error).message}${orgId ? " Your workspace was created; click “Create workspace” again to finish the remaining steps." : ""}`);
    } finally { setBusy(null); }
  };

  if (checking) return <div className="grid min-h-screen place-items-center text-muted"><Loader2 className="size-5 animate-spin" /></div>;

  const field = (k: keyof Settings["business"], label: string, opts: { placeholder?: string; full?: boolean; upper?: boolean; type?: string; help?: string } = {}) => (
    <label className={`block ${opts.full ? "sm:col-span-2" : ""}`}><span className="label">{label}</span>
      <input className={`input mt-1.5 ${opts.upper ? "uppercase" : ""}`} type={opts.type ?? "text"} placeholder={opts.placeholder} value={b[k]} onChange={(e) => setB(k, e.target.value)} />
      {opts.help ? <span className="help mt-1 block">{opts.help}</span> : null}</label>
  );

  return (
    <main className="min-h-screen bg-canvas px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-[10px] bg-[#1F4E9C] font-bold text-white">{APP_NAME[0]}</div>
          <div className="flex-1"><b>{isNew ? "New workspace" : `Welcome to ${APP_NAME}`}</b><div className="text-[13px] text-muted">Set up your business in about two minutes.</div></div>
          {isNew ? <Link href="/app" className="text-[13px] font-semibold text-muted">Cancel</Link>
            : <button className="inline-flex items-center gap-1 text-[13px] text-muted" onClick={async () => { await getSupabase().auth.signOut(); router.replace("/login"); }}><LogOut className="size-3.5" />Sign out</button>}
        </div>

        <ol className="mb-5 flex gap-2" aria-label="Setup steps">
          {STEPS.map((t, i) => (
            <li key={t} className="flex-1">
              <div className={`h-1.5 rounded-full ${i <= step ? "bg-[#1F4E9C]" : "bg-[#dedee4]"}`} />
              <div className={`mt-1.5 text-[12px] font-semibold ${i === step ? "text-ink" : "text-muted"}`}>{i < step ? <Check className="mr-0.5 inline size-3" /> : null}{t}</div>
            </li>
          ))}
        </ol>

        <div className="card">
          {error ? <div role="alert" className="mb-4 rounded-lg bg-[#fdf1f0] px-3 py-2.5 text-[13px] text-[#8a1f17]">{error}</div> : null}

          {step === 0 ? (
            <>
              <h1 className="text-lg font-bold">Your business</h1>
              <p className="mb-4 text-[13px] text-muted">Printed on your quotations and invoices. You can change everything later in Settings.</p>
              <div className="grid gap-3.5 sm:grid-cols-2">
                {field("tradeName", "Business name", { full: true, placeholder: "e.g. Sharma Electricals" })}
                {field("legalName", "Legal name (if different)", { full: true, placeholder: "As on your GST certificate" })}
                <div className="sm:col-span-2"><span className="label">GST registration</span>
                  <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                    {([["regular", "Regular", "Tax invoices with GST"], ["composition", "Composition", "Bill of supply"], ["unregistered", "Not registered", "Invoices without GST"]] as const).map(([v, l, d]) => (
                      <button key={v} type="button" onClick={() => setS((x) => ({ ...x, gst: { ...x.gst, registrationType: v } }))}
                        className={`rounded-lg border px-3 py-2 text-left ${reg === v ? "border-[#1F4E9C] bg-[#eef3fb]" : "border-line bg-white hover:bg-[#fafafb]"}`}>
                        <b className="block text-[13.5px]">{l}</b><span className="text-[12px] text-muted">{d}</span></button>
                    ))}
                  </div></div>
                {reg !== "unregistered" ? field("gstin", "GSTIN", { upper: true, placeholder: "15 characters", help: "Your state is filled in from it." }) : null}
                <label className="block"><span className="label">State</span>
                  <select className="input mt-1.5" value={b.stateCode} disabled={reg !== "unregistered" && isValidGstin(b.gstin)} onChange={(e) => setB("stateCode", e.target.value)}>
                    <option value="">Choose…</option>{GST_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
                {field("addressLine1", "Address", { full: true, placeholder: "Building, street" })}
                {field("addressLine2", "Area / landmark (optional)", { full: true })}
                {field("city", "City / town")}
                {field("pin", "PIN code")}
                {field("phone", "Phone", { type: "tel" })}
                {field("email", "Business email", { type: "email" })}
                {field("website", "Website (optional)", { full: true })}
              </div>
            </>
          ) : step === 1 ? (
            <>
              <h1 className="text-lg font-bold">Your brand</h1>
              <p className="mb-4 text-[13px] text-muted">Add your logo and we&apos;ll design a letterhead from it. No logo? Skip this — your name is used instead.</p>
              <div className="flex flex-wrap items-center gap-4">
                <button type="button" onClick={() => fileRef.current?.click()}
                  className="grid size-32 place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-[#c9c9d2] bg-white hover:border-[#1F4E9C]">
                  {busy === "logo" ? <Loader2 className="size-6 animate-spin text-muted" /> : logo ? <img src={logo.url} alt="Your logo" className="max-h-28 max-w-28 object-contain" />
                    : <span className="text-center text-[12px] text-muted"><ImagePlus className="mx-auto mb-1 size-6" />Upload logo</span>}
                </button>
                <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => pickLogo(e.target.files?.[0])} />
                <div className="min-w-56 flex-1">
                  <span className="label">Brand colour</span>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {[...new Set([...(logo?.colors ?? []), ...PRESETS])].slice(0, 8).map((c) => (
                      <button key={c} type="button" aria-label={`Use colour ${c}`} onClick={() => setS((x) => ({ ...x, appearance: { ...x.appearance, accentColor: c } }))}
                        className={`size-8 rounded-lg border-2 border-white ${s.appearance.accentColor === c ? "ring-2 ring-ink" : "ring-1 ring-line"}`} style={{ background: c }} />
                    ))}
                    <input type="color" aria-label="Pick any colour" value={s.appearance.accentColor} onChange={(e) => setS((x) => ({ ...x, appearance: { ...x.appearance, accentColor: e.target.value.toUpperCase() } }))} className="h-8 w-10 cursor-pointer border-0 bg-transparent p-0" />
                  </div>
                  {logo?.colors.length ? <p className="help mt-2"><Sparkles className="mr-1 inline size-3.5" />The first colours come from your logo.</p> : null}
                </div>
              </div>
              <p className="help mt-4">PNG, JPG, WebP or SVG up to 5 MB. Already have a letterhead PDF? You can upload it later in Settings → Letterhead.</p>
            </>
          ) : step === 2 ? (
            <>
              <h1 className="text-lg font-bold">Your documents</h1>
              <p className="mb-4 text-[13px] text-muted">Numbers restart every April. You can continue from an existing number later in Settings → Numbering.</p>
              <div className="grid gap-3.5 sm:grid-cols-2">
                {(["quotation", "invoice"] as const).map((t) => (
                  <label key={t} className="block"><span className="label">{t === "quotation" ? "Quotation prefix" : "Invoice prefix"}</span>
                    <input className="input mt-1.5 uppercase" value={s.numbering[t].prefix} onChange={(e) => setS((x) => ({ ...x, numbering: { ...x.numbering, [t]: { ...x.numbering[t], prefix: e.target.value.toUpperCase() } } }))} />
                    <span className="help mt-1 block">First one: <b className="font-mono">{s.numbering[t].prefix}/26-27/0001</b></span></label>
                ))}
                {reg === "regular" ? (
                  <>
                    <label className="block"><span className="label">Usual GST rate</span>
                      <select className="input mt-1.5" value={s.gst.defaultRate} onChange={(e) => setS((x) => ({ ...x, gst: { ...x.gst, defaultRate: Number(e.target.value) } }))}>
                        {s.gst.rates.map((r) => <option key={r} value={r}>{r}%</option>)}</select></label>
                    <label className="block"><span className="label">Usual HSN/SAC code (optional)</span>
                      <input className="input mt-1.5" inputMode="numeric" placeholder="e.g. 9954" value={s.gst.defaultCode} onChange={(e) => setS((x) => ({ ...x, gst: { ...x.gst, defaultCode: e.target.value.replace(/\D/g, "").slice(0, 8) } }))} /></label>
                  </>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <h1 className="text-lg font-bold">Here&apos;s your first invoice</h1>
              <p className="mb-4 text-[13px] text-muted">A sample on the letterhead we made for you. You can switch designs, upload your own letterhead or change any detail later.</p>
              {preview ? <PdfPreview key={preview.length} bytes={preview} fileName="sample-invoice.pdf" maxPages={1} /> : <div className="grid h-64 place-items-center text-muted"><Loader2 className="size-5 animate-spin" /></div>}
            </>
          )}

          <div className="mt-6 flex items-center gap-2 border-t border-line pt-4">
            {step > 0 ? <button type="button" onClick={() => { setStep(step - 1); setError(null); }} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-semibold text-muted hover:bg-black/5"><ArrowLeft className="size-4" />Back</button> : null}
            <span className="flex-1 text-right text-[12.5px] text-[#b3261e]">{step < 3 ? stepError : null}</span>
            {step < 3 ? (
              <button type="button" disabled={!!stepError || busy === "logo"} onClick={() => { setStep(step + 1); setError(null); }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F4E9C] px-4 py-2 font-semibold text-white disabled:opacity-50">{step === 1 && !logo ? "Skip" : "Next"}<ArrowRight className="size-4" /></button>
            ) : (
              <button type="button" disabled={busy === "create"} onClick={finish}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1F4E9C] px-4 py-2 font-semibold text-white disabled:opacity-60">
                {busy === "create" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Create workspace</button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
