import Link from "next/link";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";
import { LEGAL } from "@/lib/legal";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-[15px] leading-relaxed text-ink [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
      <Link href="/" className="text-[13px] font-semibold text-[#1F4E9C]">← {APP_NAME}</Link>
      <h1 className="mt-4 text-2xl font-bold">{title}</h1>
      <p className="text-[13px] text-muted">Last updated {LEGAL.updated}</p>
      {LEGAL.draft ? (
        <p className="rounded-lg bg-[#fff8e8] p-3 text-[13px] text-[#6b4500]">
          Template: the site owner still needs to add their business details (shown in [brackets]) and should have this reviewed by a lawyer before taking paying customers.
        </p>
      ) : null}
      {children}
      <p className="mt-10 border-t border-line pt-4 text-[13px] text-muted">
        <Link href="/privacy" className="font-semibold">Privacy notice</Link> · <Link href="/terms" className="font-semibold">Terms of use</Link> · {LEGAL.email}
      </p>
    </main>
  );
}
