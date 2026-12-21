/** What each role may do. The database enforces the same rules; this just hides buttons people can't use. */
import type { Role } from "./store/types";

export type Action =
  | "settings" | "team" | "layouts" | "numbering" | "letterhead"
  | "issueQuotation" | "issueInvoice" | "payments" | "cancel" | "revise" | "records";

const MATRIX: Record<Action, Role[]> = {
  settings: ["owner", "admin"],
  team: ["owner", "admin"],
  layouts: ["owner", "admin"],
  numbering: ["owner", "admin"],
  letterhead: ["owner", "admin"],
  issueQuotation: ["owner", "admin", "accountant", "sales"],
  issueInvoice: ["owner", "admin", "accountant"],
  payments: ["owner", "admin", "accountant"],
  cancel: ["owner", "admin", "accountant"],
  revise: ["owner", "admin", "accountant"],
  records: ["owner", "admin", "accountant", "sales"],
};

export const can = (role: Role | undefined, action: Action) => !!role && MATRIX[action].includes(role);

export const ROLE_INFO: Record<Role, { label: string; desc: string }> = {
  owner: { label: "Owner", desc: "Everything, including team and workspace settings." },
  admin: { label: "Admin", desc: "Everything except changing the owner." },
  accountant: { label: "Accountant", desc: "Invoices, payments, cancel and revise. No settings or team." },
  sales: { label: "Sales", desc: "Customers, items, drafts and quotations. No invoices or payments." },
};
