import { ArrowRight, FileStack, IndianRupee, Layers, Lock, Printer, Smartphone } from "lucide-react";
import Link from "next/link";

const FEATURES = [
  { icon: <Printer />, t: "Your letterhead, every page", d: "Upload your letterhead PDF once. Documents are laid out inside the space you mark, and long tables flow onto new pages with headers repeated." },
  { icon: <IndianRupee />, t: "Built for Indian GST", d: "CGST + SGST or IGST by place of supply, HSN/SAC, rupee formatting, amount in words in lakhs and crores, April–March numbering." },
  { icon: <Layers />, t: "Your layout, your columns", d: "Add, rename, reorder and hide columns, header fields and sections — separately for quotations and invoices." },
  { icon: <FileStack />, t: "Records that don't change", d: "Every document stores its own copy of values and layout. Issued invoices are cancelled or revised, never deleted." },
  { icon: <Lock />, t: "Private by design", d: "Postgres Row Level Security: only the owner's account can read or write the data." },
  { icon: <Smartphone />, t: "Phone and laptop", d: "A responsive app with live previews, drag-and-drop and clear loading and success states." },
];

export default function Landing() {
  return (
    <main className="min-h-screen bg-[#141418] text-white">
      <div className="mx-auto max-w-6xl px-5 py-6 md:px-8">
        <nav className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-[10px] bg-[#B3080B] font-bold">P</div>
          <b className="text-[15px]">Paramvah Billing</b>
          <span className="flex-1" />
          <Link href="/login" className="rounded-lg px-3 py-2 font-semibold text-[#d6d6dd] hover:text-white">Owner sign in</Link>
        </nav>

        <section className="py-16 md:py-24">
          <p className="mb-4 inline-flex rounded-full border border-white/15 px-3 py-1 text-xs tracking-wide text-[#c9c9d2] uppercase">Next.js · Supabase · react-pdf</p>
          <h1 className="max-w-3xl text-4xl leading-[1.08] font-bold tracking-tight md:text-6xl">
            GST quotations and invoices on <span className="text-[#ff4d4f]">your own letterhead</span>.
          </h1>
          <p className="mt-5 max-w-2xl text-[17px] text-[#b9b9c3]">
            A small-business billing app built for a construction firm in Karnataka: customisable layouts, sequential numbering per financial year, and print-ready PDFs.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/demo" className="inline-flex items-center gap-2 rounded-xl bg-[#B3080B] px-5 py-3 text-[15px] font-semibold hover:brightness-110">
              Try the live demo <ArrowRight className="size-4" />
            </Link>
            <Link href="/login" className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-[15px] font-semibold hover:bg-white/5">Sign in</Link>
          </div>
          <p className="mt-3 text-[13px] text-[#8d8d98]">The demo runs entirely in your browser with a fictional business. Nothing is uploaded.</p>
        </section>

        <section className="grid gap-4 pb-20 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.t} className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
              <div className="mb-3 grid size-10 place-items-center rounded-xl bg-[#B3080B]/20 text-[#ff6b6d] [&>svg]:size-5">{f.icon}</div>
              <h3 className="mb-1 font-semibold">{f.t}</h3>
              <p className="text-[13.5px] text-[#a9a9b3]">{f.d}</p>
            </div>
          ))}
        </section>
        <footer className="border-t border-white/10 py-6 text-xs text-[#8d8d98]">Built as a portfolio project. Hosted on Vercel with a Supabase database.</footer>
      </div>
    </main>
  );
}
