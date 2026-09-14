"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ScanViewer } from "./ScanViewer";
import { RemarksThread } from "@/components/RemarksThread";
import { ItemSearchInput } from "@/components/ItemSearchInput";
import { CustomerSearchInput, type CustomerMatch } from "@/components/CustomerSearchInput";
import { HelpTip } from "@/components/HelpTip";
import { Spinner } from "@/components/Spinner";
import { EncashmentBadge, OrderBadge, RefundBadge, ExtractionBadge } from "@/components/StatusBadge";
import { OrderProgressBadge } from "@/components/OrderProgress";
import { money, daysUntil, hasRole, nextStepLabel, hasItemLevelTracking, computeOrderStatusFromItems, ITEM_FULFILLMENT_META } from "@/lib/format";
import { isFullyCleared, sumInstrumentAmounts } from "@/lib/paymentInstruments";
import type { OrderProgress } from "@/lib/orderProgress";
import type {
  UserRole, MailOrderRow, OrderItemRow, PaymentInstrumentRow, InstrumentType, PaymentMethod,
  EncashmentStatus, OrderStatus, RefundStatus, ExtractionStatus, CxStatus, ItemRow, ItemFulfillmentStatus,
} from "@/lib/types";

// ─── helpers ───────────────────────────────────────────────────────────────

// Flat fee applied to every order's total, regardless of items — not a
// per-order field in the database since it never varies.
const MAIL_ORDER_FEE = 2.95;

