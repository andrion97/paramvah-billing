"use client";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ROLE_INFO } from "@/lib/roles";
import { useStore } from "./StoreProvider";

/** Workspace logo + name at the top of the sidebar; switch between workspaces or create another. */
export function WorkspaceSwitcher() {
  const { store, settings, workspaces, switchWorkspace } = useStore();
  const [open, setOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const ws = store.workspace;
  const logo = settings?.appearance.logoPath;

  useEffect(() => {
    if (!logo) return;
    let url: string | null = null, cancelled = false;
    store.fileBytes(logo).then((b) => {
      if (cancelled) return;
      url = URL.createObjectURL(new Blob([b as BlobPart], { type: "image/png" }));
      setLogoUrl(url);
    }).catch(() => {});
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [logo, store]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const name = settings?.business.tradeName || settings?.business.legalName || ws.name;
  return (
    <div ref={box} className="relative px-3 pt-4 pb-3">
      <button type="button" onClick={() => store.mode === "live" && setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left hover:bg-white/5">
        <div className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-[9px] bg-white font-bold text-accent">
          {logo && logoUrl ? <img src={logoUrl} alt="" className="size-full object-contain p-0.5" /> : (name.trim()[0] ?? "?").toUpperCase()}
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate font-bold">{name}</div>
          <div className="truncate text-[11px] tracking-[.4px] text-[#a9a9b3]">{ROLE_INFO[ws.role].label}</div>
        </div>
        {store.mode === "live" ? <ChevronsUpDown className="size-4 shrink-0 text-[#a9a9b3]" /> : null}
      </button>
      {open ? (
        <div role="menu" className="absolute right-3 left-3 z-50 mt-1 overflow-hidden rounded-xl border border-white/10 bg-[#2a2a31] py-1 shadow-2xl">
          <div className="px-3 pt-1.5 pb-1 text-[10.5px] tracking-[.8px] text-[#8d8d98] uppercase">Your workspaces</div>
          {workspaces.map((w) => (
            <button key={w.id} role="menuitem" type="button" onClick={() => { setOpen(false); if (w.id !== ws.id) switchWorkspace(w.id); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-white/5">
              <span className="min-w-0 flex-1"><span className="block truncate">{w.name}</span><span className="text-[11px] text-[#a9a9b3]">{ROLE_INFO[w.role].label}</span></span>
              {w.id === ws.id ? <Check className="size-4 text-[#3ecf7a]" /> : null}
            </button>
          ))}
          <Link role="menuitem" href="/onboarding?new=1" className="flex items-center gap-2 border-t border-white/10 px-3 py-2.5 text-[#d6d6dd] hover:bg-white/5"><Plus className="size-4" />Create another workspace</Link>
        </div>
      ) : null}
    </div>
  );
}
