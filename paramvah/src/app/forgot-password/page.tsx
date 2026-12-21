"use client";
import Link from "next/link";
import { useState } from "react";
import { AuthCard, FormError, FormOk, SubmitButton } from "@/components/auth/AuthCard";
import { getSupabase } from "@/lib/supabase/client";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  return (
    <AuthCard title="Reset your password" sub="We'll email you a link to choose a new one." footer={<Link href="/login" className="font-semibold text-[#1F4E9C]">Back to sign in</Link>}>
      <FormError msg={error} /><FormOk msg={ok} />
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=/reset-password` });
        setBusy(false);
        if (error) setError(/rate|seconds/i.test(error.message) ? "Please wait a minute before trying again." : error.message);
        else setOk(`If ${email.trim()} has an account, a reset link is on its way.`);
      }}>
        <label className="block"><span className="label">Email</span><input className="input mt-1.5" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <SubmitButton busy={busy}>Send reset link</SubmitButton>
      </form>
    </AuthCard>
  );
}
