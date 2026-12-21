import { Suspense } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { InviteAccept } from "./InviteAccept";
export const metadata = { title: "Join a workspace" };
export default function Page() {
  return <Suspense fallback={<AuthCard title="Checking your invite…"><div className="skeleton h-4" /></AuthCard>}><InviteAccept /></Suspense>;
}
