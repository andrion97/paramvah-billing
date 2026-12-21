"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard, FormError } from "@/components/auth/AuthCard";
import { acceptInvite, inviteInfo, type InviteInfo } from "@/lib/account";
import { ROLE_INFO } from "@/lib/roles";
import { getSupabase } from "@/lib/supabase/client";

export function InviteAccept() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (token.startsWith("demo-")) { setTimeout(() => setInfo({ workspace: "Northwind Builders (demo)", role: "sales", email: null, status: "invalid" }), 0); return; }
    Promise.all([inviteInfo(token), getSupabase().auth.getUser()]).then(([i, u]) => {
      if (cancelled) return;
      setInfo(i); setMe(u.data.user?.email ?? null);
    }).catch((e) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [token]);

  const here = `/invite/${token}`;
  if (!info && !error) return <AuthCard title="Checking your invite…"><div className="skeleton h-4" /></AuthCard>;
  if (token.startsWith("demo-")) {
    return <AuthCard title="This is a demo invite" footer={<Link href="/demo" className="font-semibold text-[#1F4E9C]">Back to the demo</Link>}>
      <p className="text-[14px]">Invites made in the demo aren&apos;t real. In the actual app, this page lets the invited person join the workspace.</p></AuthCard>;
  }
  if (!info || info.status !== "valid") {
    const why = { invalid: "This invite link isn't valid.", used: "This invite has already been used.", revoked: "This invite was cancelled.", expired: "This invite has expired.", valid: "" }[info?.status ?? "invalid"];
    return <AuthCard title="Invite not available" footer={<Link href="/login" className="font-semibold text-[#1F4E9C]">Go to sign in</Link>}>
      <FormError msg={error ?? why} /><p className="text-[14px]">Ask the person who invited you to send a new link.</p></AuthCard>;
  }
  return (
    <AuthCard title={`Join ${info.workspace}`} sub={`You've been invited as ${ROLE_INFO[info.role!].label}. ${ROLE_INFO[info.role!].desc}`}>
      <FormError msg={error} />
      <p className="mb-4 text-[13px] text-muted">The invite is for <b className="text-ink">{info.email}</b>.</p>
      {me === undefined ? null : me ? (
        <>
          <p className="mb-3 text-[13px]">Signed in as <b>{me}</b>.</p>
          <button disabled={busy} onClick={async () => {
            setBusy(true); setError(null);
            try { await acceptInvite(token); router.replace("/app"); }
            catch (e) { setError((e as Error).message); setBusy(false); }
          }} className="w-full rounded-lg bg-[#1F4E9C] px-3.5 py-2.5 font-semibold text-white disabled:opacity-60">{busy ? "Joining…" : `Join ${info.workspace}`}</button>
          <button className="mt-2 w-full text-[13px] text-muted" onClick={async () => { await getSupabase().auth.signOut(); setMe(null); }}>Use a different account</button>
        </>
      ) : (
        <div className="grid gap-2">
          <Link href={`/signup?next=${encodeURIComponent(here)}`} className="rounded-lg bg-[#1F4E9C] px-3.5 py-2.5 text-center font-semibold text-white">Create an account</Link>
          <Link href={`/login?next=${encodeURIComponent(here)}`} className="rounded-lg border border-line px-3.5 py-2.5 text-center font-semibold">I already have an account</Link>
        </div>
      )}
    </AuthCard>
  );
}
