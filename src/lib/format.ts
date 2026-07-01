import type {
  EncashmentStatus,
  OrderStatus,
  CxStatus,
  RefundStatus,
  UserRole,
} from "./types";

export const PAGE_SIZE = 50;

export function money(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  return Number(v).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const diff = new Date(iso).getTime() - Date.now();
  return Math.ceil(diff / 86400000);
}

// Phase 1 only surfaces pending/deposited/rejected in the UI ("Check Deposit
// Status": Pending/Deposited/Bounced) — encashed and on_hold stay valid in
// the DB enum for forward-compatibility but aren't offered as choices.
export const ENCASHMENT_META: Record<EncashmentStatus, { label: string; className: string }> = {
  pending:   { label: "Pending",   className: "bg-marigold-tint text-marigold" },
  deposited: { label: "Deposited", className: "bg-blue-50 text-blue-700" },
  encashed:  { label: "Deposited", className: "bg-blue-50 text-blue-700" },
  rejected:  { label: "Bounced",   className: "bg-postal-tint text-postal" },
  on_hold:   { label: "On Hold",   className: "bg-line text-ink-soft" },
};

// Phase 1 only surfaces pending/ordered in the UI ("Order Status":
// Pending/Order Placed) — completed/bounced/cancelled stay valid in the DB
// enum for forward-compatibility but aren't offered as choices.
export const ORDER_META: Record<OrderStatus, { label: string; className: string }> = {
  pending:   { label: "Pending",      className: "bg-marigold-tint text-marigold" },
  ordered:   { label: "Order Placed", className: "bg-blue-50 text-blue-700" },
  completed: { label: "Completed",    className: "bg-verified-tint text-verified" },
  bounced:   { label: "Bounced",      className: "bg-postal-tint text-postal" },
  on_hold:   { label: "On Hold",      className: "bg-line text-ink-soft" },
  cancelled: { label: "Cancelled",    className: "bg-line text-ink-soft" },
};

export const CX_STATUS_META: Record<CxStatus, { label: string }> = {
  contacted_awaiting_response:   { label: "Contacted — Awaiting Response" },
  customer_confirmed_sending:    { label: "Customer Confirmed Sending" },
  resolved:                      { label: "Resolved" },
  cannot_reach:                  { label: "Cannot Reach" },
  escalated:                     { label: "Escalated" },
};

export const REFUND_META: Record<RefundStatus, { label: string; className: string }> = {
  pending:              { label: "Pending",              className: "bg-marigold-tint text-marigold" },
  issued:               { label: "Issued",               className: "bg-blue-50 text-blue-700" },
  claimed:              { label: "Claimed",              className: "bg-verified-tint text-verified" },
  expired:              { label: "Expired",              className: "bg-postal-tint text-postal" },
  returned_to_company:  { label: "Returned to Company",  className: "bg-line text-ink-soft" },
};

export const ROLE_LABELS: Record<UserRole, string> = {
  uploader:                    "Uploader",
  check_encashment_approver:   "Check / Encashment Approver",
  order_manager:               "Order Manager",
  cx_agent:                    "CX Agent",
  admin:                       "Admin",
};

// A person can hold more than one role. `admin` always has universal access,
// regardless of what else is in their role list (same as pre-multi-role behavior).
export function hasRole(userRoles: UserRole[] | null | undefined, ...wanted: UserRole[]): boolean {
  if (!userRoles || userRoles.length === 0) return false;
  if (userRoles.includes("admin")) return true;
  return wanted.some(r => userRoles.includes(r));
}
