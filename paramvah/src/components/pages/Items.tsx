"use client";
import { Archive, ArchiveRestore, FileSpreadsheet, Package, Pencil, Plus, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatINR } from "@/lib/money";
import type { Item } from "@/lib/records";
import { ImportDialog } from "../records/ImportDialog";
import { ItemForm } from "../records/ItemForm";
import { PageBody, PageHeader } from "../Shell";
import { useStore } from "../StoreProvider";
import { Button, EmptyState, Pill, Skeleton, Toggle, useAction } from "../ui/controls";

export function ItemsPage() {
  const { store, settings } = useStore();
  const { busy, run } = useAction();
  const [list, setList] = useState<Item[] | null>(null);
  const [q, setQ] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Item | null | undefined>(undefined);
  const [importing, setImporting] = useState(false);

  const load = useCallback(() => store.listItems(true).then(setList).catch(() => setList([])), [store]);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list ?? []).filter((c) => (showArchived || !c.archived) && (!t || [c.name, c.hsnSac, c.description].some((x) => x.toLowerCase().includes(t))));
  }, [list, q, showArchived]);

  return (
    <>
      <PageHeader title="Items" sub={list ? `${list.filter((c) => !c.archived).length} in your catalogue` : undefined}
        actions={<>
          <Button onClick={() => setImporting(true)}><FileSpreadsheet className="size-4" /><span className="hidden sm:inline">Import</span></Button>
          <Button variant="primary" onClick={() => setEditing(null)}><Plus className="size-4" />New item</Button>
        </>} />
      <PageBody>
        <div className="card">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <label className="relative min-w-60 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <input className="input pl-9!" placeholder="Search items or HSN/SAC…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search items" />
            </label>
            <Toggle checked={showArchived} onChange={setShowArchived} label="Show archived" />
          </div>
          {!list ? <div className="space-y-3"><Skeleton /><Skeleton /><Skeleton className="w-2/3" /></div>
            : !list.length ? (
              <EmptyState icon={<Package />} title="Your catalogue is empty" action={<Button variant="primary" onClick={() => setEditing(null)}><Plus className="size-4" />Add your first item</Button>}>
                Save work items you quote often — with unit, rate and GST — and pick them in a document with a few keystrokes.
                <div className="mt-3"><button type="button" className="font-semibold text-accent" onClick={() => setImporting(true)}>Or import them from Excel / CSV</button></div>
              </EmptyState>
            ) : !shown.length ? <p className="py-8 text-center text-muted">No items match “{q}”.</p> : (
              <div className="overflow-hidden rounded-lg border border-line">
                <div className="hidden grid-cols-[1fr_90px_70px_120px_70px_170px] gap-3 bg-[#f6f6f8] px-4 py-2 text-xs font-semibold text-muted md:grid">
                  <span>Item</span><span>{settings?.gst.codeLabel ?? "HSN/SAC"}</span><span>Unit</span><span className="text-right">Rate</span><span className="text-center">GST</span><span />
                </div>
                {shown.map((c) => (
                  <div key={c.id} className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 border-t border-line px-4 py-3 first:border-t-0 md:grid-cols-[1fr_90px_70px_120px_70px_170px] ${c.archived ? "bg-[#fafafb] text-muted" : "bg-white"}`}>
                    <div className="min-w-0"><div className="font-semibold text-ink">{c.name} {c.archived ? <Pill>Archived</Pill> : null}</div>
                      {c.description ? <div className="truncate text-[12.5px] text-muted">{c.description}</div> : null}
                      <div className="text-[12.5px] text-muted md:hidden">{c.hsnSac || "—"} · {formatINR(c.rate)} / {c.unit || "—"} · GST {c.gstRate ?? settings?.gst.defaultRate}%</div></div>
                    <span className="hidden font-mono text-[13px] md:block">{c.hsnSac || "—"}</span>
                    <span className="hidden md:block">{c.unit || "—"}</span>
                    <span className="hidden text-right tabular-nums md:block">{formatINR(c.rate)}</span>
                    <span className="hidden text-center md:block">{c.gstRate === null ? <span className="text-muted">{settings?.gst.defaultRate}%*</span> : `${c.gstRate}%`}</span>
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}><Pencil className="size-4" /><span className="hidden sm:inline">Edit</span></Button>
                      <Button size="sm" variant="ghost" loading={busy === c.id} onClick={() => run(c.id, async () => { await store.setItemArchived(c.id, !c.archived); await load(); }, c.archived ? "Item restored" : "Item archived")}>
                        {c.archived ? <><ArchiveRestore className="size-4" /><span className="hidden sm:inline">Restore</span></> : <><Archive className="size-4" /><span className="hidden sm:inline">Archive</span></>}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          <p className="mt-3 text-xs text-muted">* uses your default GST rate. Archived items are hidden from pickers but kept.</p>
        </div>
      </PageBody>
      {importing ? <ImportDialog kind="items" existingNames={(list ?? []).map((i) => i.name)} onClose={() => setImporting(false)} onDone={() => void load()} /> : null}
      {editing !== undefined ? <ItemForm key={editing?.id ?? "new"} open initial={editing} onClose={() => setEditing(undefined)} onSaved={() => load()} /> : null}
    </>
  );
}
