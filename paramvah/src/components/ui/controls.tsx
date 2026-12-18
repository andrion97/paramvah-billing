"use client";
import { Loader2 } from "lucide-react";
import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useToast } from "./toast";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "default" | "ghost" | "danger";
  size?: "sm" | "md";
  loading?: boolean;
  busyText?: string;
};
export function Button({ variant = "default", size = "md", loading, busyText, className = "", children, disabled, ...rest }: BtnProps) {
  const base = "inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55";
  const sizes = size === "sm" ? "px-2.5 py-1.5 text-[13px]" : "px-3.5 py-2";
  const variants = {
    primary: "bg-accent text-white hover:brightness-110 border border-accent",
    default: "border border-line bg-white hover:border-[#cfcfd6] hover:bg-[#fafafb]",
    ghost: "border border-transparent hover:bg-black/5",
    danger: "border border-[#f3c2bf] bg-white text-[#b3261e] hover:bg-[#fdf1f0]",
  }[variant];
  return (
    <button className={`${base} ${sizes} ${variants} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : null}
      {loading && busyText ? busyText : children}
    </button>
  );
}

/** Runs an async action with a spinner and success/error toast. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function run<T>(key: string, fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
    setBusy(key);
    try {
      const r = await fn();
      if (ok) toast(ok, "ok");
      return r;
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
      return undefined;
    } finally {
      setBusy(null);
    }
  }
  return { busy, run };
}

export function Field({ label, help, error, children, full }: { label: string; help?: string; error?: string; children: (id: string) => ReactNode; full?: boolean }) {
  const id = useId();
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${full ? "sm:col-span-2" : ""}`}>
      <label htmlFor={id} className="label">{label}</label>
      {children(id)}
      {help ? <div className="help">{help}</div> : null}
      {error ? <div className="text-xs text-[#b3261e]">{error}</div> : null}
    </div>
  );
}

export function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <label className="flex cursor-pointer select-none items-start gap-3 sm:col-span-2">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative mt-0.5 h-[22px] w-[38px] shrink-0 rounded-full bg-[#cfcfd6] transition peer-checked:bg-accent peer-focus-visible:ring-3 peer-focus-visible:ring-accent-soft after:absolute after:left-[3px] after:top-[3px] after:size-4 after:rounded-full after:bg-white after:transition peer-checked:after:left-[19px]" />
      <span><b>{label}</b>{help ? <span className="help block">{help}</span> : null}</span>
    </label>
  );
}

export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-5 py-9 text-center text-muted">
      <div className="mx-auto mb-3 grid size-13 place-items-center rounded-2xl bg-accent-soft text-accent [&>svg]:size-6">{icon}</div>
      <h3 className="mb-1 text-[15px] font-semibold text-ink">{title}</h3>
      {children ? <div className="mx-auto mb-3.5 max-w-md">{children}</div> : null}
      {action}
    </div>
  );
}

export function Pill({ tone = "neutral", children }: { tone?: "neutral" | "ok" | "warn" | "accent"; children: ReactNode }) {
  const t = { neutral: "bg-[#ececf0] text-[#4a4a55]", ok: "bg-[#e6f4ec] text-[#1f8a4c]", warn: "bg-[#fff4e0] text-[#a86400]", accent: "bg-accent-soft text-accent" }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${t}`}>{children}</span>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton h-3.5 ${className}`} />;
}
