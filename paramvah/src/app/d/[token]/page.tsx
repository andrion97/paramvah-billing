import { Suspense } from "react";
import { SharedDocument } from "./SharedDocument";

export const metadata = { title: "Document", robots: { index: false, follow: false } };
export default function Page() {
  return <Suspense fallback={<main className="min-h-screen bg-canvas" />}><SharedDocument /></Suspense>;
}
