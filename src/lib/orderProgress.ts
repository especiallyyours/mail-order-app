import type { ExtractionStatus, MailOrderRow, OrderStatus } from "./types";

export interface ProgressField {
  key: string;
  label: string;
  done: boolean;
}

export type ProgressPhase = "reading" | "ai_filled" | "reviewed" | "placed";

export interface OrderProgress {
  percent: number;
  phase: ProgressPhase;
  missing: ProgressField[];
}

// Fields a human reviews during the initial pass over a scanned/imported
// order — deliberately excludes order-placement (Shopify #, items ordered)
// and refund fields, since those belong to later workflow stages already
// gated by order_status/encashment_status, not this checklist.
export type ReviewableOrder = Pick<MailOrderRow,
  | "form_no" | "date_received" | "customer_name" | "phone" | "email"
  | "address" | "city" | "state" | "zip"
  | "payment_method" | "amount_received" | "mail_order_amount"
  | "credit_card_number" | "credit_card_cvv" | "money_order_number" | "cheque_number"
  | "form_saved_at"
> & { order_status: OrderStatus; extraction_status: ExtractionStatus };

function buildChecklist(order: ReviewableOrder, hasItems: boolean): ProgressField[] {
  const checks: ProgressField[] = [
    { key: "form_no", label: "Form No", done: !!order.form_no },
    { key: "date_received", label: "Date Received", done: !!order.date_received },
    { key: "customer_name", label: "Customer Name", done: !!order.customer_name },
    { key: "phone", label: "Phone", done: !!order.phone },
    { key: "email", label: "Email", done: !!order.email },
    { key: "address", label: "Address", done: !!order.address },
    { key: "city", label: "City", done: !!order.city },
    { key: "state", label: "State", done: !!order.state },
    { key: "zip", label: "Zip", done: !!order.zip },
    { key: "payment_method", label: "Payment Method", done: !!order.payment_method },
    { key: "mail_order_amount", label: "Mail Order Amount", done: order.mail_order_amount != null },
    { key: "items", label: "Items Requested", done: hasItems },
  ];

  if (order.payment_method === "credit_card") {
    checks.push({ key: "credit_card_number", label: "Credit Card Number", done: !!order.credit_card_number });
    checks.push({ key: "credit_card_cvv", label: "Credit Card CVV", done: !!order.credit_card_cvv });
  } else if (order.payment_method === "money_order") {
    checks.push({ key: "money_order_number", label: "Money Order #", done: !!order.money_order_number });
    checks.push({ key: "amount_received", label: "Amount Received", done: order.amount_received != null });
  } else if (order.payment_method === "cheque") {
    checks.push({ key: "cheque_number", label: "Cheque #", done: !!order.cheque_number });
    checks.push({ key: "amount_received", label: "Amount Received", done: order.amount_received != null });
  }

  return checks;
}

// Progress climbs in three bands, only ever recomputed from saved (not
// in-flight/typed) data:
//  - 5%:        AI is still reading the scan.
//  - 10-60%:    AI has filled in what it could; % reflects how much of the
//               review checklist it managed to complete on its own.
//  - 60-95%:    a human has saved the form at least once; % reflects the
//               same checklist against the current saved data, so it climbs
//               as more fields get filled in and saved.
//  - 100%:      only once the order has actually been placed — a fully
//               filled-in form that hasn't been ordered yet still caps at 95.
export function computeOrderProgress(order: ReviewableOrder, hasItems: boolean): OrderProgress {
  if (order.order_status === "ordered" || order.order_status === "completed") {
    return { percent: 100, phase: "placed", missing: [] };
  }

  const checks = buildChecklist(order, hasItems);
  const missing = checks.filter(c => !c.done);
  const completeness = checks.length === 0 ? 1 : (checks.length - missing.length) / checks.length;

  if (order.extraction_status === "pending") {
    return { percent: 5, phase: "reading", missing };
  }

  const reviewed = !!order.form_saved_at;
  const percent = reviewed
    ? Math.round(60 + completeness * 35)
    : Math.round(10 + completeness * 50);

  return { percent: Math.min(95, percent), phase: reviewed ? "reviewed" : "ai_filled", missing };
}
