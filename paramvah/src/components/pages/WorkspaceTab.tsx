"use client";
import { ImagePlus, Loader2, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadFonts, logoToPng, paletteFromPng } from "@/lib/image";
import type { DesignId } from "@/lib/pdf/designs";
import { A4 } from "@/lib/pdf/model";
import { ColourPicker, DesignGallery } from "../letterhead/DesignGallery";
import { useStore } from "../StoreProvider";
import { Button, Field, useAction } from "../ui/controls";

/** Workspace name, logo, and the letterhead designer. Owners and admins only. */
export function WorkspaceTab() {
  const { store, settings, setSettings, refreshWorkspaces } = useStore();
  const { busy, run } = useAction();
  const [name, setName] = useState(store.workspace.name);
  const [logo, setLogo] = useState<{ path: string; png: Uint8Array; colours: string[] } | null>(null);
  const [design, setDesign] = useState<DesignId>(settings?.appearance.letterheadDesign ?? "classic");
  const [accent, setAccent] = useState(settings?.appearance.accentColor ?? "#1F4E9C");
  const fileRef = useRef<HTMLInputElement>(null);
  const logoPath = settings?.appearance.logoPath ?? "";

  // Load the saved logo once per path, and read its colours.
  useEffect(() => {
    if (!logoPath || logo?.path === logoPath) return;
    let cancelled = false;
    store.fileBytes(logoPath).then(async (png) => {
      const colours = await paletteFromPng(png);
      if (!cancelled) setLogo({ path: logoPath, png, colours });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [logoPath, logo?.path, store]);
  const logoUrl = useMemo(() => (logo ? URL.createObjectURL(new Blob([logo.png as BlobPart], { type: "image/png" })) : null), [logo]);
  useEffect(() => () => { if (logoUrl) URL.revokeObjectURL(logoUrl); }, [logoUrl]);

  if (!settings) return null;
  const shownLogo = logoPath && logo?.path === logoPath ? logo : null;

  const upload = (f: File | undefined) => f && run("logo", async () => {
    const r = await logoToPng(f);
    const path = await store.uploadLogo(r.png);
    setLogo({ path, png: r.png, colours: r.colors });
    setSettings(await store.saveSettings("appearance", { ...settings.appearance, logoPath: path }));
    if (r.colors[0]) setAccent(r.colors[0]);
  }, "Logo updated. Pick a design below to make a letterhead with it.");

  const makeLetterhead = () => run("lh", async () => {
    const { buildLetterhead, DESIGNS } = await import("@/lib/pdf/builder");
    const lh = await buildLetterhead({ business: settings.business, accent, dark: settings.appearance.darkColor, design, logoPng: shownLogo?.png ?? null, fonts: await loadFonts() });
    await store.addLetterhead({ label: `${DESIGNS.find((d) => d.id === design)!.name} letterhead`, sourceType: "builder", pdf: lh.pdf, page: A4, margins: lh.margins, makeActive: true });
    setSettings(await store.saveSettings("appearance", { ...settings.appearance, accentColor: accent, letterheadDesign: design }));
    document.documentElement.style.setProperty("--accent", accent);
  }, "Letterhead created and set as active. New documents will use it; issued ones keep theirs.");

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
        <p className="mb-4 text-[13px] text-muted">Shown in the app and on letterheads you design here.</p>
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid size-28 place-items-center overflow-hidden rounded-2xl border border-line bg-white">
            {busy === "logo" ? <Loader2 className="size-5 animate-spin text-muted" /> : shownLogo && logoUrl ? <img src={logoUrl} alt="Your logo" className="max-h-24 max-w-24 object-contain" /> : <ImagePlus className="size-6 text-muted" />}
          </div>
          <div className="space-y-2">
            <Button type="button" onClick={() => fileRef.current?.click()} loading={busy === "logo"}>{logoPath ? "Replace logo" : "Upload logo"}</Button>
            <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            <p className="help">PNG, JPG, WebP or SVG up to 5 MB. Plain borders are trimmed automatically.</p>
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Sparkles className="size-4 text-accent" />Design a letterhead</h2>
        <p className="mb-4 text-[13px] text-muted">Pick a design and colour. The previews use your logo and business details. Older letterheads stay saved, and issued documents keep the one they were made with.</p>
        <div className="mb-4">
          <span className="label">Colour</span>
          <div className="mt-2"><ColourPicker value={accent} logoColours={shownLogo?.colours ?? []} onChange={setAccent} /></div>
          {shownLogo?.colours.length ? <p className="help mt-1.5">Swatches with a dot come from your logo.</p> : null}
        </div>
        <DesignGallery business={settings.business} logoPng={shownLogo?.png ?? null} accent={accent} dark={settings.appearance.darkColor} value={design} onChange={setDesign} />
        <div className="mt-4 flex justify-end border-t border-line pt-4">
          <Button type="button" variant="primary" onClick={makeLetterhead} loading={busy === "lh"} busyText="Creating…">Use this design</Button>
        </div>
      </section>
    </div>
  );
}
