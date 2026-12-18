"use client";
import { Hammer } from "lucide-react";
import Link from "next/link";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { EmptyState } from "../ui/controls";

export function Placeholder({ title, phase }: { title: string; phase: number }) {
  const { store } = useStore();
  return (
    <>
      <PageHeader title={title} />
      <PageBody>
        <div className="card">
          <EmptyState icon={<Hammer />} title={`${title} arrives in Phase ${phase}`}
            action={<Link href={store.basePath} className="rounded-lg border border-line bg-white px-3.5 py-2 font-semibold">Back to dashboard</Link>}>
            The app is being built in phases so each part can be tested. This page will be ready in Phase {phase}.
          </EmptyState>
        </div>
      </PageBody>
    </>
  );
}
