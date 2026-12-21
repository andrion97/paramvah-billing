/** UPI payment links and QR codes (NPCI "upi://pay" format), as plain data so they can be saved in a document snapshot. */
import QRCode from "qrcode";

/** Common per-payment UPI limit (₹1 lakh). Above it the QR carries no amount. */
export const UPI_AMOUNT_LIMIT = 100000;

export const isValidVpa = (v: string) => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test(v.trim());

export function upiLink(o: { vpa: string; payee: string; amount: number; note: string }): string {
  // The UPI ID is sent as-is (it's validated to safe characters); some UPI apps don't decode "%40".
  const parts = [`pa=${o.vpa.trim()}`, `pn=${encodeURIComponent(o.payee.slice(0, 50))}`];
  if (o.amount > 0) parts.push(`am=${o.amount.toFixed(2)}`);
  parts.push("cu=INR");
  if (o.note) parts.push(`tn=${encodeURIComponent(o.note.slice(0, 80))}`);
  return `upi://pay?${parts.join("&")}`;
}

/** QR modules as rows of "0"/"1" (compact and JSON-safe). */
export function qrRows(text: string): string[] {
  const q = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = q.modules.size, out: string[] = [];
  for (let y = 0; y < n; y++) {
    let row = "";
    for (let x = 0; x < n; x++) row += q.modules.data[y * n + x] ? "1" : "0";
    out.push(row);
  }
  return out;
}
