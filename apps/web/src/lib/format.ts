import { format, formatDistanceToNowStrict, isToday, isTomorrow, isYesterday } from "date-fns";
import type { Category, InvoiceStatus, Priority, QuoteStatus, Role, WOStatus } from "./types";

const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** NPR uses Indian digit grouping (1,23,456). */
export const money = (v: unknown, opts: { decimals?: boolean; currency?: boolean } = {}) => {
  const n = Number(v ?? 0);
  const s = opts.decimals ? nf2.format(n) : nf.format(Math.round(n));
  return opts.currency === false ? s : `Rs ${s}`;
};

export const compactMoney = (v: unknown) => {
  const n = Number(v ?? 0);
  if (Math.abs(n) >= 1e7) return `Rs ${(n / 1e7).toFixed(2)} Cr`;
  if (Math.abs(n) >= 1e5) return `Rs ${(n / 1e5).toFixed(2)} L`;
  return money(n);
};

export const num = (v: unknown) => Number(v ?? 0);

export const d = (v?: string | Date | null, f = "d MMM yyyy") => (v ? format(new Date(v), f) : "—");
export const time = (v?: string | Date | null) => (v ? format(new Date(v), "h:mm a") : "—");
export const dt = (v?: string | Date | null) => (v ? format(new Date(v), "d MMM, h:mm a") : "—");
export const ago = (v?: string | Date | null) => (v ? `${formatDistanceToNowStrict(new Date(v))} ago` : "—");
export const relDay = (v?: string | Date | null) => {
  if (!v) return "Unscheduled";
  const x = new Date(v);
  if (isToday(x)) return `Today, ${format(x, "h:mm a")}`;
  if (isTomorrow(x)) return `Tomorrow, ${format(x, "h:mm a")}`;
  if (isYesterday(x)) return `Yesterday, ${format(x, "h:mm a")}`;
  return format(x, "EEE d MMM, h:mm a");
};
export const minutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim());

export const fullName = (p?: { firstName: string; lastName: string } | null) => (p ? `${p.firstName} ${p.lastName}` : "");
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");

export const CATEGORY_LABEL: Record<Category, string> = {
  HVAC: "HVAC", ELECTRICAL: "Electrical", PLUMBING: "Plumbing", APPLIANCE: "Appliance", EQUIPMENT: "Equipment", GENERAL: "General",
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as Category[];

export const STATUS_LABEL: Record<WOStatus, string> = {
  PENDING: "Pending", SCHEDULED: "Scheduled", DISPATCHED: "En route", IN_PROGRESS: "In progress", ON_HOLD: "On hold",
  COMPLETED: "Completed", APPROVED: "Approved", CANCELLED: "Cancelled",
};
export const PRIORITY_LABEL: Record<Priority, string> = { LOW: "Low", MEDIUM: "Normal", HIGH: "High", URGENT: "Urgent" };
export const ROLE_LABEL: Record<Role, string> = { OWNER: "Owner", ADMIN: "Admin", DISPATCHER: "Dispatcher", TECHNICIAN: "Technician", ACCOUNTANT: "Accountant" };
export const INVOICE_LABEL: Record<InvoiceStatus, string> = { DRAFT: "Draft", ISSUED: "Issued", PARTIALLY_PAID: "Part paid", PAID: "Paid", OVERDUE: "Overdue", VOID: "Void" };
export const QUOTE_LABEL: Record<QuoteStatus, string> = { DRAFT: "Draft", SENT: "Sent", APPROVED: "Approved", REJECTED: "Declined", EXPIRED: "Expired", CONVERTED: "Invoiced" };
export const METHOD_LABEL = { CASH: "Cash", BANK_TRANSFER: "Bank transfer", KHALTI: "Khalti", ESEWA: "eSewa", STRIPE: "Card (Stripe)" } as const;
export const SOURCE_LABEL = { PORTAL: "Web form", PHONE: "Phone", WHATSAPP: "WhatsApp", EMAIL: "Email", WALK_IN: "Walk-in" } as const;

export const can = {
  dispatch: (r?: Role) => r === "OWNER" || r === "ADMIN" || r === "DISPATCHER",
  finance: (r?: Role) => r === "OWNER" || r === "ADMIN" || r === "ACCOUNTANT",
  manage: (r?: Role) => r === "OWNER" || r === "ADMIN",
  field: (r?: Role) => r !== "ACCOUNTANT",
};
