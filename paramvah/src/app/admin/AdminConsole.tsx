"use client";
import { ArrowLeft, Ban, Loader2, RotateCcw, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { APP_NAME } from "@/lib/brand";
import { dmy } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { getSupabase } from "@/lib/supabase/client";

type Stats = { workspaces: number; suspended: number; users: number; usersLast30: number; documents: number; documentsLast30: number; invoicedLast30: number; shareViewsLast30: number; storageBytes: number; signupsByWeek: { week: string; count: number }[] };
type Ws = { id: string; name: string; created_at: string; owner_email: string | null; members: number; documents: number; last_document_at: string | null; invoiced: number; suspended_at: string | null; suspended_reason: string | null };

const FREE_STORAGE = 1024 ** 3; // Supabase Free: 1 GB of files
const mb = (b: number) => `${(b / 1024 ** 2).toFixed(b < 10 * 1024 ** 2 ? 1 : 0)} MB`;

/** For the person running this site: everyone's workspaces at a glance, and suspending one if needed. */
export function AdminConsole() {
  const [state, setState] = useState<"loading" | "denied" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [list, setList] = useState<Ws[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = getSupabase();
    const [s, w] = await Promise.all([sb.rpc("admin_stats"), sb.rpc("admin_workspaces")]);
    if (s.error || w.error) {
      const e = s.error ?? w.error!;
      if (/not allowed/i.test(e.message) || e.code === "42501") { setState("denied"); return; }
      setError(e.message); setState("error"); return;
    }
    setStats(s.data as Stats); setList(w.data as Ws[]); setState("ready");
  }, []);
  useEffect(() => { const t = setTimeout(() => { void load(); }, 0); return () => clearTimeout(t); }, [load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return list.filter((w) => !t || w.name.toLowerCase().includes(t) || (w.owner_email ?? "").toLowerCase().includes(t));
  }, [list, q]);

  const suspend = async (w: Ws, on: boolean) => {
    const reason = on ? window.prompt(`Suspend “${w.name}”? Its members will see this reason:`, "") : "";
    if (on && !reason?.trim()) return;
    setBusy(w.id);
    const { error: e } = await getSupabase().rpc("admin_set_suspended", { p_org: w.id, p_suspend: on, p_reason: reason ?? "" });
    setBusy(null);
    if (e) { alert(e.message); return; }
    await load();
  };

  if (state === "loading") return <main className="grid min-h-screen place-items-center bg-canvas text-muted"><Loader2 className="size-6 animate-spin" /></main>;
  if (state !== "ready" || !stats) {
    return <main className="grid min-h-screen place-items-center bg-canvas p-6"><div className="card max-w-md text-[14px]">
      <h1 className="text-lg font-bold">{state === "denied" ? "Admins only" : "Couldn't load"}</h1>
      <p className="mt-1 text-muted">{state === "denied" ? "This page is for the people who run this site. To make yourself an admin, follow “Admin console” in the guide." : error}</p>
      <Link href="/app" className="mt-3 inline-block font-semibold text-accent">Back to the app</Link></div></main>;
  }
  const tiles: [string, string, string][] = [
    ["Workspaces", String(stats.workspaces), stats.suspended ? `${stats.suspended} suspended` : "none suspended"],
    ["Users", String(stats.users), `${stats.usersLast30} new in 30 days`],
    ["Documents", String(stats.documents), `${stats.documentsLast30} in 30 days`],
    ["Invoiced (30 days)", formatINR(stats.invoicedLast30), `${stats.shareViewsLast30} shared-link views`],
    ["File storage", mb(stats.storageBytes), `${Math.round((stats.storageBytes / FREE_STORAGE) * 100)}% of the 1 GB free plan`],
  ];
  const maxWeek = Math.max(1, ...stats.signupsByWeek.map((x) => x.count));
  return (
    <main className="min-h-screen bg-canvas px-4 py-6 md:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5 flex items-center gap-3">
          <Link href="/app" className="rounded-lg p-2 text-muted hover:bg-black/5" aria-label="Back to the app"><ArrowLeft className="size-5" /></Link>
          <div className="flex-1"><h1 className="text-xl font-bold">Admin console</h1><p className="text-[13px] text-muted">{APP_NAME} · everyone&apos;s workspaces. You see totals, not their documents.</p></div>
          <button onClick={() => void load()} className="rounded-lg border border-line bg-white px-3 py-2 font-semibold">Refresh</button>
        </div>
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {tiles.map(([k, v, sub]) => (
            <div key={k} className="card p-4!"><div className="text-[12.5px] text-muted">{k}</div><div className="text-xl font-bold tabular-nums">{v}</div><div className="text-[12px] text-muted">{sub}</div></div>
          ))}
        </div>
        {stats.signupsByWeek.length ? (
          <div className="card mb-5">
            <h2 className="mb-3 text-[15px] font-semibold">Sign-ups per week (last 12 weeks)</h2>
            <div className="flex h-28 items-end gap-1.5" role="img" aria-label="Sign-ups per week">
              {stats.signupsByWeek.map((x) => (
                <div key={x.week} className="flex flex-1 flex-col items-center gap-1" title={`Week of ${dmy(x.week)}: ${x.count}`}>
                  <span className="text-[11px] text-muted tabular-nums">{x.count}</span>
                  <div className="w-full rounded-t-[4px] bg-accent" style={{ height: `${(x.count / maxWeek) * 80}px` }} />
                </div>
              ))}
            </div>
          </div>
        ) : null}
        <div className="card p-0!">
          <div className="flex flex-wrap items-center gap-3 px-5 pt-4 pb-3">
            <h2 className="flex-1 text-[15px] font-semibold">Workspaces</h2>
            <label className="relative w-72 max-w-full"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input className="input pl-9!" placeholder="Name or owner email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search workspaces" /></label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead className="bg-[#f6f6f8] text-left text-[12px] text-muted"><tr>
                <th className="px-5 py-2 font-semibold">Workspace</th><th className="px-3 py-2 font-semibold">Owner</th><th className="px-3 py-2 text-right font-semibold">Members</th>
                <th className="px-3 py-2 text-right font-semibold">Documents</th><th className="px-3 py-2 font-semibold">Last document</th><th className="px-3 py-2 text-right font-semibold">Invoiced</th><th className="px-5 py-2" />
              </tr></thead>
              <tbody>
                {shown.map((w) => (
                  <tr key={w.id} className="border-t border-line">
                    <td className="px-5 py-2.5"><b>{w.name}</b><div className="text-[12px] text-muted">since {dmy(w.created_at.slice(0, 10))}{w.suspended_at ? <span className="ml-1.5 rounded-full bg-[#fdecea] px-1.5 font-semibold text-[#b3261e]">Suspended: {w.suspended_reason}</span> : null}</div></td>
                    <td className="px-3 py-2.5">{w.owner_email ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{w.members}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{w.documents}</td>
                    <td className="px-3 py-2.5">{w.last_document_at ? dmy(w.last_document_at.slice(0, 10)) : "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(Number(w.invoiced))}</td>
                    <td className="px-5 py-2.5 text-right">
                      {w.suspended_at
                        ? <button disabled={busy === w.id} onClick={() => suspend(w, false)} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 font-semibold"><RotateCcw className="size-3.5" />Restore</button>
                        : <button disabled={busy === w.id} onClick={() => suspend(w, true)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#f3c2bf] px-2.5 py-1.5 font-semibold text-[#b3261e]"><Ban className="size-3.5" />Suspend</button>}
                    </td>
                  </tr>
                ))}
                {!shown.length ? <tr><td colSpan={7} className="px-5 py-8 text-center text-muted">No workspaces match.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}
