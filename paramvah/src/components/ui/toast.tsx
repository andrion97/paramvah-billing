"use client";
import { CheckCircle2, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Toast = { id: number; msg: string; kind: "ok" | "err" };
const Ctx = createContext<(msg: string, kind?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === "err" ? 7000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-[200] flex max-w-[min(420px,calc(100vw-32px))] flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className={`toast-in flex items-start gap-2.5 rounded-lg bg-[#1d1d21] px-3.5 py-3 text-white shadow-lg ${t.kind === "err" ? "border-l-4 border-[#ff6b61]" : "border-l-4 border-[#3ecf7a]"}`}>
            {t.kind === "err" ? <XCircle className="mt-0.5 size-4 shrink-0 text-[#ff6b61]" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#3ecf7a]" />}
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
