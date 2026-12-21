"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard, FormError, FormOk, SubmitButton } from "@/components/auth/AuthCard";
import { useQueryParam } from "@/components/auth/useQuery";
import { safeNext } from "@/lib/safeNext";
import { getSupabase } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/env";

const REASONS: Record<string, string> = {
  "not-configured": "This deployment isn't connected to Supabase yet. Add the environment variables in Vercel (see the setup guide).",
  "link-expired": "That email link has expired or was already used. Please sign in again.",
};

export function LoginForm() {
  const router = useRouter();
  const next = safeNext(useQueryParam("next"));
  const reason = useQueryParam("reason");
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setOk(null);
    try {
      const sb = getSupabase();
      if (mode === "password") {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(/invalid/i.test(error.message) ? "Email or password is incorrect." : /confirm/i.test(error.message) ? "Please confirm your email first — check your inbox for the link." : error.message);
        router.replace(next);
        router.refresh();
      } else {
        const { error } = await sb.auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
        });
        if (error) throw new Error(/rate|seconds/i.test(error.message) ? "Please wait a minute before asking for another link." : error.message);
        setOk(`If ${email.trim()} has an account, a sign-in link is on its way. Open it on this device.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Sign in" sub="Welcome back."
      footer={<>New here? <Link href={`/signup${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-[#1F4E9C]">Create an account</Link> · <Link href="/demo" className="font-semibold text-[#1F4E9C]">Try the demo</Link></>}>
      <div className="mb-4 inline-flex w-full rounded-[10px] bg-[#ececf0] p-[3px]">
        {([["password", "Password"], ["link", "Email me a link"]] as const).map(([m, l]) => (
          <button key={m} type="button" onClick={() => { setMode(m); setError(null); setOk(null); }} className={`flex-1 rounded-lg px-3 py-1.5 text-[13px] font-semibold ${mode === m ? "bg-white text-ink shadow-sm" : "text-muted"}`}>{l}</button>
        ))}
      </div>
      <FormError msg={error ?? REASONS[reason] ?? null} />
      <FormOk msg={ok} />
      <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className="label">Email</span>
          <input className="input mt-1.5" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode === "password" ? (
          <label className="block"><span className="label flex justify-between">Password <Link href="/forgot-password" className="font-normal text-[#1F4E9C]">Forgot?</Link></span>
            <input className="input mt-1.5" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        ) : null}
        <SubmitButton busy={busy} disabled={!supabaseConfigured}>{mode === "password" ? "Sign in" : "Send sign-in link"}</SubmitButton>
      </form>
    </AuthCard>
  );
}