function parseNum(s: string | null | undefined): number | null {
  if (!s) return null;
  const n = Number(String(s).replace(/[$,]/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function Field({
  label, value, onChange, mono, disabled, type = "text", span2, placeholder, labelExtra,
}: {
  label: string; value: string; onChange?: (v: string) => void;
  mono?: boolean; disabled?: boolean; type?: string; span2?: boolean; placeholder?: string; labelExtra?: React.ReactNode;
}) {
  return (
    <label className={`block ${span2 ? "col-span-2" : ""}`}>
      <span className="eyebrow mb-1 flex items-center gap-1.5">
        {label}
        {labelExtra}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        className={`w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${mono ? "font-mono" : ""}`}
      />
    </label>
  );
}

// Masked by default (type="password") since this holds a full card number or
// CVV — a reveal toggle lets an uploader check/correct it without it being
// visible at a glance to anyone walking past the screen.
function SecretField({
  label, value, onChange, disabled, placeholder, maxLength, numeric, span2,
}: {
  label: string; value: string; onChange?: (v: string) => void;
  disabled?: boolean; placeholder?: string; maxLength?: number; numeric?: boolean; span2?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  return (
    <label className={`block ${span2 ? "col-span-2" : ""}`}>
      <span className="eyebrow mb-1 flex items-center gap-1.5">{label}</span>
      <div className="relative">
        <input
          type={revealed ? "text" : "password"}
          value={value}
          onChange={(e) => {
            const v = numeric ? e.target.value.replace(/\D/g, "").slice(0, maxLength) : e.target.value;
            onChange?.(v);
          }}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={maxLength}
          inputMode={numeric ? "numeric" : undefined}
          autoComplete="off"
          className="w-full rounded-md border border-line-strong bg-surface pl-2.5 pr-12 py-1.5 text-sm font-mono outline-none focus:border-teal transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        />
        <button
          type="button"
          onClick={() => setRevealed(r => !r)}
          tabIndex={-1}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink text-xs px-1"
        >
          {revealed ? "Hide" : "Show"}
        </button>
      </div>
    </label>
  );
}

// Shared fetch helper for the workflow panels below — each panel owns its
// own busy/toast/error state so submitting one never visually affects another
// (previously all four panels shared one `saving` boolean from the parent,
// so clicking any single panel's button showed "Saving…" on every panel).
async function updateOrderStatus(
  orderId: string, type: string, payload: Record<string, unknown>
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await fetch(`/api/orders/${orderId}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, payload }),
  });
  const data = await res.json();
  if (!res.ok) return { ok: false, error: data.error ?? "Update failed." };
  return { ok: true };
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-3.5">
      <div className="flex items-center justify-between mb-2.5">
        <h2 className="font-[family-name:var(--font-display)] font-semibold text-sm">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// ─── main component ─────────────────────────────────────────────────────────

export function OrderClient({
  order: initialOrder,
  orderItems: initialItems,
  paymentInstruments: initialInstruments,
  scanUrl,
  role,
  userId,
  teammates,
  progress,
}: {
  order: MailOrderRow;
  orderItems: OrderItemRow[];
  paymentInstruments: PaymentInstrumentRow[];
  scanUrl: string | null;
  role: UserRole[];
  userId: string;
  teammates: { id: string; full_name: string | null; email: string | null }[];
  progress: OrderProgress;
}) {
  const router = useRouter();
  const [order, setOrder] = useState<MailOrderRow>(initialOrder);
  const [items, setItems] = useState<OrderItemRow[]>(initialItems);
  // Which item ids actually exist as order_items rows right now — item
  // fulfillment can only act on these (it updates existing rows, never
  // inserts). Starts from what was loaded, and is refreshed to match
  // `items` every time the uploader's Save succeeds (that save does a
  // delete-and-reinsert of the whole set, so afterward every current id is
  // real). A newly-added-but-not-yet-saved item is never in this set.
  const [persistedItemIds, setPersistedItemIds] = useState<Set<string>>(() => new Set(initialItems.map(it => it.id)));
  const [instruments, setInstruments] = useState<PaymentInstrumentRow[]>(initialInstruments);
  // Raw typed text per instrument, same trailing-decimal-point problem as
  // qtyText/priceText above.
  const [instrumentAmountText, setInstrumentAmountText] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialInstruments.map(inst => [inst.id, inst.amount != null ? String(inst.amount) : ""]))
  );
  // Raw typed text for decimal fields, keyed by item id — kept separate from
  // the parsed numeric value so a trailing "." or "0" while typing (e.g.
  // "1.5") doesn't get stripped by re-rendering the rounded number on every
  // keystroke.
  const [qtyText, setQtyText] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialItems.map(it => [it.id, it.qty != null ? String(it.qty) : ""]))
  );
  const [priceText, setPriceText] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialItems.map(it => [it.id, it.unit_price != null ? String(it.unit_price) : ""]))
  );
  const [discountText, setDiscountText] = useState(
    initialOrder.discount_value != null ? String(initialOrder.discount_value) : ""
  );
  const [shippingText, setShippingText] = useState(
    initialOrder.shipping_fee != null ? String(initialOrder.shipping_fee) : ""
  );
  const [taxText, setTaxText] = useState(
    initialOrder.tax_amount != null ? String(initialOrder.tax_amount) : ""
  );
  const [mailOrderAmountText, setMailOrderAmountText] = useState(
    initialOrder.mail_order_amount != null ? String(initialOrder.mail_order_amount) : ""
  );
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [retryingExtraction, setRetryingExtraction] = useState(false);

  async function retryExtraction() {
    setRetryingExtraction(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/retry-extraction`, { method: "POST" });
      const data = await res.json();
      // Drop the freshly-extracted row straight into the form — this
      // component seeds its editable state from props only once, at mount,
      // so router.refresh() alone wouldn't reach fields already on screen.
      if (res.ok && data.order) {
        const freshItems = (data.orderItems ?? []) as OrderItemRow[];
        const freshInstruments = (data.paymentInstruments ?? []) as PaymentInstrumentRow[];
        setOrder(data.order);
        setItems(freshItems);
        setInstruments(freshInstruments);
        setQtyText(Object.fromEntries(freshItems.map(it => [it.id, it.qty != null ? String(it.qty) : ""])));
        setPriceText(Object.fromEntries(freshItems.map(it => [it.id, it.unit_price != null ? String(it.unit_price) : ""])));
        setInstrumentAmountText(Object.fromEntries(freshInstruments.map(inst => [inst.id, inst.amount != null ? String(inst.amount) : ""])));
        setMailOrderAmountText(data.order.mail_order_amount != null ? String(data.order.mail_order_amount) : "");
      }
      router.refresh();
    } finally {
      setRetryingExtraction(false);
    }
  }

  // Every order opens scrolled to the top, never mid-page (e.g. at the
  // Refund section) — the browser can otherwise restore a prior scroll
  // position when navigating in from a list. The app's scrollable region is
  // the #app-main element (not the window), since the sidebar/header sit
  // outside it and stay fixed.
  useEffect(() => {
    document.getElementById("app-main")?.scrollTo(0, 0);
  }, [initialOrder.id]);

  // Once the uploader has saved the form data at least once, opening the
  // order shows a read-only view instead of the live editable form — an
  // "Edit" button switches it back into edit mode.
  const [editing, setEditing] = useState(() => hasRole(role, "uploader") && !initialOrder.form_saved_at);

  const isUploader      = hasRole(role, "uploader");
  const isApprover      = hasRole(role, "check_encashment_approver");
  const isOrderManager  = hasRole(role, "order_manager");
  const isCx            = hasRole(role, "cx_agent");

  function setF<K extends keyof MailOrderRow>(k: K, v: MailOrderRow[K]) {
    setOrder(o => ({ ...o, [k]: v }));
  }

  // Picking a match from the Name/Phone/Email search dropdowns attaches
  // this order to that existing customer (instead of creating a duplicate)
  // and fills in what's already known about them. Editing any of the three
  // fields afterward clears the match — a changed name/phone/email no
  // longer reliably refers to the same person, so this order should go
  // back to being resolved fresh at save time rather than staying pinned
  // to a now-stale customer_id.
  const [matchedCustomer, setMatchedCustomer] = useState<CustomerMatch | null>(null);

  function onCustomerSelect(customer: CustomerMatch) {
    setOrder(o => ({
      ...o,
      customer_id: customer.id,
      customer_name: customer.customer_name,
      phone: customer.phone,
      email: customer.email,
      address: customer.address,
      city: customer.city,
      state: customer.state,
      zip: customer.zip,
    }));
    setMatchedCustomer(customer);
  }

  function setCustomerField<K extends "customer_name" | "phone" | "email">(k: K, v: string) {
    setF(k, (v || null) as MailOrderRow[K]);
    if (order.customer_id) setF("customer_id", null);
    setMatchedCustomer(null);
  }

  // ── mismatch logic ──────────────────────────────────────────────────────
  const paymentAmount =
    order.payment_method === "cheque" || order.payment_method === "money_order"
      ? sumInstrumentAmounts(instruments)
      : null;
  // What the order is actually worth once refunded items are excluded —
  // for a legacy/untouched order this is always 0 (no item ever has
  // fulfillment_status "refund"), so orderAmt is unchanged and nothing
  // about the mismatch banner changes for those orders. Must stay in sync
  // with the refund_amount formula in the item_fulfillment branch of
  // /api/orders/[id]/status — same "what they paid minus what's actually
  // being delivered" balance, computed here for display, there for saving.
  const refundedItemsValue = items
    .filter(it => it.fulfillment_status === "refund")
    .reduce((sum, it) => sum + (it.unit_price ?? 0) * (it.qty ?? 0), 0);
  const orderAmt = order.mail_order_amount != null ? order.mail_order_amount - refundedItemsValue : null;
  const mismatch =
    paymentAmount != null && orderAmt != null && Math.abs(paymentAmount - orderAmt) > 0.005
      ? paymentAmount > orderAmt ? "overpayment" : "underpayment"
      : null;
  const mismatchDiff = mismatch ? Math.abs((paymentAmount ?? 0) - (orderAmt ?? 0)) : 0;

  // ── payment summary (subtotal / discount / total) ───────────────────────
  const itemsSubtotal = items.reduce(
    (sum, it) => sum + (it.line_total ?? (it.qty ?? 0) * (it.unit_price ?? 0)), 0
  );
  const discountType = order.discount_type ?? "percentage";
  const discountAmount = discountType === "flat"
    ? (order.discount_value ?? 0)
    : itemsSubtotal * ((order.discount_value ?? 0) / 100);
  const shippingFee = order.shipping_fee ?? 0;
  const taxAmount = order.tax_amount ?? 0;
  const itemsTotal = Math.max(0, itemsSubtotal - discountAmount) + MAIL_ORDER_FEE + shippingFee + taxAmount;

  function setDiscountValue(text: string) {
    setDiscountText(text);
    setF("discount_value", parseNum(text));
  }

  function setShippingValue(text: string) {
    setShippingText(text);
    setF("shipping_fee", parseNum(text));
  }

  function setTaxValue(text: string) {
    setTaxText(text);
    setF("tax_amount", parseNum(text));
  }

  function setMailOrderAmountValue(text: string) {
    setMailOrderAmountText(text);
    setF("mail_order_amount", parseNum(text));
  }

  // ── credit-card fast path ────────────────────────────────────────────────
  // A card payment where the uploader already captured the full number and
  // CVV can be charged directly — there's no cheque/money order to deposit,
  // so it shouldn't sit waiting on the encashment approver. The uploader can
  // take it straight to "Order Placed" themselves.
  const cardPaymentReady =
    order.payment_method === "credit_card" &&
    !!order.credit_card_number &&
    !!order.credit_card_cvv;

  // ── save form data (uploader) ────────────────────────────────────────────
  async function saveFormData() {
    setSaving(true); setErr(null); setToast(null);
    const formData = {
      date_received: order.date_received,
      form_no: order.form_no,
      customer_name: order.customer_name,
      phone: order.phone,
      email: order.email,
      address: order.address,
      city: order.city,
      state: order.state,
      zip: order.zip,
      customer_id: order.customer_id,
      payment_method: order.payment_method,
      credit_card_number: order.credit_card_number,
      credit_card_expiry: order.credit_card_expiry,
      credit_card_cvv: order.credit_card_cvv,
      mail_order_amount: order.mail_order_amount,
      discount_type: order.discount_type,
      discount_value: order.discount_value,
      shipping_fee: order.shipping_fee,
      tax_amount: order.tax_amount,
      promo_code: order.promo_code,
    };
    const res = await fetch(`/api/orders/${order.id}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ formData, orderItems: items, paymentInstruments: instruments }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) { setErr(data.error); return; }
    // Exactly the ids in `items` are now real order_items rows (this save
    // does a delete-and-reinsert of the whole set) — item_fulfillment below
    // can only act on ids in this set, since it updates existing rows and
    // never inserts new ones.
    setPersistedItemIds(new Set(items.map(it => it.id)));
    setToast("Saved."); setEditing(false); router.refresh();
  }

  // ── items helpers ────────────────────────────────────────────────────────
  function addItem() {
    const id = crypto.randomUUID();
    setItems(prev => [...prev, {
      id, mail_order_id: order.id, position: prev.length,
      item_number: null, item_name: null, size: null, color: null,
      qty: null, unit_price: null, line_total: null,
      fulfillment_status: null, qty_placed: null,
    }]);
    setQtyText(prev => ({ ...prev, [id]: "" }));
    setPriceText(prev => ({ ...prev, [id]: "" }));
  }
  function removeItem(i: number) {
    setItems(prev => prev.filter((_, idx) => idx !== i));
  }
  function setItem<K extends keyof OrderItemRow>(i: number, k: K, v: OrderItemRow[K]) {
    setItems(prev => prev.map((it, idx) => idx === i ? { ...it, [k]: v } : it));
  }
  function setQty(i: number, text: string) {
    const it = items[i];
    setQtyText(prev => ({ ...prev, [it.id]: text }));
    const q = parseNum(text);
    setItems(prev => prev.map((row, idx) => idx === i
      ? { ...row, qty: q, line_total: q != null && row.unit_price != null ? q * row.unit_price : row.line_total }
      : row));
  }
  function setUnitPrice(i: number, text: string) {
    const it = items[i];
    setPriceText(prev => ({ ...prev, [it.id]: text }));
    const p = parseNum(text);
    setItems(prev => prev.map((row, idx) => idx === i
      ? { ...row, unit_price: p, line_total: p != null && row.qty != null ? p * row.qty : row.line_total }
      : row));
  }
  function onItemSelect(i: number, item: ItemRow) {
    setItems(prev => prev.map((it, idx) => idx !== i ? it : {
      ...it,
      item_number: item.item_number,
      item_name: item.item_name,
      size: item.size,
      color: item.color,
      unit_price: item.last_price,
      line_total: item.last_price != null && it.qty != null ? item.last_price * it.qty : null,
    }));
    setPriceText(prev => ({ ...prev, [items[i].id]: item.last_price != null ? String(item.last_price) : prev[items[i].id] }));
  }

  // Per-item fulfillment tracking — see hasItemLevelTracking()/
  // computeOrderStatusFromItems() in lib/format.ts. Setting "placed"
  // auto-fills qty_placed from the requested qty (editable afterward),
  // mirroring how onItemSelect above auto-fills unit_price from the item
  // master.
  function setFulfillmentStatus(i: number, status: ItemFulfillmentStatus | null) {
    setItems(prev => prev.map((row, idx) => {
      if (idx !== i) return row;
      const qty_placed = status === "placed" && row.qty_placed == null ? row.qty : row.qty_placed;
      return { ...row, fulfillment_status: status, qty_placed };
    }));
  }
  function setQtyPlaced(i: number, text: string) {
    setItems(prev => prev.map((row, idx) => idx === i ? { ...row, qty_placed: parseNum(text) } : row));
  }

  const [fulfillmentBusy, setFulfillmentBusy] = useState(false);
  const [fulfillmentToast, setFulfillmentToast] = useState<string | null>(null);
  const [fulfillmentErr, setFulfillmentErr] = useState<string | null>(null);

  async function submitItemFulfillment() {
    setFulfillmentBusy(true); setFulfillmentErr(null); setFulfillmentToast(null);
    // Items not yet saved (new, or an id the last Save didn't include) have
    // no order_items row for the server to update — sending them would
    // silently no-op, so leave them out and say so up front instead.
    const unsaved = items.filter(it => !persistedItemIds.has(it.id) && it.fulfillment_status != null);
    if (unsaved.length > 0) {
      setFulfillmentBusy(false);
      setFulfillmentErr(`Save the order first — ${unsaved.length} item(s) with a fulfillment status set haven't been saved yet.`);
      return;
    }
    const res = await fetch(`/api/orders/${order.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "item_fulfillment",
        payload: {
          items: items
            .filter(it => persistedItemIds.has(it.id))
            .map(it => ({ id: it.id, fulfillment_status: it.fulfillment_status, qty_placed: it.qty_placed })),
        },
      }),
    });
    const data = await res.json();
    setFulfillmentBusy(false);
    if (!res.ok) { setFulfillmentErr(data.error ?? "Update failed."); return; }
    // Merge in only the fields this endpoint actually writes
    // (order_status/placed_date/refund_amount; fulfillment_status/
    // qty_placed per item) rather than replacing order/items wholesale —
    // this endpoint never touches item_number/qty/unit_price/line_total and
    // never inserts new rows (those only happen via the uploader's Save),
    // so a blind overwrite here would revert any locally-edited-but-unsaved
    // item fields and drop any newly-added-but-unsaved item entirely.
    if (data.order) {
      setOrder(o => ({
        ...o,
        order_status: data.order.order_status,
        placed_date: data.order.placed_date,
        refund_amount: data.order.refund_amount,
      }));
    }
    if (data.orderItems) {
      const freshById = new Map((data.orderItems as OrderItemRow[]).map(it => [it.id, it]));
      setItems(prev => prev.map(it => {
        const fresh = freshById.get(it.id);
        return fresh ? { ...it, fulfillment_status: fresh.fulfillment_status, qty_placed: fresh.qty_placed } : it;
      }));
    }
    setFulfillmentToast("Updated."); router.refresh();
  }

  // ── payment instrument helpers (cheque/money order — an order can have
  // more than one, e.g. two money orders covering one order) ─────────────
  function addInstrument(type: InstrumentType) {
    const id = crypto.randomUUID();
    setInstruments(prev => [...prev, {
      id, mail_order_id: order.id, position: prev.length,
      instrument_type: type, instrument_number: null, amount: null,
      encashment_status: "pending", date_deposited: null, date_encashed: null,
      created_at: new Date().toISOString(),
    }]);
    setInstrumentAmountText(prev => ({ ...prev, [id]: "" }));
  }
  function removeInstrument(i: number) {
    setInstruments(prev => prev.filter((_, idx) => idx !== i));
  }
  function setInstrumentNumber(i: number, v: string) {
    setInstruments(prev => prev.map((inst, idx) => idx === i ? { ...inst, instrument_number: v || null } : inst));
  }
  function setInstrumentAmount(i: number, text: string) {
    const inst = instruments[i];
    setInstrumentAmountText(prev => ({ ...prev, [inst.id]: text }));
    setInstruments(prev => prev.map((row, idx) => idx === i ? { ...row, amount: parseNum(text) } : row));
  }

  const encClear = cardPaymentReady || isFullyCleared(instruments);
  // Who can advance the order status / place the order — order_manager
  // normally, or the uploader themselves for a card-ready order (no
  // approver hand-off needed since there's no cheque/money order to deposit).
  const canPlaceOrder = isOrderManager || (cardPaymentReady && isUploader);
  const refundExpiry = daysUntil(order.refund_reaching_on);
  // Has this order ever used the item-level fulfillment flow — see
  // hasItemLevelTracking()'s doc comment in lib/format.ts. Drives whether
  // Order Status/Order Placement show the old manual dropdown/free-text
  // flow (legacy orders, untouched) or the new computed one.
  const optedIn = hasItemLevelTracking(items);

  return (
    <div className="grid lg:grid-cols-2 gap-5 items-start">

      {/* LEFT — scan */}
      <div className="lg:sticky lg:top-12 rounded-xl border border-line overflow-hidden h-[55vh] lg:h-[calc(100vh-124px)] shadow-card bg-surface">
        {scanUrl ? (
          <ScanViewer url={scanUrl} mimeType={order.mime_type ?? "application/pdf"} />
        ) : (
          <div className="h-full grid place-items-center text-ink-faint text-sm">
            <div className="text-center">
              <div className="text-4xl mb-3">📄</div>
              <p>No scan attached</p>
              <p className="text-xs mt-1">(Imported from Excel)</p>
            </div>
          </div>
        )}
      </div>

      {/* RIGHT — form */}
      <div className="space-y-3">

        {/* Status — visible to every role; only editable via the gated panels below */}
        <Section title="Status">
          <div className="mb-2.5 pb-2.5 border-b border-line">
            <span className="eyebrow block mb-1.5">Review Progress</span>
            <OrderProgressBadge progress={progress} />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {order.extraction_status !== "done" && (
              <div className="col-span-2">
                <span className="eyebrow block mb-1.5">AI Reading</span>
                <div className="flex items-center gap-2">
                  <ExtractionBadge status={order.extraction_status as ExtractionStatus} />
                  {order.extraction_status === "failed" && isUploader && (
                    <button
                      type="button"
                      onClick={retryExtraction}
                      disabled={retryingExtraction}
                      className="text-xs text-teal hover:underline disabled:opacity-60 disabled:no-underline"
                    >
                      {retryingExtraction ? "Retrying…" : "Retry"}
                    </button>
                  )}
                </div>
              </div>
            )}
            <div>
              <span className="eyebrow block mb-1.5">Cheque Deposit Status</span>
              <EncashmentBadge status={order.encashment_status as EncashmentStatus} />
            </div>
            <div>
              <span className="eyebrow block mb-1.5">Order Status</span>
              <OrderBadge status={order.order_status as OrderStatus} />
            </div>
            {order.refund_status && (
              <div className="col-span-2">
                <span className="eyebrow block mb-1.5">Refund Status</span>
                <RefundBadge status={order.refund_status as RefundStatus} />
              </div>
            )}
          </div>
          {nextStepLabel(order) && (
            <p className="text-xs text-ink-soft mt-2.5 pt-2.5 border-t border-line">
              <span className="font-medium">Next:</span> {nextStepLabel(order)}
            </p>
          )}
        </Section>

        {/* Assignee — whose desk this order is on; any signed-in teammate
            may assign/reassign, independent of role-based editing rights */}
        <AssigneePanel order={order} userId={userId} teammates={teammates} />

        {/* Refund expiry warning */}
        {refundExpiry !== null && refundExpiry <= 30 && refundExpiry >= 0 && (
          <div className="rounded-lg border border-postal/40 bg-postal-tint px-4 py-3">
            <p className="text-sm font-medium text-postal">
              Refund cheque expires in {refundExpiry} day{refundExpiry !== 1 ? "s" : ""}
            </p>
          </div>
        )}

        {/* ── SECTION A: Form Data (Uploader) ─────────────────────────── */}
        <Section
          title="Order Details"
          action={isUploader && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-xs font-medium text-teal hover:underline"
            >
              Edit
            </button>
          )}
        >
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Date Received" type="date" value={order.date_received ?? ""} onChange={v => setF("date_received", v || null)} disabled={!isUploader || !editing} />
            <Field label="Form No" value={order.form_no ?? ""} onChange={v => setF("form_no", v || null)} mono disabled={!isUploader || !editing} />
          </div>
        </Section>

        <Section
          title="Customer"
          action={order.customer_id && (
            <Link href={`/customers/${order.customer_id}`} className="text-xs text-teal hover:underline">
              View full history →
            </Link>
          )}
        >
          {matchedCustomer && (
            <div className="mb-2.5 flex items-center justify-between gap-3 rounded-md border border-teal/30 bg-teal-tint px-3 py-2">
              <p className="text-xs text-ink">
                Matched existing customer — {matchedCustomer.order_count} previous order{matchedCustomer.order_count === 1 ? "" : "s"}.
                This order will be added to their profile.
              </p>
              <button
                type="button"
                onClick={() => { setF("customer_id", null); setMatchedCustomer(null); }}
                className="shrink-0 text-xs font-medium text-ink-soft hover:text-ink transition-colors"
              >
                Not the same person?
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block col-span-2">
              <span className="eyebrow mb-1 flex items-center gap-1.5">Name</span>
              <CustomerSearchInput
                value={order.customer_name ?? ""}
                onChange={v => setCustomerField("customer_name", v)}
                onSelect={onCustomerSelect}
                placeholder="Search or type a name…"
                disabled={!isUploader || !editing}
              />
            </label>
            <label className="block">
              <span className="eyebrow mb-1 flex items-center gap-1.5">Phone</span>
              <CustomerSearchInput
                value={order.phone ?? ""}
                onChange={v => setCustomerField("phone", v)}
                onSelect={onCustomerSelect}
                placeholder="Search or type a phone…"
                disabled={!isUploader || !editing}
                mono
              />
            </label>
            <label className="block col-span-2">
              <span className="eyebrow mb-1 flex items-center gap-1.5">Email</span>
              <CustomerSearchInput
                value={order.email ?? ""}
                onChange={v => setCustomerField("email", v)}
                onSelect={onCustomerSelect}
                placeholder="Search or type an email…"
                disabled={!isUploader || !editing}
              />
            </label>
            <Field label="Address" value={order.address ?? ""} onChange={v => setF("address", v || null)} span2 disabled={!isUploader || !editing} />
            <Field label="City" value={order.city ?? ""} onChange={v => setF("city", v || null)} disabled={!isUploader || !editing} />
            <Field label="State" value={order.state ?? ""} onChange={v => setF("state", v || null)} disabled={!isUploader || !editing} />
            <Field label="Zip" value={order.zip ?? ""} onChange={v => setF("zip", v || null)} mono disabled={!isUploader || !editing} />
          </div>
        </Section>

        <Section title="Payment">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="col-span-2">
              <span className="eyebrow block mb-1">Payment Method</span>
              <div className="flex gap-2">
                {(["credit_card", "money_order", "cheque"] as PaymentMethod[]).map(pm => (
                  <button
                    key={pm}
                    type="button"
                    disabled={!isUploader || !editing}
                    onClick={() => setF("payment_method", pm)}
                    className={`px-3 py-1.5 text-sm rounded-md border transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                      order.payment_method === pm
                        ? "bg-teal text-white border-teal"
                        : "border-line-strong hover:bg-paper"
                    }`}
                  >
                    {pm === "credit_card" ? "Credit Card" : pm === "money_order" ? "Money Order" : "Cheque"}
                  </button>
                ))}
              </div>
            </div>

            {order.payment_method === "credit_card" && (
              <>
                <SecretField
                  label="Credit Card Number"
                  value={order.credit_card_number ?? ""}
                  onChange={v => setF("credit_card_number", v || null)}
                  disabled={!isUploader || !editing}
                  span2
                />
                <Field label="Expiry" value={order.credit_card_expiry ?? ""} onChange={v => setF("credit_card_expiry", v || null)} mono disabled={!isUploader || !editing} placeholder="MM/YY" />
                <SecretField
                  label="CVV"
                  value={order.credit_card_cvv ?? ""}
                  onChange={v => setF("credit_card_cvv", v || null)}
                  disabled={!isUploader || !editing}
                  placeholder="123"
                  maxLength={4}
                  numeric
                />
              </>
            )}
            {(order.payment_method === "money_order" || order.payment_method === "cheque") && (
              <div className="col-span-2 space-y-2">
                {instruments
                  .map((inst, i) => ({ inst, i }))
                  .filter(({ inst }) => inst.instrument_type === order.payment_method)
                  .map(({ inst, i }) => {
                    const locked = inst.encashment_status !== "pending";
                    const label = inst.instrument_type === "cheque" ? "Cheque" : "Money Order";
                    return (
                      <div key={inst.id} className="rounded-lg border border-line p-2.5 bg-paper/60">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="eyebrow">{label} {i + 1}</span>
                          {isUploader && editing && !locked && (
                            <button onClick={() => removeInstrument(i)} className="text-xs text-postal hover:underline">Remove</button>
                          )}
                          {locked && <span className="text-xs text-ink-faint">Locked — already {inst.encashment_status === "rejected" ? "bounced" : "deposited"}</span>}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Field
                            label={`${label} #`}
                            value={inst.instrument_number ?? ""}
                            onChange={v => setInstrumentNumber(i, v)}
                            mono
                            disabled={!isUploader || !editing || locked}
                          />
                          <Field
                            label="Amount"
                            value={instrumentAmountText[inst.id] ?? ""}
                            onChange={v => setInstrumentAmount(i, v)}
                            mono
                            disabled={!isUploader || !editing || locked}
                          />
                        </div>
                      </div>
                    );
                  })}
                {isUploader && editing && (
                  <button
                    onClick={() => addInstrument(order.payment_method as InstrumentType)}
                    className="text-sm text-teal hover:underline"
                  >
                    + Add {order.payment_method === "cheque" ? "Cheque" : "Money Order"}
                  </button>
                )}
              </div>
            )}

            <Field
              label="Mail Order Amount"
              labelExtra={<HelpTip text="The total value of this order. We compare it against the combined amount of all cheques/money orders to flag overpayment or underpayment." />}
              value={mailOrderAmountText}
              onChange={setMailOrderAmountValue}
              mono
              disabled={!isUploader || !editing}
            />
            <Field label="Promo Code" value={order.promo_code ?? ""} onChange={v => setF("promo_code", v || null)} mono disabled={!isUploader || !editing} />
          </div>
        </Section>

        {/* Mismatch banner — sits right under Payment since it's about the two amounts there */}
        {mismatch === "overpayment" && (
          <div className="rounded-lg border border-marigold/40 bg-marigold-tint px-4 py-3">
            <p className="text-sm font-medium text-marigold">Overpayment — Refund Due</p>
            <p className="text-sm text-[#7a4a08] mt-0.5">
              Payment received ({money(paymentAmount)}) exceeds order total ({money(orderAmt)}
              {refundedItemsValue > 0 && <>, after {money(refundedItemsValue)} in refunded items</>}).
              Refund of <strong>{money(mismatchDiff)}</strong> to be issued to customer.
            </p>
          </div>
        )}
        {mismatch === "underpayment" && (
          <div className="rounded-lg border border-postal/40 bg-postal-tint px-4 py-3">
            <p className="text-sm font-medium text-postal">Underpayment — Action Required</p>
            <p className="text-sm text-[#7a1c0c] mt-0.5">
              Payment received ({money(paymentAmount)}) is less than order total ({money(orderAmt)}
              {refundedItemsValue > 0 && <>, after {money(refundedItemsValue)} in refunded items</>}).
              Customer owes <strong>{money(mismatchDiff)}</strong> before order can proceed.
            </p>
          </div>
        )}

        {/* Items */}
        <Section title="Items Requested">
          <div className="space-y-2">
            {items.map((it, i) => (
              <div key={it.id} className="rounded-lg border border-line p-2.5 bg-paper/60">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="eyebrow">Item {i + 1}</span>
                  {isUploader && editing && (
                    <button onClick={() => removeItem(i)} className="text-xs text-postal hover:underline">Remove</button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <span className="eyebrow">Item Number / Name</span>
                      {it.item_number && (
                        <Link href={`/items/${encodeURIComponent(it.item_number)}`} className="text-xs text-teal hover:underline">
                          View item →
                        </Link>
                      )}
                    </div>
                    <ItemSearchInput
                      value={it.item_number ?? ""}
                      onChange={v => setItem(i, "item_number", v || null)}
                      onSelect={item => onItemSelect(i, item)}
                      disabled={!isUploader || !editing}
                    />
                  </div>
                  <Field label="Qty" value={qtyText[it.id] ?? ""} onChange={v => setQty(i, v)} mono disabled={!isUploader || !editing} placeholder="0" />
                  <Field label="Unit Price" value={priceText[it.id] ?? ""} onChange={v => setUnitPrice(i, v)} mono disabled={!isUploader || !editing} placeholder="0.00" />
                  <Field label="Line Total" value={it.line_total != null ? String(it.line_total) : ""} onChange={v => setItem(i, "line_total", parseNum(v))} mono disabled={!isUploader || !editing} />
                  {canPlaceOrder && encClear && (
                    <>
                      <label className="block">
                        <span className="eyebrow mb-1 block">Fulfillment</span>
                        <select
                          value={it.fulfillment_status ?? ""}
                          onChange={e => setFulfillmentStatus(i, (e.target.value || null) as ItemFulfillmentStatus | null)}
                          className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal"
                        >
                          <option value="">— Not Tracked —</option>
                          {(Object.keys(ITEM_FULFILLMENT_META) as ItemFulfillmentStatus[]).map(s => (
                            <option key={s} value={s}>{ITEM_FULFILLMENT_META[s].label}</option>
                          ))}
                        </select>
                      </label>
                      <Field
                        label="Qty Placed"
                        value={it.qty_placed != null ? String(it.qty_placed) : ""}
                        onChange={v => setQtyPlaced(i, v)}
                        mono
                        disabled={it.fulfillment_status !== "placed"}
                        placeholder="0"
                      />
                    </>
                  )}
                </div>
              </div>
            ))}
            {isUploader && editing && (
              <button onClick={addItem} className="text-sm text-teal hover:underline">+ Add item</button>
            )}
            {canPlaceOrder && encClear && items.length > 0 && (
              <div className="flex items-center gap-3 pt-1">
                <button
                  onClick={submitItemFulfillment}
                  disabled={fulfillmentBusy}
                  className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
                >
                  {fulfillmentBusy && <Spinner />}
                  {fulfillmentBusy ? "Saving…" : "Save Item Fulfillment"}
                </button>
                {fulfillmentToast && <span className="text-sm text-verified">{fulfillmentToast}</span>}
                {fulfillmentErr && <span className="text-sm text-postal">{fulfillmentErr}</span>}
              </div>
            )}
          </div>
        </Section>

        {/* Payment Summary — subtotal from the items above, a flat mail
            order fee applied to every order, an optional discount
            (percentage or flat), manually entered shipping/tax, and the
            resulting total. Purely a calculator; "Mail Order Amount" above
            stays the field of record since imported orders often have no
            priced line items to sum. */}
        <Section title="Payment Summary">
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-ink-soft">Subtotal · {items.length} item{items.length === 1 ? "" : "s"}</span>
              <span className="font-mono">{money(itemsSubtotal)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-ink-soft">Mail Order Fee</span>
              <span className="font-mono">{money(MAIL_ORDER_FEE)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-ink-soft">Discount</span>
                <div className="flex rounded-md border border-line-strong overflow-hidden text-xs">
                  <button
                    type="button"
                    disabled={!isUploader || !editing}
                    onClick={() => setF("discount_type", "percentage")}
                    className={`px-2 py-1 transition-colors disabled:cursor-not-allowed ${
                      discountType === "percentage" ? "bg-teal text-white" : "hover:bg-paper"
                    }`}
                  >
                    %
                  </button>
                  <button
                    type="button"
                    disabled={!isUploader || !editing}
                    onClick={() => setF("discount_type", "flat")}
                    className={`px-2 py-1 border-l border-line-strong transition-colors disabled:cursor-not-allowed ${
                      discountType === "flat" ? "bg-teal text-white" : "hover:bg-paper"
                    }`}
                  >
                    $
                  </button>
                </div>
              </div>
              <input
                value={discountText}
                onChange={e => setDiscountValue(e.target.value)}
                disabled={!isUploader || !editing}
                placeholder="0"
                inputMode="decimal"
                className="w-24 rounded-md border border-line-strong bg-surface px-2 py-1 text-right font-mono text-sm outline-none focus:border-teal disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-soft">Shipping</span>
              <input
                value={shippingText}
                onChange={e => setShippingValue(e.target.value)}
                disabled={!isUploader || !editing}
                placeholder="0"
                inputMode="decimal"
                className="w-24 rounded-md border border-line-strong bg-surface px-2 py-1 text-right font-mono text-sm outline-none focus:border-teal disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-soft">Tax</span>
              <input
                value={taxText}
                onChange={e => setTaxValue(e.target.value)}
                disabled={!isUploader || !editing}
                placeholder="0"
                inputMode="decimal"
                className="w-24 rounded-md border border-line-strong bg-surface px-2 py-1 text-right font-mono text-sm outline-none focus:border-teal disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-line font-medium">
              <span>Total</span>
              <span className="font-mono">{money(itemsTotal)}</span>
            </div>
            {isUploader && editing && (
              <button
                type="button"
                onClick={() => setMailOrderAmountValue(String(itemsTotal))}
                className="text-xs text-teal hover:underline"
              >
                Use as Mail Order Amount →
              </button>
            )}
          </div>
        </Section>

        {/* Save button — uploader only, only while editing. Toast/error stay
            visible even after a successful save flips the form back to the
            read-only view. */}
        {isUploader && (editing || toast || err) && (
          <div className="flex items-center gap-3">
            {editing && (
              <button
                onClick={saveFormData}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-5 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
              >
                {saving && <Spinner />}
                {saving ? "Saving…" : "Save"}
              </button>
            )}
            {toast && <span className="text-sm text-verified">{toast}</span>}
            {err && <span className="text-sm text-postal">{err}</span>}
          </div>
        )}

        {/* ── SECTION B: Workflow (role-gated) ─────────────────────────── */}

        {/* Check/Encashment Approver panel — not needed for a credit card
            order where the full number + CVV are already on file, since
            there's no cheque/money order to deposit */}
        {isApprover && !cardPaymentReady && <InstrumentStatusPanel orderId={order.id} instruments={instruments} />}

        {/* Order Status — visible to every role; only order_manager/admin can
            edit it, and only once Cheque Deposit Status is cleared. A
            card-ready order skips that wait and lets the uploader place it
            themselves. Reaching "Order Placed" itself only happens through
            the Order Placement panel below (see canPlaceOrder), so Items
            Ordered/Remarks are always captured — this dropdown can move a
            pending order to Completed only once it's already Placed. */}
        <OrderStatusPanel order={order} items={items} optedIn={optedIn} canEdit={canPlaceOrder} encClear={encClear} />

        {/* Refund panel — approver owns the full lifecycle; uploader can
            see it and request/adjust the amount, but only the approver can
            actually issue it (see canIssue below and the server-side gate
            in the "refund" branch of /api/orders/[id]/status). */}
        {(isApprover || isUploader) && (
          <RefundPanel order={order} mismatch={mismatch} mismatchDiff={mismatchDiff} canIssue={isApprover} />
        )}

        {/* Order Placement panel — same "who can act" rule as Order Status:
            order_manager, or the uploader themselves for a card-ready order */}
        {canPlaceOrder && encClear && <ShopifyPanel order={order} optedIn={optedIn} />}
        {canPlaceOrder && !encClear && (
          <div className="rounded-xl border border-line bg-surface p-4">
            <h2 className="font-[family-name:var(--font-display)] font-semibold mb-2">Order Placement</h2>
            <p className="text-sm text-ink-soft">
              Awaiting payment confirmation. Once Cheque Deposit Status is set to Deposited, you can place the order and record the Order ID here.
            </p>
          </div>
        )}

        {/* CX panel */}
        {isCx && <CxPanel orderId={order.id} />}

        {/* Remarks — visible to all */}
        <Section title="Remarks">
          <RemarksThread orderId={order.id} />
        </Section>

      </div>
    </div>
  );
}

// ─── sub-panels ─────────────────────────────────────────────────────────────

function AssigneePanel({
  order, userId, teammates,
}: {
  order: MailOrderRow;
  userId: string;
  teammates: { id: string; full_name: string | null; email: string | null }[];
}) {
  const router = useRouter();
  const [assigneeId, setAssigneeId] = useState(order.assignee_id ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function assign(next: string) {
    const prev = assigneeId;
    setAssigneeId(next);
    setBusy(true); setErr(null);
    const result = await updateOrderStatus(order.id, "assignee", { assignee_id: next || null });
    setBusy(false);
    if (!result.ok) { setErr(result.error); setAssigneeId(prev); return; }
    router.refresh();
  }

  return (
    <Section
      title="Assigned To"
      action={assigneeId !== userId && (
        <button
          onClick={() => assign(userId)}
          disabled={busy}
          className="text-xs font-medium text-teal hover:underline disabled:opacity-60"
        >
          Assign to me
        </button>
      )}
    >
      <select
        value={assigneeId}
        onChange={e => assign(e.target.value)}
        disabled={busy}
        className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <option value="">Unassigned</option>
        {teammates.map(t => (
          <option key={t.id} value={t.id}>{t.full_name || t.email || "Someone"}</option>
        ))}
      </select>
      {err && <p className="text-sm text-postal mt-1.5">{err}</p>}
    </Section>
  );
}

// Approver panel — one row per cheque/money order, each with its own
// status/date, since they can clear on different days. Submits all rows in
// one call to keep the "one action, one toast" feel of the other panels.
function InstrumentStatusPanel({
  orderId, instruments,
}: {
  orderId: string;
  instruments: PaymentInstrumentRow[];
}) {
  const router = useRouter();
  const [statusMap, setStatusMap] = useState<Record<string, EncashmentStatus>>(() =>
    Object.fromEntries(instruments.map(i => [i.id, i.encashment_status]))
  );
  const [dateMap, setDateMap] = useState<Record<string, string>>(() =>
    Object.fromEntries(instruments.map(i => [i.id, i.date_deposited ?? ""]))
  );
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const opts: { value: EncashmentStatus; label: string }[] = [
    { value: "pending",   label: "Pending" },
    { value: "deposited", label: "Deposited" },
    { value: "rejected",  label: "Bounced" },
  ];

  async function submit() {
    setBusy(true); setErr(null); setToast(null);
    const result = await updateOrderStatus(orderId, "encashment", {
      instruments: instruments.map(inst => ({
        id: inst.id,
        encashment_status: statusMap[inst.id],
        date_deposited: dateMap[inst.id] || null,
      })),
    });
    setBusy(false);
    if (!result.ok) { setErr(result.error); return; }
    setToast("Updated."); router.refresh();
  }

  if (instruments.length === 0) return null;

  return (
    <Section title="Cheque / Money Order Deposit Status">
      <div className="space-y-2.5">
        {instruments.map(inst => (
          <div key={inst.id} className="rounded-lg border border-line p-2.5">
            <div className="flex items-center justify-between text-xs text-ink-soft mb-1.5">
              <span>{inst.instrument_type === "cheque" ? "Cheque" : "Money Order"} #{inst.instrument_number ?? "—"}</span>
              <span className="font-mono">{money(inst.amount)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={statusMap[inst.id]}
                onChange={e => setStatusMap(prev => ({ ...prev, [inst.id]: e.target.value as EncashmentStatus }))}
                className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal"
              >
                {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <input
                type="date"
                value={dateMap[inst.id] ?? ""}
                onChange={e => setDateMap(prev => ({ ...prev, [inst.id]: e.target.value }))}
                className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-mono outline-none focus:border-teal"
              />
            </div>
          </div>
        ))}
        <div className="flex items-center gap-3">
          <button
            onClick={submit}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
          >
            {busy && <Spinner />}
            {busy ? "Saving…" : "Update Cheque Deposit Status"}
          </button>
          {toast && <span className="text-sm text-verified">{toast}</span>}
          {err && <span className="text-sm text-postal">{err}</span>}
        </div>
      </div>
    </Section>
  );
}

function OrderStatusPanel({
  order, items, optedIn, canEdit, encClear,
}: {
  order: MailOrderRow;
  items: OrderItemRow[];
  optedIn: boolean;
  canEdit: boolean;
  encClear: boolean;
}) {
  if (optedIn) return <ComputedOrderStatusPanel items={items} />;

  return <LegacyOrderStatusPanel order={order} canEdit={canEdit} encClear={encClear} />;
}

// Opted-in orders (at least one item using the new fulfillment flow) never
// get a manual status choice — order_status is a pure rollup of item
// statuses (see computeOrderStatusFromItems), written server-side by the
// item_fulfillment endpoint. This is read-only by design.
function ComputedOrderStatusPanel({ items }: { items: OrderItemRow[] }) {
  return (
    <Section title="Order Status">
      <OrderBadge status={computeOrderStatusFromItems(items)} />
    </Section>
  );
}

function LegacyOrderStatusPanel({
  order, canEdit, encClear,
}: {
  order: MailOrderRow;
  canEdit: boolean;
  encClear: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<OrderStatus>(order.order_status);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // "Order Placed" can only be reached through the Order Placement panel
  // (captures Items Ordered/Remarks along with it) — it only appears here as
  // a selectable option once the order is already there, so this dropdown
  // can still show/keep that state and move it on to Completed.
  const opts: { value: OrderStatus; label: string }[] = [
    { value: "pending", label: "Pending" },
    ...(order.order_status === "ordered" ? [{ value: "ordered" as const, label: "Order Placed" }] : []),
    { value: "completed", label: "Completed" },
  ];

  const editable = canEdit && encClear;

  async function submit() {
    setBusy(true); setErr(null); setToast(null);
    const result = await updateOrderStatus(order.id, "order", { order_status: status });
    setBusy(false);
    if (!result.ok) { setErr(result.error); return; }
    setToast("Updated."); router.refresh();
  }

  return (
    <Section title="Order Status">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="col-span-2">
          <span className="eyebrow block mb-1">Status</span>
          <select
            value={status}
            onChange={e => setStatus(e.target.value as OrderStatus)}
            disabled={!editable}
            className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        {!editable && (
          <p className="col-span-2 text-xs text-ink-faint">
            {!encClear
              ? "Locked until Cheque Deposit Status is Deposited."
              : "Only the Order Manager can update this."}
          </p>
        )}
        {editable && order.order_status === "pending" && (
          <p className="col-span-2 text-xs text-ink-faint">
            To mark this order placed, use the Order Placement panel below.
          </p>
        )}
        <div className="col-span-2 flex items-center gap-3">
          <button
            onClick={submit}
            disabled={!editable || busy}
            className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
          >
            {busy && <Spinner />}
            {busy ? "Saving…" : "Update Order Status"}
          </button>
          {toast && <span className="text-sm text-verified">{toast}</span>}
          {err && <span className="text-sm text-postal">{err}</span>}
        </div>
      </div>
    </Section>
  );
}

function RefundPanel({
  order, mismatch, mismatchDiff, canIssue,
}: {
  order: MailOrderRow;
  mismatch: "overpayment" | "underpayment" | null;
  mismatchDiff: number;
  // Approver-only: everyone allowed to see this panel can request/adjust
  // the amount, but only the approver can move it past "pending" (issuing)
  // or touch the confirmation #/date-issued that go with an actual issue.
  canIssue: boolean;
}) {
  const router = useRouter();
  const [amount, setAmount]         = useState(order.refund_amount != null ? String(order.refund_amount) : mismatch === "overpayment" ? String(mismatchDiff) : "");
  // Item-fulfillment flagging can recompute order.refund_amount server-side
  // while this panel is open (see the item_fulfillment branch in
  // /api/orders/[id]/status) — resync the pre-filled amount when that
  // happens, but only until the user actually edits the field themselves.
  // Scoped to just this one field (not a remount) so it never discards
  // confirmation/status/issued/reaching if those are already filled in.
  const amountEditedRef = useRef(false);
  useEffect(() => {
    if (amountEditedRef.current) return;
    setAmount(order.refund_amount != null ? String(order.refund_amount) : mismatch === "overpayment" ? String(mismatchDiff) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.refund_amount]);
  const [confirmation, setConf]     = useState(order.refund_confirmation ?? "");
  const [status, setStatus]         = useState<RefundStatus>(order.refund_status ?? "pending");
  const [issued, setIssued]         = useState(order.date_refund_issued ?? "");
  const [reaching, setReaching]     = useState(order.refund_reaching_on ?? "");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Once the approver has moved this past "pending", it's their record —
  // an uploader shouldn't be able to submit over it (the server enforces
  // this too; this just keeps the button from surfacing a false success).
  const lockedForUploader = !canIssue && !!order.refund_status && order.refund_status !== "pending";

  async function submit() {
    setBusy(true); setErr(null); setToast(null);
    const result = canIssue
      ? await updateOrderStatus(order.id, "refund", {
          refund_amount: parseNum(amount), refund_confirmation: confirmation || null,
          refund_status: status, date_refund_issued: issued || null, refund_reaching_on: reaching || null,
        })
      : await updateOrderStatus(order.id, "refund", { refund_amount: parseNum(amount) });
    setBusy(false);
    if (!result.ok) { setErr(result.error); return; }
    setToast("Updated."); router.refresh();
  }

  const refundOpts: { value: RefundStatus; label: string }[] = [
    { value: "pending",             label: "Pending" },
    { value: "issued",              label: "Issued" },
    { value: "claimed",             label: "Claimed" },
    { value: "expired",             label: "Expired" },
    { value: "returned_to_company", label: "Returned to Company" },
  ];

  return (
    <Section title="Refund">
      <div className="grid grid-cols-2 gap-2.5">
        <label className="block">
          <span className="eyebrow block mb-1">Refund Amount</span>
          <input type="text" value={amount} onChange={e => { amountEditedRef.current = true; setAmount(e.target.value); }} disabled={lockedForUploader}
            className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-mono outline-none focus:border-teal disabled:opacity-60" />
        </label>
        {canIssue ? (
          <label className="block">
            <span className="eyebrow block mb-1">Confirmation #</span>
            <input type="text" value={confirmation} onChange={e => setConf(e.target.value)}
              className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-mono outline-none focus:border-teal" />
          </label>
        ) : (
          <div className="block">
            <span className="eyebrow block mb-1">Refund Status</span>
            <RefundBadge status={status} />
          </div>
        )}
        {canIssue && (
          <div className="col-span-2">
            <span className="eyebrow block mb-1">Refund Status</span>
            <select value={status} onChange={e => setStatus(e.target.value as RefundStatus)}
              className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal">
              {refundOpts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        )}
        {canIssue && (
          <label className="block">
            <span className="eyebrow block mb-1">Date Issued</span>
            <input type="date" value={issued} onChange={e => setIssued(e.target.value)}
              className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-mono outline-none focus:border-teal" />
          </label>
        )}
        {canIssue && (
          <label className="block">
            <span className="eyebrow block mb-1">Reaching On (3-month expiry)</span>
            <input type="date" value={reaching} onChange={e => setReaching(e.target.value)}
              className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-mono outline-none focus:border-teal" />
          </label>
        )}
        <div className="col-span-2 flex items-center gap-3">
          <button
            onClick={submit}
            disabled={busy || lockedForUploader}
            className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
          >
            {busy && <Spinner />}
            {busy ? "Saving…" : canIssue ? "Update Refund" : "Request Refund"}
          </button>
          {lockedForUploader && !busy && (
            <span className="text-sm text-ink-faint">Being handled by the approver — amount is locked.</span>
          )}
          {toast && <span className="text-sm text-verified">{toast}</span>}
          {err && <span className="text-sm text-postal">{err}</span>}
        </div>
      </div>
    </Section>
  );
}

function ShopifyPanel({ order, optedIn }: { order: MailOrderRow; optedIn: boolean }) {
  const router = useRouter();
  const [orderId, setOrderId] = useState(order.shopify_order_number ?? "");
  const [itemsOrdered, setItemsOrdered] = useState(order.items_ordered ?? "");
  const [remarks, setRemarks] = useState(order.order_placement_remarks ?? "");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setBusy(true); setErr(null); setToast(null);
    const result = await updateOrderStatus(order.id, "shopify", {
      shopify_order_number: orderId || null,
      // Opted-in orders no longer use these free-text fields — superseded
      // by the structured per-item fulfillment data.
      items_ordered: optedIn ? null : (itemsOrdered || null),
      order_placement_remarks: optedIn ? null : (remarks || null),
    });
    setBusy(false);
    if (!result.ok) { setErr(result.error); return; }
    setToast("Updated."); router.refresh();
  }

  return (
    <Section title="Order Placement">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="col-span-2">
          <Field label="Shopify Order #" value={orderId} onChange={setOrderId} mono placeholder="Paste the Shopify order ID" />
        </div>
        {!optedIn && (
          <>
            <div className="col-span-2">
              <span className="eyebrow block mb-1">Items Ordered</span>
              <textarea
                value={itemsOrdered}
                onChange={e => setItemsOrdered(e.target.value)}
                rows={2}
                placeholder="Item numbers actually placed on Shopify — compare against Items Requested above"
                className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-mono outline-none focus:border-teal resize-none"
              />
            </div>
            <div className="col-span-2">
              <span className="eyebrow block mb-1">Remarks</span>
              <textarea
                value={remarks}
                onChange={e => setRemarks(e.target.value)}
                rows={2}
                placeholder="If any requested item wasn't ordered, note why (e.g. out of stock)"
                className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal resize-none"
              />
            </div>
          </>
        )}
        {optedIn && (
          <p className="col-span-2 text-xs text-ink-faint">
            Fulfillment is tracked per item in Items Requested above — this field is just the reference order number.
          </p>
        )}
        <div className="col-span-2 flex items-center gap-3">
          <button
            onClick={submit}
            disabled={busy || (!optedIn && !orderId.trim())}
            className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
          >
            {busy && <Spinner />}
            {busy ? "Saving…" : optedIn ? "Save Shopify Order #" : "Mark Order Placed"}
          </button>
          {toast && <span className="text-sm text-verified">{toast}</span>}
          {err && <span className="text-sm text-postal">{err}</span>}
        </div>
      </div>
    </Section>
  );
}

function CxPanel({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<CxStatus>("contacted_awaiting_response");
  const [notes, setNotes]   = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const opts: { value: CxStatus; label: string }[] = [
    { value: "contacted_awaiting_response", label: "Contacted — Awaiting Response" },
    { value: "customer_confirmed_sending",  label: "Customer Confirmed Sending" },
    { value: "resolved",                    label: "Resolved" },
    { value: "cannot_reach",                label: "Cannot Reach" },
    { value: "escalated",                   label: "Escalated" },
  ];

  async function submit() {
    setBusy(true); setErr(null); setToast(null);
    const res = await fetch(`/api/orders/${orderId}/cx`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, notes }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) { setErr(data.error); return; }
    setToast("Communication logged."); setNotes(""); router.refresh();
  }

  return (
    <Section title="Customer Communication">
      <div className="space-y-3">
        <div>
          <span className="eyebrow block mb-1">Status</span>
          <select value={status} onChange={e => setStatus(e.target.value as CxStatus)}
            className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal">
            {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <span className="eyebrow block mb-1">Notes</span>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={2}
            placeholder="Details about the communication…"
            className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal resize-none"
          />
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={submit}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
          >
            {busy && <Spinner />}
            {busy ? "Logging…" : "Log Communication"}
          </button>
          {toast && <span className="text-sm text-verified">{toast}</span>}
          {err && <span className="text-sm text-postal">{err}</span>}
        </div>
      </div>
    </Section>
  );
}
