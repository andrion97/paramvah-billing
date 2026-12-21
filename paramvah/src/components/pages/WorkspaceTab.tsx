"use client";
import { ImagePlus, Loader2, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadFonts, logoToPng } from "@/lib/image";
import { A4 } from "@/lib/pdf/model";
import { useStore } from "../StoreProvider";
import { Button, Field, useAction } from "../ui/controls";

/** Workspace name, logo and "make a letterhead from my logo". Owners and admins only. */
export function WorkspaceTab() {
  const { store, settings, setSettings, refreshWorkspaces } = useStore();
  const { busy, run } = useAction();
  const [name, setName] = useState(store.workspace.name);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [colors, setColors] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const logoPath = settings?.appearance.logoPath ?? "";

  useEffect(() => {
    if (!logoPath) return;
    let url: string | null = null, cancelled = false;
    store.fileBytes(logoPath).then((b) => {
      if (cancelled) return;
      url = URL.createObjectURL(new Blob([b as BlobPart], { type: "image/png" }));
      setLogoUrl(url);
    }).catch(() => {});
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [logoPath, store]);

  if (!settings) return null;

  const upload = (f: File | undefined) => f && run("logo", async () => {
    const r = await logoToPng(f);
    const path = await store.uploadLogo(r.png);
    setSettings(await store.saveSettings("appearance", { ...settings.appearance, logoPath: path }));
    setColors(r.colors);
  }, "Logo updated");

  const makeLetterhead = () => run("lh", async () => {
    const { buildLetterhead } = await import("@/lib/pdf/builder");
    const logo = logoPath ? await store.fileBytes(logoPath) : null;
    const lh = await buildLetterhead({ business: settings.business, accent: settings.appearance.accentColor, dark: settings.appearance.darkColor, logoPng: logo, fonts: await loadFonts() });
    await store.addLetterhead({ label: "Letterhead (made from your logo)", sourceType: "builder", pdf: lh.pdf, page: A4, margins: lh.margins, makeActive: true });
  }, "New letterhead created and set as active. See the Letterhead tab.");

  return (
    <div className="space-y-4">
      <form className="card" onSubmit={(e) => { e.preventDefault(); void run("name", async () => { await store.renameWorkspace(name); await refreshWorkspaces(); }, "Workspace renamed"); }}>
        <h2 className="text-[15px] font-semibold">Workspace</h2>
        <p className="mb-4 text-[13px] text-muted">The name your team sees in the workspace switcher. Documents use the business details instead.</p>
        <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
          <Field label="Workspace name">{(id) => <input id={id} className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}</Field>
        </div>
        <div className="mt-4.5 flex justify-end border-t border-line pt-4">
          <Button type="submit" variant="primary" loading={busy === "name"} disabled={!name.trim() || name.trim() === store.workspace.name}>Save</Button>
        </div>
      </form>

      <section className="card">
        <h2 className="text-[15px] font-semibold">Logo</h2>
        <p className="mb-4 text-[13px] text-muted">Shown in the app and used when we design a letterhead for you.</p>
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid size-28 place-items-center overflow-hidden rounded-2xl border border-line bg-white">
            {busy === "logo" ? <Loader2 className="size-5 animate-spin text-muted" /> : logoPath && logoUrl ? <img src={logoUrl} alt="Your logo" className="max-h-24 max-w-24 object-contain" /> : <ImagePlus className="size-6 text-muted" />}
          </div>
          <div className="space-y-2">
            <Button type="button" onClick={() => fileRef.current?.click()} loading={busy === "logo"}>{logoPath ? "Replace logo" : "Upload logo"}</Button>
            <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            <p className="help">PNG, JPG, WebP or SVG up to 5 MB. Plain borders are trimmed automatically.</p>
            {colors.length ? (
              <div className="flex items-center gap-1.5 text-[12.5px] text-muted">Colours in your logo:
                {colors.map((c) => <button key={c} type="button" title={`Use ${c} as accent`} aria-label={`Use ${c} as accent colour`} className="size-6 rounded-md ring-1 ring-line" style={{ background: c }}
                  onClick={() => run("color", async () => { setSettings(await store.saveSettings("appearance", { ...settings.appearance, accentColor: c })); document.documentElement.style.setProperty("--accent", c); }, "Accent colour updated")} />)}
              </div>) : null}
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Sparkles className="size-4 text-accent" />Letterhead from your logo</h2>
        <p className="mb-4 text-[13px] text-muted">Designs an A4 letterhead from your logo, business details and accent colour. Older letterheads stay saved, and issued documents keep the one they were made with.</p>
        <Button type="button" variant="primary" onClick={makeLetterhead} loading={busy === "lh"} busyText="Designing…">Create letterhead</Button>
      </section>
    </div>
  );
}
