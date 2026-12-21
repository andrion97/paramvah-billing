"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard, FormError, SubmitButton } from "@/components/auth/AuthCard";
import { getSupabase } from "@/lib/supabase/client";

export default function ResetPassword() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <AuthCard title="Choose a new password">
      <FormError msg={error} />
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        if (password.length < 8) { setError("Use at least 8 characters."); return; }
        setBusy(true); setError(null);
        const { error } = await getSupabase().auth.updateUser({ password });
        setBusy(false);
        if (error) setError(/session|auth/i.test(error.message) ? "This reset link has expired. Ask for a new one." : error.message);
        else router.replace("/app");
      }}>
        <label className="block"><span className="label">New password</span><input className="input mt-1.5" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <SubmitButton busy={busy}>Save password</SubmitButton>
      </form>
    </AuthCard>
  );
}
