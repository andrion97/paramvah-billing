"use client";
import { useState } from "react";
import { emptyItem, UNITS, type Item } from "@/lib/records";
import { useStore } from "../StoreProvider";
import { Button, Field, useAction } from "../ui/controls";
import { Modal } from "../ui/modal";

export function ItemForm({ open, initial, onClose, onSaved }: {
  open: boolean; initial?: Item | null; onClose: () => void; onSaved: (i: Item) => void;
}) {
  const { store, settings } = useStore();
  const { busy, run } = useAction();
  const [v, setV] = useState(() => {
    const base = initial ? { ...initial } : { ...emptyItem(), hsnSac: settings?.gst.defaultCode ?? "" };
    return { ...base, rate: String(base.rate ?? ""), gstRate: base.gstRate === null ? "" : String(base.gstRate) };
  });
  const set = (k: keyof typeof v, val: string) => setV((x) => ({ ...x, [k]: val }));
  const submit = () => run("save", async () => {
    const saved = await store.saveItem({ ...v, id: initial?.id, rate: Number(v.rate.replace(/[₹,\s]/g, "")) || 0, gstRate: v.gstRate === "" ? null : Number(v.gstRate) });
    onSaved(saved); onClose();
  }, initial ? "Item updated" : "Item added");

  return (
    <Modal open={open} onClose={onClose} title={initial ? "Edit item" : "New item"}
      footer={<><Button onClick={onClose} disabled={busy === "save"}>Cancel</Button><Button variant="primary" loading={busy === "save"} busyText="Saving…" onClick={submit}>Save item</Button></>}>
      <form className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Item / work name" full>{(id) => <input id={id} className="input" value={v.name} onChange={(e) => set("name", e.target.value)} />}</Field>
        <Field label="Longer description (optional)" full help="Added under the name on documents.">{(id) => <textarea id={id} className="input min-h-16" value={v.description} onChange={(e) => set("description", e.target.value)} />}</Field>
        <Field label={settings?.gst.codeLabel ?? "HSN/SAC"}>{(id) => <input id={id} inputMode="numeric" className="input" value={v.hsnSac} onChange={(e) => set("hsnSac", e.target.value)} />}</Field>
        <Field label="Unit">{(id) => (
          <><input id={id} list="units" className="input" value={v.unit} onChange={(e) => set("unit", e.target.value)} />
            <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist></>)}</Field>
        <Field label="Rate (₹)">{(id) => <input id={id} inputMode="decimal" className="input" value={v.rate} onChange={(e) => set("rate", e.target.value)} />}</Field>
        <Field label="GST rate">{(id) => (
          <select id={id} className="input" value={v.gstRate} onChange={(e) => set("gstRate", e.target.value)}>
            <option value="">Default ({settings?.gst.defaultRate ?? 18}%)</option>
            {(settings?.gst.rates ?? []).map((r) => <option key={r} value={r}>{r}%</option>)}
          </select>)}</Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
