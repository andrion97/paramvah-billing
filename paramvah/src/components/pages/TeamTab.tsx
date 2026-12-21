"use client";
import { Copy, MessageCircle, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { dmy as fmtDate } from "@/lib/dates";
import { ROLE_INFO } from "@/lib/roles";
import type { Invite, Member, Role } from "@/lib/store/types";
import { useStore } from "../StoreProvider";
import { Confirm, Modal } from "../ui/modal";
import { Button, Field, Pill, Skeleton, useAction } from "../ui/controls";
import { useToast } from "../ui/toast";

type TeamRole = Exclude<Role, "owner">;
const ROLES: TeamRole[] = ["admin", "accountant", "sales"];

export function TeamTab() {
  const { store } = useStore();
  const toast = useToast();
  const { busy, run } = useAction();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("sales");
  const [link, setLink] = useState<{ url: string; email: string; role: TeamRole } | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const me = store.workspace.role;
  const roles = me === "owner" ? ROLES : ROLES.filter((r) => r !== "admin");

  const load = useCallback(async () => {
    const [m, i] = await Promise.all([store.listMembers(), store.listInvites()]);
    setMembers(m); setInvites(i);
  }, [store]);
  useEffect(() => {
    let cancelled = false;
    Promise.all([store.listMembers(), store.listInvites()])
      .then(([m, i]) => { if (!cancelled) { setMembers(m); setInvites(i); } })
      .catch((e) => toast((e as Error).message, "err"));
    return () => { cancelled = true; };
  }, [store, toast]);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const invite = () => run("invite", async () => {
    const url = await store.createInvite(email.trim(), role);
    setLink({ url, email: email.trim(), role }); setEmail(""); await load();
  });
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); toast("Link copied", "ok"); } catch { toast("Couldn't copy. Select the link and copy it.", "err"); } };
  const pending = invites.filter((i) => i.status === "pending");

  return (
    <div className="space-y-4">
      <form className="card" onSubmit={(e) => { e.preventDefault(); if (emailOk) void invite(); }} noValidate>
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><UserPlus className="size-4 text-accent" />Invite someone</h2>
        <p className="mb-4 text-[13px] text-muted">You get a link to send them on WhatsApp or email. It works once, for that email address, for 7 days.</p>
        <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-[1fr_200px_auto] sm:items-end">
          <Field label="Their email">{(id) => <input id={id} className="input" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />}</Field>
          <Field label="Role">{(id) => (
            <select id={id} className="input" value={role} onChange={(e) => setRole(e.target.value as TeamRole)}>
              {roles.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}</select>)}</Field>
          <Button type="submit" variant="primary" loading={busy === "invite"} disabled={!emailOk}>Create invite link</Button>
        </div>
        <p className="help mt-2">{ROLE_INFO[role].label}: {ROLE_INFO[role].desc}</p>
      </form>

      <section className="card p-0!">
        <h2 className="px-5 pt-4 text-[15px] font-semibold">Team</h2>
        <ul className="divide-y divide-line">
          {!members ? <li className="space-y-2 px-5 py-4"><Skeleton /><Skeleton className="w-1/2" /></li> : members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="grid size-9 place-items-center rounded-full bg-accent-soft font-semibold text-accent uppercase">{m.email[0]}</div>
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{m.email}{m.isMe ? <span className="ml-1.5 font-normal text-muted">(you)</span> : null}</div>
                <div className="text-[12.5px] text-muted">Joined {fmtDate(m.joinedAt.slice(0, 10))}</div></div>
              {m.role === "owner" || m.isMe || (me === "admin" && m.role === "admin") ? <Pill tone={m.role === "owner" ? "accent" : "neutral"}>{ROLE_INFO[m.role].label}</Pill> : (
                <div className="flex w-full items-center gap-2 pl-12 sm:w-auto sm:pl-0">
                  <select aria-label={`Role for ${m.email}`} className="input w-36!" value={m.role} disabled={busy === m.userId}
                    onChange={(e) => run(m.userId, async () => { await store.changeRole(m.userId, e.target.value as TeamRole); await load(); }, "Role changed")}>
                    {roles.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}</select>
                  <Button size="sm" variant="danger" type="button" onClick={() => setRemoving(m)}>Remove</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {pending.length ? (
        <section className="card p-0!">
          <h2 className="px-5 pt-4 text-[15px] font-semibold">Waiting to join</h2>
          <ul className="divide-y divide-line">
            {pending.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{i.email}</div>
                  <div className="text-[12.5px] text-muted">{ROLE_INFO[i.role].label} · link expires {fmtDate(i.expiresAt.slice(0, 10))}</div></div>
                <Button size="sm" type="button" loading={busy === i.id} onClick={() => run(i.id, async () => { await store.revokeInvite(i.id); await load(); }, "Invite cancelled")}>Cancel invite</Button>
              </li>
            ))}
          </ul>
          <p className="help px-5 pb-4">Lost the link? Cancel the invite and create a new one — links are shown only once.</p>
        </section>
      ) : null}

      <Modal open={!!link} onClose={() => setLink(null)} title="Invite link ready" footer={<Button variant="primary" onClick={() => setLink(null)}>Done</Button>}>
        {link ? (
          <div className="space-y-3">
            <p className="text-[14px]">Send this link to <b>{link.email}</b>. They&apos;ll join as <b>{ROLE_INFO[link.role].label}</b> after signing in with that email.</p>
            <div className="flex gap-2"><input readOnly className="input font-mono text-[12.5px]" value={link.url} onFocus={(e) => e.target.select()} aria-label="Invite link" />
              <Button type="button" onClick={() => copy(link.url)}><Copy className="size-4" />Copy</Button></div>
            <div className="flex flex-wrap gap-2">
              <a className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 font-semibold hover:bg-[#fafafb]" target="_blank" rel="noreferrer"
                href={`https://wa.me/?text=${encodeURIComponent(`You're invited to join ${store.workspace.name}. Open this link to join: ${link.url}`)}`}><MessageCircle className="size-4" />Send on WhatsApp</a>
              <a className="inline-flex items-center gap-2 rounded-lg border border-line px-3.5 py-2 font-semibold hover:bg-[#fafafb]"
                href={`mailto:${link.email}?subject=${encodeURIComponent(`Join ${store.workspace.name}`)}&body=${encodeURIComponent(`Hi,\n\nYou're invited to join ${store.workspace.name}. Open this link to join:\n${link.url}\n\nThe link works for 7 days.`)}`}>Send by email</a>
            </div>
            <p className="help">For safety the link is shown only now. Copy it before closing.</p>
          </div>) : null}
      </Modal>

      <Confirm open={!!removing} title="Remove from workspace?" danger confirmText="Remove" busy={busy === "remove"} onClose={() => setRemoving(null)}
        onConfirm={() => void run("remove", async () => { await store.removeMember(removing!.userId); setRemoving(null); await load(); }, "Removed")}>
        <b>{removing?.email}</b> will lose access straight away. Documents they made stay in the workspace.
      </Confirm>
    </div>
  );
}
