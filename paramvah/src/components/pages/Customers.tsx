"use client";
import { Archive, ArchiveRestore, FileSpreadsheet, Pencil, Plus, Search, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { stateName } from "@/lib/gst";
import type { Customer } from "@/lib/records";
import { CustomerForm } from "../records/CustomerForm";
import { ImportDialog } from "../records/ImportDialog";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { Button, EmptyState, Pill, Skeleton, Toggle, useAction } from "../ui/controls";

export function CustomersPage() {
  const { store } = useStore();
  const { busy, run } = useAction();
  const [list, setList] = useState<Customer[] | null>(null);
  const [q, setQ] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Customer | null | undefined>(undefined); // undefined = closed, null = new
  const [importing, setImporting] = useState(false);

  const load = useCallback(() => store.listCustomers(true).then(setList).catch(() => setList([])), [store]);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list ?? []).filter((c) => (showArchived || !c.archived) &&
      (!t || [c.name, c.gstin, c.phone, c.contactPerson, c.billingAddress].some((x) => x.toLowerCase().includes(t))));
  }, [list, q, showArchived]);

  return (
    <>
      <PageHeader title="Customers" sub={list ? `${list.filter((c) => !c.archived).length} active` : undefined}
        actions={<>
          <Button onClick={() => setImporting(true)}><FileSpreadsheet className="size-4" /><span className="hidden sm:inline">Import</span></Button>
          <Button variant="primary" onClick={() => setEditing(null)}><Plus className="size-4" />New customer</Button>
        </>} />
      <PageBody>
        <div className="card">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <label className="relative min-w-60 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input className="input pl-9!" placeholder="Search name, GSTIN, phone…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
            </label>
            <div className="[&>label]:sm:col-span-1"><Toggle checked={showArchived} onChange={setShowArchived} label="Show archived" /></div>
          </div>
          {!list ? <div className="space-y-3"><Skeleton /><Skeleton /><Skeleton className="w-2/3" /></div>
            : !list.length ? (
              <EmptyState icon={<Users />} title="No customers yet" action={<Button variant="primary" onClick={() => setEditing(null)}><Plus className="size-4" />Add your first customer</Button>}>
                Save customers once and pick them when you make a quotation or invoice. Their state decides CGST + SGST or IGST.
                <div className="mt-3"><button type="button" className="font-semibold text-accent" onClick={() => setImporting(true)}>Or import them from Excel / CSV</button></div>
              </EmptyState>
            ) : !shown.length ? <p className="py-8 text-center text-muted">No customers match “{q}”.</p> : (
              <div className="overflow-hidden rounded-lg border border-line">
                {shown.map((c) => (
                  <div key={c.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-3 first:border-t-0 ${c.archived ? "bg-[#fafafb] text-muted" : "bg-white"}`}>
                    <div className="min-w-0 flex-1 basis-60">
                      <div className="font-semibold text-ink">{c.name} {c.archived ? <Pill>Archived</Pill> : null}</div>
                      <div className="truncate text-[12.5px] text-muted">{[c.contactPerson, c.phone, c.billingAddress.split("\n")[0]].filter(Boolean).join(" · ") || "—"}</div>
                    </div>
                    <div className="w-44 text-[12.5px]"><div className="font-mono">{c.gstin || "Unregistered"}</div><div className="text-muted">{c.stateCode ? stateName(c.stateCode) : "State not set"}</div></div>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}><Pencil className="size-4" />Edit</Button>
                      <Button size="sm" variant="ghost" loading={busy === c.id} onClick={() => run(c.id, async () => { await store.setCustomerArchived(c.id, !c.archived); await load(); }, c.archived ? "Customer restored" : "Customer archived")}>
                        {c.archived ? <><ArchiveRestore className="size-4" />Restore</> : <><Archive className="size-4" />Archive</>}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          <p className="mt-3 text-xs text-muted">Archived customers are hidden from pickers but kept, so past documents stay intact.</p>
        </div>
      </PageBody>
      {importing ? <ImportDialog kind="customers" existingNames={(list ?? []).map((c) => c.name)} onClose={() => setImporting(false)} onDone={() => void load()} /> : null}
      {editing !== undefined ? <CustomerForm key={editing?.id ?? "new"} open initial={editing} onClose={() => setEditing(undefined)} onSaved={() => load()} /> : null}
    </>
  );
}
