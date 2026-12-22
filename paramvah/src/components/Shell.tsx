"use client";
import { FileText, History, Home, LogOut, Menu, Package, ReceiptText, Settings as Gear, Users, X, FlaskConical, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { isPlatformAdmin } from "@/lib/account";
import { APP_NAME } from "@/lib/brand";
import type { Action } from "@/lib/roles";
import { useStore } from "./StoreProvider";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";
import { Button, EmptyState } from "./ui/controls";

const NAV: ({ section: string } | { href: string; label: string; icon: ReactNode; phase?: number; need?: Action })[] = [
  { href: "", label: "Dashboard", icon: <Home /> },
  { section: "Create" },
  { href: "/quotations/new", label: "New Quotation", icon: <FileText />, phase: 2 },
  { href: "/invoices/new", label: "New Invoice", icon: <ReceiptText />, phase: 2, need: "issueInvoice" },
  { section: "Records" },
  { href: "/history", label: "History", icon: <History />, phase: 4 },
  { href: "/customers", label: "Customers", icon: <Users />, phase: 2 },
  { href: "/items", label: "Items", icon: <Package />, phase: 2 },
  { section: "Setup" },
  { href: "/settings", label: "Settings", icon: <Gear /> },
];
export const PHASE_NOW = 9;

export function Shell({ children }: { children: ReactNode }) {
  const { store, loadError, reloadSettings, allowed } = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState("");
  const base = store.basePath;

  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => { store.userLabel().then(setWho).catch(() => {}); }, [store]);
  useEffect(() => { if (store.mode === "live") isPlatformAdmin().then(setIsAdmin).catch(() => {}); }, [store]);

  const active = (href: string) => (href === "" ? pathname === base : pathname.startsWith(base + href));

  return (
    <div className="flex min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-62 flex-col bg-side text-[#e9e9ee] transition-transform duration-200 md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`} aria-label="Main menu">
        <div className="flex items-start">
          <div className="min-w-0 flex-1"><WorkspaceSwitcher /></div>
          <button className="mt-6 mr-2 rounded-md p-1 md:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
        </div>
        <nav className="flex-1 overflow-auto px-2.5 py-1.5">
          {NAV.filter((n) => !("need" in n) || !n.need || allowed(n.need)).map((n, i) => "section" in n ? (
            <div key={i} className="px-2.5 pt-3.5 pb-1.5 text-[11px] tracking-[.8px] text-[#8d8d98] uppercase">{n.section}</div>
          ) : (
            <Link key={n.href} href={base + n.href} onClick={() => setOpen(false)}
              className={`my-px flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 font-medium [&>svg]:size-4.5 [&>svg]:opacity-85 ${active(n.href) ? "bg-white/10 text-white shadow-[inset_3px_0_0_var(--accent)]" : "text-[#d6d6dd] hover:bg-white/5 hover:text-white"}`}>
              {n.icon}<span>{n.label}</span>
              {n.phase && n.phase > PHASE_NOW ? <span className="ml-auto rounded-full bg-white/10 px-1.5 text-[10px] text-[#a9a9b3]">Soon</span> : null}
            </Link>
          ))}
          {isAdmin ? <Link href="/admin" className="my-px flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 font-medium text-[#d6d6dd] hover:bg-white/5 hover:text-white [&>svg]:size-4.5"><ShieldCheck />Admin console</Link> : null}
        </nav>
        <div className="border-t border-white/10 px-4.5 py-3.5 text-xs break-words text-[#a9a9b3]">
          {store.mode === "demo" ? (
            <div className="mb-2 flex items-center gap-1.5 text-[#ffd27a]"><FlaskConical className="size-3.5" /> Demo mode</div>
          ) : null}
          <div>{who}</div>
          <div className="mt-1 text-[10.5px] text-[#6f6f7a]">{APP_NAME}</div>
          <button className="mt-2 inline-flex items-center gap-1.5 text-[#d6d6dd] hover:text-white"
            onClick={async () => { await store.signOut(); router.push(store.mode === "demo" ? "/" : "/login"); }}>
            <LogOut className="size-3.5" /> {store.mode === "demo" ? "Leave demo" : "Sign out"}
          </button>
        </div>
      </aside>
      {open ? <div className="fixed inset-0 z-30 bg-black/35 md:hidden" onClick={() => setOpen(false)} /> : null}

      <div className="min-w-0 flex-1 md:ml-62">
        <button className="fixed top-3 left-3 z-20 rounded-lg bg-white/90 p-2 shadow-sm backdrop-blur md:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
          <Menu className="size-5" />
        </button>
        {loadError ? (
          <div className="p-6"><div className="card"><EmptyState icon={<X />} title="Could not load your data" action={<Button variant="primary" onClick={() => reloadSettings()}>Try again</Button>}>{loadError}</EmptyState></div></div>
        ) : children}
      </div>
    </div>
  );
}

/** Page header with title and optional actions. */
export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 bg-canvas/85 py-3.5 pr-4 pl-15 backdrop-blur md:px-7">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {sub ? <p className="text-[13px] text-muted">{sub}</p> : null}
      </div>
      <div className="flex-1" />
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </header>
  );
}

export function PageBody({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return <div className={`${wide ? "max-w-[1640px]" : "max-w-[1180px]"} px-4 pt-2 pb-16 md:px-7`}>{children}</div>;
}
