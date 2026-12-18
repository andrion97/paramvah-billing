"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createDemoStore } from "@/lib/store/demo";
import { createLiveStore } from "@/lib/store/live";
import type { Mode, Store } from "@/lib/store/types";
import type { Settings } from "@/lib/settings";

type Ctx = {
  store: Store;
  settings: Settings | null;
  setSettings: (s: Settings) => void;
  reloadSettings: () => Promise<void>;
  loadError: string | null;
};
const StoreCtx = createContext<Ctx | null>(null);

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore must be used inside <StoreProvider>");
  return c;
}

export function StoreProvider({ mode, children }: { mode: Mode; children: ReactNode }) {
  const store = useMemo(() => (mode === "demo" ? createDemoStore() : createLiveStore()), [mode]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reloadSettings = useCallback(async () => {
    try {
      setLoadError(null);
      setSettings(await store.getSettings());
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [store]);

  useEffect(() => {
    let cancelled = false;
    store.getSettings()
      .then((s) => { if (!cancelled) setSettings(s); })
      .catch((e) => { if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [store]);

  // Accent colour from settings drives the whole UI.
  useEffect(() => {
    if (!settings) return;
    document.documentElement.style.setProperty("--accent", settings.appearance.accentColor);
    document.documentElement.style.setProperty("--dark", settings.appearance.darkColor);
  }, [settings]);

  return (
    <StoreCtx.Provider value={{ store, settings, setSettings, reloadSettings, loadError }}>{children}</StoreCtx.Provider>
  );
}
