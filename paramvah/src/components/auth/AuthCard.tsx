import Link from "next/link";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";

export function AuthCard({ title, sub, children, footer }: { title: string; sub?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-5 flex items-center justify-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-[10px] bg-[#1F4E9C] font-bold text-white">{APP_NAME[0]}</div>
          <b className="text-[15px]">{APP_NAME}</b>
        </Link>
        <div className="card">
          <h1 className="text-lg font-bold">{title}</h1>
          {sub ? <p className="mt-0.5 mb-4 text-[13px] text-muted">{sub}</p> : <div className="mb-4" />}
          {children}
        </div>
        {footer ? <div className="mt-4 text-center text-[13px] text-muted">{footer}</div> : null}
      </div>
    </main>
  );
}

export function FormError({ msg }: { msg: string | null }) {
  return msg ? <div role="alert" className="mb-3 rounded-lg bg-[#fdf1f0] px-3 py-2.5 text-[13px] text-[#8a1f17]">{msg}</div> : null;
}
export function FormOk({ msg }: { msg: string | null }) {
  return msg ? <div role="status" className="mb-3 rounded-lg bg-[#e6f4ec] px-3 py-2.5 text-[13px] text-[#17603a]">{msg}</div> : null;
}
export function SubmitButton({ busy, children, disabled }: { busy: boolean; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="submit" disabled={busy || disabled}
      className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1F4E9C] px-3.5 py-2.5 font-semibold text-white hover:brightness-110 disabled:opacity-60">
      {busy ? <span className="size-4 animate-spin rounded-full border-2 border-white border-r-transparent" /> : null}{children}
    </button>
  );
}
