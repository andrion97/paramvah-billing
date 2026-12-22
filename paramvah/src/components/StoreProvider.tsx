"use client";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { myWorkspaces, rememberedWorkspace, rememberWorkspace } from "@/lib/account";
import { can, type Action } from "@/lib/roles";
import { createDemoStore } from "@/lib/store/demo";
import { createLiveStore } from "@/lib/store/live";
import { getSupabase } from "@/lib/supabase/client";
import type { Mode, Store, Workspace } from "@/lib/store/types";
import type { Settings } from "@/lib/settings";

type Ctx = {
  store: Store;
  settings: Settings | null;
  setSettings: (s: Settings) => void;
  reloadSettings: () => Promise<void>;
  loadError: string | null;
  workspaces: Workspace[];
  switchWorkspace: (id: string) => void;
  refreshWorkspaces: () => Promise<void>;
  /** Can the signed-in person do this in the current workspace? */
  allowed: (a: Action) => boolean;
};
const StoreCtx = createContext<Ctx | null>(null);
const noopSubscribe = () => () => {};

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore must be used inside <StoreProvider>");
  return c;
}

export function StoreProvider({ mode, children }: { mode: Mode; children: ReactNode }) {
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(mode === "demo" ? [] : null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [wsError, setWsError] = useState<string | null>(null);

  // Live: find the workspaces this person belongs to. None yet → onboarding.
  const refreshWorkspaces = useCallback(async () => {
    if (mode === "demo") return;
    const list = await myWorkspaces();
    setWorkspaces(list);
    if (!list.length) { router.replace("/onboarding"); return; }
    const remembered = rememberedWorkspace();
    setCurrentId((cur) => (cur && list.some((w) => w.id === cur) ? cur : list.find((w) => w.id === remembered)?.id ?? list[0].id));
  }, [mode, router]);
  useEffect(() => {
    if (mode === "demo") return;
    let cancelled = false;
    myWorkspaces().then((list) => {
      if (cancelled) return;
      setWorkspaces(list);
      if (!list.length) { router.replace("/onboarding"); return; }
      const remembered = rememberedWorkspace();
      setCurrentId(list.find((w) => w.id === remembered)?.id ?? list[0].id);
    }).catch((e) => { if (!cancelled) setWsError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [mode, router]);

  const ws = workspaces?.find((w) => w.id === currentId) ?? null;
  // The demo store is made in the browser only (it uses IndexedDB and random ids), never during prerender.
  const onClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const store = useMemo(() => (mode === "demo" ? (onClient ? createDemoStore() : null) : ws ? createLiveStore(ws) : null), [mode, ws, onClient]);

  const [settingsState, setSettingsState] = useState<{ storeKey: unknown; value: Settings | null; error: string | null }>({ storeKey: null, value: null, error: null });
  useEffect(() => {
    if (!store) return;
    let cancelled = false;
    store.getSettings()
      .then((v) => { if (!cancelled) setSettingsState({ storeKey: store, value: v, error: null }); })
      .catch((e) => { if (!cancelled) setSettingsState({ storeKey: store, value: null, error: e instanceof Error ? e.message : String(e) }); });
    return () => { cancelled = true; };
  }, [store]);
  const settings = settingsState.storeKey === store ? settingsState.value : null;
  const setSettings = useCallback((v: Settings) => setSettingsState({ storeKey: store, value: v, error: null }), [store]);
  const reloadSettings = useCallback(async () => {
    if (!store) return;
    try { setSettingsState({ storeKey: store, value: await store.getSettings(), error: null }); }
    catch (e) { setSettingsState({ storeKey: store, value: null, error: e instanceof Error ? e.message : String(e) }); }
  }, [store]);

  // Accent colour from settings drives the whole UI.
  useEffect(() => {
    if (!settings) return;
    document.documentElement.style.setProperty("--accent", settings.appearance.accentColor);
    document.documentElement.style.setProperty("--dark", settings.appearance.darkColor);
  }, [settings]);

  const switchWorkspace = useCallback((id: string) => { rememberWorkspace(id); setCurrentId(id); router.push("/app"); }, [router]);

  if (mode === "live" && ws?.suspended) {
    const others = (workspaces ?? []).filter((w) => w.id !== ws.id && !w.suspended);
    return (
      <div className="grid min-h-screen place-items-center bg-canvas p-6">
        <div className="card max-w-md text-[14px]">
          <h1 className="text-lg font-bold">“{ws.name}” is suspended</h1>
          <p className="mt-1 text-muted">Reason: {ws.suspended}</p>
          <p className="mt-2 text-muted">Your data is kept safely and nothing has been deleted. Please contact support{process.env.NEXT_PUBLIC_SUPPORT_EMAIL ? <> at <a className="font-semibold text-accent" href={`mailto:${process.env.NEXT_PUBLIC_SUPPORT_EMAIL}`}>{process.env.NEXT_PUBLIC_SUPPORT_EMAIL}</a></> : null} to restore access.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {others.map((w) => <button key={w.id} className="rounded-lg border border-line px-3 py-2 font-semibold" onClick={() => { rememberWorkspace(w.id); setCurrentId(w.id); }}>Open {w.name}</button>)}
            <button className="rounded-lg px-3 py-2 font-semibold text-muted" onClick={async () => { await getSupabase().auth.signOut(); router.replace("/login"); }}>Sign out</button>
          </div>
        </div>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas p-6 text-center text-muted">
        {wsError ? (
          <div className="card max-w-sm"><b className="text-ink">Couldn&apos;t load your workspace</b><p className="mt-1 text-[13px]">{wsError}</p>
            <button className="mt-3 rounded-lg bg-accent px-3.5 py-2 font-semibold text-white" onClick={() => window.location.reload()}>Try again</button></div>
        ) : <span className="inline-flex items-center gap-2"><Loader2 className="size-5 animate-spin" />Loading your workspace…</span>}
      </div>
    );
  }

  const role = store.workspace.role;
  return (
    <StoreCtx.Provider value={{
      store, settings, setSettings, reloadSettings, loadError: settingsState.storeKey === store ? settingsState.error : null,
      workspaces: workspaces ?? [], switchWorkspace, refreshWorkspaces, allowed: (a) => can(role, a),
    }}>{children}</StoreCtx.Provider>
  );
}
