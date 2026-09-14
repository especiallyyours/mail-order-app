import type {
  EncashmentStatus,
  OrderStatus,
  CxStatus,
  RefundStatus,
  ExtractionStatus,
  UserRole,
  ItemFulfillmentStatus,
} from "./types";

export const PAGE_SIZE = 50;

export function money(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  return Number(v).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  // A bare "YYYY-MM-DD" (a Postgres `date` column, no time component) is
  // parsed by `new Date(...)` as UTC midnight, then converted back to the
  // browser's local timezone for display — in any timezone behind UTC that
  // silently lands on the previous day. Appending a local (no "Z") midnight
  // time makes it parse as a local calendar day instead, so it always
  // displays as the date actually stored. Full timestamps (with a "T"
  // already) are unaffected and parse as before.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return d.toLocaleDateString("en-US", {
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
  // Same bare-date UTC-midnight parsing issue as fmtDate above — used for
  // refund-expiry countdowns, so getting this off by a day is a real
  // financial-deadline bug, not just a cosmetic one.
  const target = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  const diff = target.getTime() - Date.now();
  return Math.ceil(diff / 86400000);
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

export const ITEM_FULFILLMENT_META: Record<ItemFulfillmentStatus, { label: string; className: string }> = {
  pending:     { label: "Pending",     className: "bg-marigold-tint text-marigold" },
  wro_created: { label: "Pre Order",   className: "bg-blue-50 text-blue-700" },
  placed:      { label: "Placed",      className: "bg-verified-tint text-verified" },
  refund:      { label: "Refund",      className: "bg-postal-tint text-postal" },
};

// Gate used everywhere old-vs-new order UI/logic branches. An order has
// opted into item-level tracking the moment ANY of its order_items rows has
// a non-null fulfillment_status — never true for an order nobody has
// touched with the new flow, so legacy orders are guaranteed to keep
// working through the old manual status dropdown / free-text placement
// fields untouched.
export function hasItemLevelTracking(items: { fulfillment_status: ItemFulfillmentStatus | null }[]): boolean {
  return items.some((it) => it.fulfillment_status != null);
}

// Only ever meaningful for an opted-in order (see hasItemLevelTracking).
// pending unless every item has resolved to placed/refund — collapses the
// old 3-way pending/ordered/completed to a 2-way pending/completed flow,
// since item-level filters already give finer-grained visibility than a
// hidden "in progress" order-level state ever did.
export function computeOrderStatusFromItems(items: { fulfillment_status: ItemFulfillmentStatus | null }[]): OrderStatus {
  const allResolved =
    items.length > 0 &&
    items.every((it) => it.fulfillment_status === "placed" || it.fulfillment_status === "refund");
  return allResolved ? "completed" : "pending";
}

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
