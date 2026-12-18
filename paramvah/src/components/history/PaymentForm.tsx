"use client";
import { useState } from "react";
import { todayIso } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { PAYMENT_MODES, type DocRecord } from "@/lib/store/types";
import { DateInput } from "../editor/DateInput";
import { useStore } from "../StoreProvider";
import { Button, Field, useAction } from "../ui/controls";
import { Modal } from "../ui/modal";
import { balanceOf } from "./status";

export function PaymentForm({ doc, onClose, onSaved }: { doc: DocRecord; onClose: () => void; onSaved: (d: DocRecord) => void }) {
  const { store } = useStore();
  const { busy, run } = useAction();
  const bal = balanceOf(doc);
  const [v, setV] = useState({ date: todayIso(), amount: bal.toFixed(2), mode: "UPI", reference: "", note: "" });
  const amount = Number(v.amount.replace(/[₹,\s]/g, ""));
  const submit = () => run("pay", async () => {
    const d = await store.recordPayment(doc.id, { ...v, amount });
    onSaved(d); onClose();
  }, "Payment recorded");
  return (
    <Modal open onClose={onClose} title={`Record payment · ${doc.docNo}`}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy === "pay"} busyText="Saving…" disabled={!(amount > 0) || amount > bal + 0.005} onClick={submit}>Record payment</Button></>}>
      <div className="mb-4 grid grid-cols-3 gap-2 rounded-lg bg-[#f6f6f8] p-3 text-center text-[13px]">
        <div><div className="text-muted">Invoice total</div><b>{formatINR(doc.grandTotal)}</b></div>
        <div><div className="text-muted">Paid so far</div><b>{formatINR(doc.paid)}</b></div>
        <div><div className="text-muted">Balance</div><b className="text-accent">{formatINR(bal)}</b></div>
      </div>
      <form className="grid gap-3.5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Amount received (₹)" error={amount > bal + 0.005 ? `More than the balance of ${formatINR(bal)}.` : undefined}>{(id) => (
          <input id={id} className="input text-right tabular-nums" inputMode="decimal" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} />)}</Field>
        <Field label="Date received">{(id) => <DateInput id={id} value={v.date} onChange={(date) => setV({ ...v, date })} />}</Field>
        <Field label="Mode">{(id) => (
          <select id={id} className="input" value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })}>
            {PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}
          </select>)}</Field>
        <Field label="Reference (UTR / cheque no.)">{(id) => <input id={id} className="input" value={v.reference} onChange={(e) => setV({ ...v, reference: e.target.value })} />}</Field>
        <Field label="Note (optional)" full>{(id) => <input id={id} className="input" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />}</Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
