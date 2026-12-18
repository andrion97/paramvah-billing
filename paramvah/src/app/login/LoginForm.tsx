"use client";
import { Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/env";

const REASONS: Record<string, string> = {
  "not-configured": "This deployment isn't connected to Supabase yet. Add the environment variables in Vercel (see the setup guide).",
  "not-owner": "That account isn't allowed to use this app.",
};

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Why we were sent here (set by the sign-in guard), read from the URL without extra renders.
  const reason = useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get("reason") ?? "", () => "");
  const msg = error ?? REASONS[reason] ?? null;

  useEffect(() => {
    if (reason === "not-owner" && supabaseConfigured) getSupabase().auth.signOut().catch(() => {});
  }, [reason]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(/invalid/i.test(error.message) ? "Email or password is incorrect." : error.message);
      router.replace("/app");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-4">
      <form onSubmit={submit} className="card w-full max-w-sm">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-[10px] bg-[#B3080B] font-bold text-white">P</div>
          <div><b>Paramvah Billing</b><div className="text-xs text-muted">Owner sign in</div></div>
        </div>
        {msg ? <div className="mb-3 rounded-lg bg-[#fdf1f0] px-3 py-2.5 text-[13px] text-[#8a1f17]">{msg}</div> : null}
        <div className="space-y-3">
          <label className="block"><span className="label">Email</span>
            <input className="input mt-1.5" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="block"><span className="label">Password</span>
            <input className="input mt-1.5" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        </div>
        <button type="submit" disabled={busy || !supabaseConfigured}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#B3080B] px-3.5 py-2.5 font-semibold text-white hover:brightness-110 disabled:opacity-60">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />} Sign in
        </button>
        <p className="mt-4 text-center text-[13px] text-muted">Just looking? <Link href="/demo" className="font-semibold text-[#B3080B]">Try the demo</Link></p>
      </form>
    </main>
  );
}
