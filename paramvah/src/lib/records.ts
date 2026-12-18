/** Customers and catalogue items: types and validation shared by the live app and the demo. */
import { isValidGstin, stateName } from "./gst";
import { round2 } from "./money";

export type Customer = {
  id: string; name: string; contactPerson: string; gstin: string; stateCode: string;
  billingAddress: string; shippingAddress: string; email: string; phone: string; notes: string;
  archived: boolean; updatedAt?: string;
};
export type Item = {
  id: string; name: string; description: string; hsnSac: string; unit: string;
  rate: number; gstRate: number | null; archived: boolean; updatedAt?: string;
};

export const UNITS = ["nos", "sqm", "sqft", "cum", "cft", "rmt", "rft", "kg", "MT", "bag", "ltr", "LS", "day", "hr", "month", "job"];

const clean = (s: unknown, max = 300) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);

export function emptyCustomer(): Omit<Customer, "id"> {
  return { name: "", contactPerson: "", gstin: "", stateCode: "", billingAddress: "", shippingAddress: "", email: "", phone: "", notes: "", archived: false };
}
export function emptyItem(): Omit<Item, "id"> {
  return { name: "", description: "", hsnSac: "", unit: "nos", rate: 0, gstRate: null, archived: false };
}

export function validateCustomer(c: Partial<Customer>): Omit<Customer, "id" | "updatedAt"> {
  const o = {
    name: clean(c.name, 160), contactPerson: clean(c.contactPerson, 120), gstin: clean(c.gstin, 15).toUpperCase(),
    stateCode: clean(c.stateCode, 2), billingAddress: clean(c.billingAddress, 600), shippingAddress: clean(c.shippingAddress, 600),
    email: clean(c.email, 160), phone: clean(c.phone, 40), notes: clean(c.notes, 1000), archived: !!c.archived,
  };
  if (!o.name) throw new Error("Customer name is required.");
  if (o.gstin) {
    if (!isValidGstin(o.gstin)) throw new Error("The GSTIN doesn't look valid. Please check it.");
    o.stateCode = o.gstin.slice(0, 2);
  }
  if (o.stateCode && !stateName(o.stateCode)) throw new Error("Choose a valid state.");
  if (o.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(o.email)) throw new Error("Email address doesn't look valid.");
  return o;
}

export function validateItem(i: Partial<Item>, allowedRates: number[]): Omit<Item, "id" | "updatedAt"> {
  const rate = Number(String(i.rate ?? 0).replace(/[₹,\s]/g, ""));
  const gst = i.gstRate === null || i.gstRate === undefined || String(i.gstRate) === "" ? null : Number(i.gstRate);
  const o = {
    name: clean(i.name, 200), description: clean(i.description, 1000), hsnSac: clean(i.hsnSac, 8), unit: clean(i.unit, 20),
    rate: round2(rate), gstRate: gst, archived: !!i.archived,
  };
  if (!o.name) throw new Error("Item name is required.");
  if (!Number.isFinite(rate) || rate < 0) throw new Error("Rate must be a number of 0 or more.");
  if (o.hsnSac && !/^\d{4,8}$/.test(o.hsnSac)) throw new Error("HSN/SAC should be 4–8 digits.");
  if (o.gstRate !== null && !allowedRates.includes(o.gstRate)) throw new Error("Choose one of your GST rates (Settings → GST).");
  return o;
}
