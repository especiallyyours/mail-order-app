import type {
  EncashmentStatus,
  OrderStatus,
  CxStatus,
  RefundStatus,
  ExtractionStatus,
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

// ISO date bounds for "0 to N days from now", e.g. for querying rows whose
// date column falls within the next N days. Exact SQL-side equivalent of
// filtering with daysUntil(iso) between 0 and N.
export function dateWindowISO(days: number): { from: string; to: string } {
  const from = new Date().toISOString().slice(0, 10);
  const to = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  return { from, to };
}

// Phase 1 only surfaces pending/deposited/rejected in the UI ("Cheque Deposit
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

// "done" (the common case — AI filled the fields successfully) renders no
// badge at all; only the exceptions worth a reviewer's attention show one.
export const EXTRACTION_META: Record<ExtractionStatus, { label: string; className: string } | null> = {
  pending: { label: "Reading…",             className: "bg-line text-ink-soft" },
  failed:  { label: "Needs Manual Review",  className: "bg-postal-tint text-postal" },
  done:    null,
};

// Plain-language "what happens next" for the order's current state — shown in
// OrderClient's Status section so every role viewing an order (not just the
// person who last acted) understands what's pending and who's responsible.
// Order of checks matters: most-blocking/most-relevant condition wins.
export function nextStepLabel(order: {
  encashment_status: EncashmentStatus;
  order_status: OrderStatus;
  refund_status?: RefundStatus | null;
}): string | null {
  if (order.order_status === "completed") return null;

  if (order.order_status === "bounced") {
    return "Needs CX follow-up with the customer.";
  }
  if (order.encashment_status === "rejected") {
    return "Cheque bounced — needs CX follow-up with the customer.";
  }
  if (order.encashment_status === "pending") {
    return "Awaiting cheque deposit confirmation from the Cheque / Encashment Approver.";
  }
  if (
    (order.encashment_status === "deposited" || order.encashment_status === "encashed") &&
    order.order_status === "pending"
  ) {
    return "Ready for the Order Manager to place this order.";
  }
  if (order.order_status === "ordered") {
    return order.refund_status === "pending" || order.refund_status === "issued"
      ? "Order placed — refund still in progress with the Cheque / Encashment Approver."
      : "Order placed. Awaiting completion.";
  }
  return null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  uploader:                    "Uploader",
  check_encashment_approver:   "Cheque / Encashment Approver",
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
