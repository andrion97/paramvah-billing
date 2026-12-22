"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard, FormError, FormOk, SubmitButton } from "@/components/auth/AuthCard";
import { useQueryParam } from "@/components/auth/useQuery";
import { safeNext } from "@/lib/safeNext";
import { getSupabase } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/env";

export function SignupForm() {
  const router = useRouter();
  const next = safeNext(useQueryParam("next"), "/onboarding");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const weak = password.length > 0 && password.length < 8;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) { setError("Use at least 8 characters for your password."); return; }
    if (!agree) { setError("Please agree to the Terms and Privacy Policy to continue."); return; }
    setBusy(true); setError(null);
    try {
      const { data, error } = await getSupabase().auth.signUp({
        email: email.trim(), password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          data: { accepted_terms_at: new Date().toISOString() }, // consent record (DPDP)
        },
      });
      if (error) throw new Error(/registered|exists/i.test(error.message) ? "An account with this email already exists. Sign in instead." : /rate/i.test(error.message) ? "Too many attempts. Please wait a minute." : error.message);
      if (data.session) { router.replace(next); router.refresh(); }
      else setSent(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AuthCard title="Check your email" footer={<Link href="/login" className="font-semibold text-[#1F4E9C]">Back to sign in</Link>}>
        <FormOk msg={`We sent a confirmation link to ${sent}. Open it to finish setting up your account.`} />
        <p className="text-[13px] text-muted">Can&apos;t find it? Check spam or promotions. The link works once.</p>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Create your account" sub="Quotations and GST invoices on your own letterhead."
      footer={<>Already have an account? <Link href={`/login${next !== "/onboarding" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-[#1F4E9C]">Sign in</Link></>}>
      <FormError msg={error} />
      <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className="label">Work email</span>
          <input className="input mt-1.5" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block"><span className="label">Password</span>
          <input className="input mt-1.5" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className={`mt-1 block text-xs ${weak ? "text-[#b3261e]" : "text-muted"}`}>At least 8 characters.</span></label>
        <label className="flex items-start gap-2 text-[13px]">
          <input type="checkbox" className="mt-0.5 size-4" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>I agree to the <Link href="/terms" target="_blank" className="font-semibold text-[#1F4E9C]">Terms</Link> and <Link href="/privacy" target="_blank" className="font-semibold text-[#1F4E9C]">Privacy notice</Link>, and to my details being stored to run my account. I am 18 or older.</span>
        </label>
        <SubmitButton busy={busy} disabled={!supabaseConfigured}>Create account</SubmitButton>
      </form>
    </AuthCard>
  );
}
