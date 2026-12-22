import { ArrowRight, FileStack, IndianRupee, Layers, Printer, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { APP_NAME } from "@/lib/brand";

const FEATURES = [
  { icon: <Sparkles />, t: "Your brand in two minutes", d: "Add your business details and logo; we design a letterhead for you. Or upload your own letterhead PDF." },
  { icon: <IndianRupee />, t: "Built for Indian GST", d: "CGST + SGST or IGST by place of supply, HSN/SAC, GSTIN checks, amount in words in lakhs and crores, April–March numbering." },
  { icon: <Layers />, t: "Your layout, your columns", d: "Add, rename, reorder and hide columns, header fields and sections — separately for quotations and invoices." },
  { icon: <FileStack />, t: "Records that don't change", d: "Every document keeps its own copy of values and layout. Issued invoices are cancelled or revised, never deleted." },
  { icon: <Users />, t: "Your team, the right access", d: "Invite your accountant and sales staff. Sales can quote; only accounts can invoice and record payments." },
  { icon: <Printer />, t: "Print, download, share", d: "Print-ready A4 PDFs on your letterhead, from phone or laptop. Payments, balances and reminders in one place." },
];

export default function Landing() {
  return (
    <main className="min-h-screen bg-[#141418] text-white">
      <div className="mx-auto max-w-6xl px-5 py-6 md:px-8">
        <nav className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-[10px] bg-[#1F4E9C] font-bold">{APP_NAME[0]}</div>
          <b className="text-[15px]">{APP_NAME}</b>
          <span className="flex-1" />
          <Link href="/login" className="rounded-lg px-3 py-2 font-semibold text-[#d6d6dd] hover:text-white">Sign in</Link>
        </nav>

        <section className="py-16 md:py-24">
          <h1 className="max-w-3xl text-4xl leading-[1.08] font-bold tracking-tight md:text-6xl">
            GST quotations and invoices on <span className="text-[#6EA0F0]">your own letterhead</span>.
          </h1>
          <p className="mt-5 max-w-2xl text-[17px] text-[#b9b9c3]">
            For small businesses in India: set up your company, add your logo and start sending professional quotations and invoices — with your team.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex items-center gap-2 rounded-xl bg-[#1F4E9C] px-5 py-3 text-[15px] font-semibold hover:brightness-110">
              Create your workspace <ArrowRight className="size-4" />
            </Link>
            <Link href="/demo" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-[15px] font-semibold hover:bg-white/5">Try the demo</Link>
          </div>
          <p className="mt-3 text-[13px] text-[#8d8d98]">The demo runs entirely in your browser with a fictional business. Nothing is uploaded.</p>
        </section>

        <section className="grid gap-4 pb-20 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.t} className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
              <div className="mb-3 grid size-10 place-items-center rounded-xl bg-[#1F4E9C]/25 text-[#8fb6f5] [&>svg]:size-5">{f.icon}</div>
              <h3 className="mb-1 font-semibold">{f.t}</h3>
              <p className="text-[13.5px] text-[#a9a9b3]">{f.d}</p>
            </div>
          ))}
        </section>
        <footer className="flex flex-wrap gap-4 border-t border-white/10 py-6 text-xs text-[#8d8d98]">
          <span className="flex-1">© {APP_NAME}</span>
          <Link href="/terms" className="hover:text-white">Terms</Link>
          <Link href="/privacy" className="hover:text-white">Privacy</Link>
          <Link href="/demo" className="hover:text-white">Demo</Link>
        </footer>
      </div>
    </main>
  );
}
