"use client";
import { useState } from "react";
import { GST_STATES, isValidGstin } from "@/lib/gst";
import { emptyCustomer, type Customer } from "@/lib/records";
import { useStore } from "../StoreProvider";
import { Button, Field, useAction } from "../ui/controls";
import { Modal } from "../ui/modal";

/** Add/edit a customer. Used on the Customers page and inline in the document editor. */
export function CustomerForm({ open, initial, onClose, onSaved }: {
  open: boolean; initial?: Customer | null; onClose: () => void; onSaved: (c: Customer) => void;
}) {
  const { store } = useStore();
  const { busy, run } = useAction();
  const [v, setV] = useState<Omit<Customer, "id">>(() => (initial ? { ...initial } : emptyCustomer()));
  const set = (k: keyof Omit<Customer, "id">, val: string) => setV((x) => {
    const next = { ...x, [k]: val };
    if (k === "gstin" && isValidGstin(val)) next.stateCode = val.toUpperCase().slice(0, 2); // GSTIN decides the state
    return next;
  });
  const submit = () => run("save", async () => {
    const saved = await store.saveCustomer({ ...v, id: initial?.id });
    onSaved(saved);
    onClose();
  }, initial ? "Customer updated" : "Customer added");

  const input = (k: keyof Omit<Customer, "id">, label: string, opts: { full?: boolean; upper?: boolean; help?: string; area?: boolean; type?: string } = {}) => (
    <Field label={label} full={opts.full} help={opts.help}>{(id) => opts.area
      ? <textarea id={id} className="input min-h-20" value={String(v[k] ?? "")} onChange={(e) => set(k, e.target.value)} />
      : <input id={id} type={opts.type ?? "text"} className={`input ${opts.upper ? "uppercase" : ""}`} value={String(v[k] ?? "")} onChange={(e) => set(k, e.target.value)} />}
    </Field>
  );

  return (
    <Modal open={open} onClose={onClose} title={initial ? "Edit customer" : "New customer"} wide
      footer={<><Button onClick={onClose} disabled={busy === "save"}>Cancel</Button><Button variant="primary" loading={busy === "save"} busyText="Saving…" onClick={submit}>Save customer</Button></>}>
      <form className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {input("name", "Customer / company name", { full: true })}
        {input("gstin", "GSTIN (optional)", { upper: true, help: "Leave empty for unregistered customers." })}
        <Field label="State" help="Decides CGST + SGST or IGST.">{(id) => (
          <select id={id} className="input" value={v.stateCode} onChange={(e) => set("stateCode", e.target.value)} disabled={isValidGstin(v.gstin)}>
            <option value="">Choose state…</option>
            {GST_STATES.map(([c, n]) => <option key={c} value={c}>{c} – {n}</option>)}
          </select>)}</Field>
        {input("billingAddress", "Billing address", { full: true, area: true })}
        {input("shippingAddress", "Site / shipping address (optional)", { full: true, area: true })}
        {input("contactPerson", "Contact person")}
        {input("phone", "Phone", { type: "tel" })}
        {input("email", "Email", { type: "email" })}
        {input("notes", "Notes")}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
