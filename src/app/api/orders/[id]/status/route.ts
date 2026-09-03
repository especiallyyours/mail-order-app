import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole, hasItemLevelTracking, computeOrderStatusFromItems } from "@/lib/format";
import { syncOrderRow } from "@/lib/googleSheets";
import { isFullyCleared, sumInstrumentAmounts } from "@/lib/paymentInstruments";
import type { EncashmentStatus, OrderStatus, ItemFulfillmentStatus } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: orderId } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  const roles = profile?.role ?? ["uploader"];

  const body = await request.json() as {
    type: "encashment" | "order" | "shopify" | "refund" | "assignee" | "item_fulfillment";
    payload: Record<string, unknown>;
  };

  const admin = createAdminClient();
  const [{ data: order }, { data: instruments }, { data: orderItems }] = await Promise.all([
    admin.from("mail_orders").select("*").eq("id", orderId).single(),
    admin.from("payment_instruments").select("*").eq("mail_order_id", orderId),
    admin.from("order_items").select("*").eq("mail_order_id", orderId),
  ]);
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  // Whether this order has ever used the item-level fulfillment flow — see
  // hasItemLevelTracking()'s doc comment. Everything below that touches
  // order_status/refund_amount branches on this so a legacy order (no items
  // flagged) is structurally guaranteed to be left exactly as-is.
  const optedIn = hasItemLevelTracking(orderItems ?? []);

  let updateData: Record<string, unknown> = {};
  let auditAction = "";

  // A credit card order where the full number + CVV are already captured
  // can be charged directly — there's no cheque/money order to deposit, so
  // it doesn't need to wait on the encashment approver the way a
  // cheque/money-order payment does.
  const cardPaymentReady =
    order.payment_method === "credit_card" &&
    !!order.credit_card_number &&
    !!order.credit_card_cvv;

  // Cleared for the order-placement gate: a card-ready order counts as
  // cleared automatically; otherwise EVERY cheque/money order on this order
  // must be deposited/encashed. Computed once and reused by both the "order"
  // and "shopify" branches below, so it's structurally impossible for one to
  // enforce the gate while the other skips it (that was a real historical bug).
  const cleared = cardPaymentReady || isFullyCleared(instruments ?? []);

  // --- Encashment status update (check_encashment_approver + admin) — one
  // or more instruments at once, each with its own status/date, since
  // cheques/money orders on the same order can clear on different days ---
  if (body.type === "encashment") {
    if (!hasRole(roles, "check_encashment_approver")) {
      return NextResponse.json({ error: "Not authorised to update encashment status." }, { status: 403 });
    }
    const updates = (body.payload.instruments ?? []) as Array<{
      id: string; encashment_status: EncashmentStatus; date_deposited?: string | null;
    }>;
    for (const u of updates) {
      const existing = (instruments ?? []).find(i => i.id === u.id);
      if (!existing) continue;
      await admin.from("payment_instruments").update({
        encashment_status: u.encashment_status,
        date_deposited: u.date_deposited ?? existing.date_deposited,
      }).eq("id", u.id);
      await admin.from("audit_log").insert({
        mail_order_id: orderId,
        user_id: user.id,
        action: `encashment_${u.encashment_status}`,
        field_changed: existing.instrument_type === "cheque" ? "cheque" : "money_order",
        old_value: existing.encashment_status,
        new_value: u.encashment_status,
      });
    }
    await syncOrderRow(orderId).catch(err => console.error("Sheets sync failed:", err));
    return NextResponse.json({ ok: true });
  }

  // --- Order status update (order_manager + admin; also the uploader
  // themselves for a card-ready order, since there's no approver hand-off
  // needed) ---
  if (body.type === "order") {
    if (!hasRole(roles, "order_manager") && !(cardPaymentReady && hasRole(roles, "uploader"))) {
      return NextResponse.json({ error: "Not authorised to update order status." }, { status: 403 });
    }
    // Opted-in orders compute their own status from item fulfillment — see
    // the "item_fulfillment" branch below. Reject any attempt to set it
    // manually here, even though the UI won't offer this path for an
    // opted-in order.
    if (optedIn) {
      return NextResponse.json(
        { error: "Order status is computed automatically for orders using item-level tracking." },
        { status: 422 }
      );
    }
    const newOrderStatus = body.payload.order_status as OrderStatus;
    // Gate: cannot move to 'ordered' or 'completed' unless every instrument
    // is deposited/encashed — unless the card is already payable, which
    // counts as cleared.
    if (
      (newOrderStatus === "ordered" || newOrderStatus === "completed") &&
      !cleared
    ) {
      return NextResponse.json(
        { error: "Cannot advance order status until payment is deposited or encashed." },
        { status: 422 }
      );
    }
    // Reaching 'ordered' must go through the "shopify" type instead, so
    // Items Ordered / Shopify Order # / Remarks are always captured at the
    // moment an order is placed rather than possibly skipped via this
    // simpler status-only path.
    if (newOrderStatus === "ordered" && order.order_status !== "ordered") {
      return NextResponse.json(
        { error: "Use the Order Placement panel to mark an order as placed." },
        { status: 422 }
      );
    }
    updateData = { order_status: newOrderStatus };
    auditAction = `order_${newOrderStatus}`;
  }

  // --- Shopify fields update (order_manager + admin; also the uploader
  // themselves for a card-ready order, same exception as the "order" type) ---
  if (body.type === "shopify") {
    if (!hasRole(roles, "order_manager") && !(cardPaymentReady && hasRole(roles, "uploader"))) {
      return NextResponse.json({ error: "Not authorised to update Shopify fields." }, { status: 403 });
    }
    // Same gate as the 'order' type: cannot mark ordered until every
    // instrument is deposited/encashed.
    if (!cleared) {
      return NextResponse.json(
        { error: "Cannot record a Shopify order until payment is deposited or encashed." },
        { status: 422 }
      );
    }
    updateData = {
      shopify_order_number: body.payload.shopify_order_number ?? null,
      items_ordered: body.payload.items_ordered ?? null,
      shopify_order_value: body.payload.shopify_order_value ?? null,
      order_placement_remarks: body.payload.order_placement_remarks ?? null,
      // Opted-in orders' status comes from item fulfillment, not this
      // panel — leave order_status alone here once opted in.
      ...(optedIn ? {} : { order_status: "ordered" as const }),
    };
    auditAction = "shopify_updated";
  }

  // --- Item-level fulfillment update (order_manager + admin; also the
  // uploader themselves for a card-ready order, same exception as
  // "order"/"shopify") — sets fulfillment_status/qty_placed per line item,
  // then recomputes order_status and (conditionally) refund_amount as pure
  // side effects. Gated by the same encashment-clearance check as
  // order/shopify: items can only start moving once payment is cleared.
  // Returns early (like "encashment" above) since it writes per-row
  // order_items updates the generic single mail_orders update at the
  // bottom of this handler can't express. ---
  if (body.type === "item_fulfillment") {
    if (!hasRole(roles, "order_manager") && !(cardPaymentReady && hasRole(roles, "uploader"))) {
      return NextResponse.json({ error: "Not authorised to update item fulfillment." }, { status: 403 });
    }
    if (!cleared) {
      return NextResponse.json(
        { error: "Cannot update item fulfillment until payment is deposited or encashed." },
        { status: 422 }
      );
    }

    const updates = (body.payload.items ?? []) as Array<{
      id: string;
      fulfillment_status: ItemFulfillmentStatus | null;
      qty_placed?: number | null;
    }>;

    const existingById = new Map((orderItems ?? []).map((it) => [it.id, it]));
    let refundFlagChanged = false;
    const patched = [...(orderItems ?? [])];

    for (const u of updates) {
      const existing = existingById.get(u.id);
      if (!existing) continue; // ignore ids that don't belong to this order
      const wasRefund = existing.fulfillment_status === "refund";
      const willBeRefund = u.fulfillment_status === "refund";
      if (wasRefund !== willBeRefund) refundFlagChanged = true;

      const nextQtyPlaced = u.qty_placed ?? existing.qty_placed;
      await admin.from("order_items").update({
        fulfillment_status: u.fulfillment_status,
        qty_placed: nextQtyPlaced,
      }).eq("id", u.id).eq("mail_order_id", orderId);

      const idx = patched.findIndex((it) => it.id === u.id);
      if (idx !== -1) patched[idx] = { ...patched[idx], fulfillment_status: u.fulfillment_status, qty_placed: nextQtyPlaced };
    }

    const mailOrderUpdate: Record<string, unknown> = {};

    // order_status — only ever computed here, only once this request
    // itself pushed the order into opted-in territory. Never runs for an
    // order nobody has touched.
    if (hasItemLevelTracking(patched)) {
      mailOrderUpdate.order_status = computeOrderStatusFromItems(patched);
    }

    // placed_date — set once, the first time ANY item moves out of
    // untouched/pending into wro_created/placed/refund. Never overwritten
    // after that (guarded by order.placed_date already being set).
    if (!order.placed_date) {
      const anyActioned = updates.some(
        (u) => u.fulfillment_status === "wro_created" || u.fulfillment_status === "placed" || u.fulfillment_status === "refund"
      );
      if (anyActioned) mailOrderUpdate.placed_date = new Date().toISOString().slice(0, 10);
    }

    // refund_amount — CRITICAL SAFEGUARD: only recomputed when THIS request
    // actually flipped some item's fulfillment_status to/from 'refund'.
    // Never a blanket recalculation, so refund_amount values entered
    // manually before this feature existed (on orders with no flagged
    // items) are structurally untouched by this code path.
    //
    // The amount is the full balance owed back to the customer, not just
    // the flagged items' value: what they paid minus what the order is
    // actually worth once refunded items are excluded. This folds any
    // payment overpayment in automatically instead of it being a second,
    // disconnected number — mirrors the client-side mismatch calculation in
    // OrderClient.tsx (see its "mismatch logic" comment), which must stay
    // in sync with this formula.
    if (refundFlagChanged) {
      const refundedItemsValue = patched
        .filter((it) => it.fulfillment_status === "refund")
        .reduce((sum, it) => sum + (it.unit_price ?? 0) * (it.qty ?? 0), 0);
      // Only cheque/money-order payments are tracked against a total this
      // way (a credit card is charged the order amount directly, no
      // separate mismatch concept) — for those, this is just the refunded
      // items' value.
      const paymentAmount =
        order.payment_method === "cheque" || order.payment_method === "money_order"
          ? sumInstrumentAmounts(instruments ?? [])
          : null;
      const overpaymentComponent = paymentAmount != null ? paymentAmount - (order.mail_order_amount ?? 0) : 0;
      // Floored at 0 — a negative result means the customer still owes
      // money even after the refunded items are credited back, which is
      // what the underpayment banner communicates, not this field.
      mailOrderUpdate.refund_amount = Math.max(0, overpaymentComponent + refundedItemsValue);
    }

    if (Object.keys(mailOrderUpdate).length > 0) {
      const { error } = await admin.from("mail_orders").update(mailOrderUpdate).eq("id", orderId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await admin.from("audit_log").insert({
      mail_order_id: orderId,
      user_id: user.id,
      action: "item_fulfillment_updated",
      new_value: JSON.stringify(updates),
    });

    await syncOrderRow(orderId).catch((err) => console.error("Sheets sync failed:", err));

    // Client state (OrderClient's `order`/`items`) is seeded once from
    // server props at mount and never resynced by router.refresh() alone
    // (same reason retry-extraction returns fresh rows directly) — send
    // back the updated order + items so the UI (Refund panel's pre-filled
    // amount, the computed status badge) reflects this write immediately.
    const [{ data: freshOrder }, { data: freshItems }] = await Promise.all([
      admin.from("mail_orders").select("*").eq("id", orderId).single(),
      admin.from("order_items").select("*").eq("mail_order_id", orderId).order("position"),
    ]);
    return NextResponse.json({ ok: true, order: freshOrder, orderItems: freshItems ?? [] });
  }

  // --- Assignee update (any signed-in teammate — not role-gated; this is
  // "whose desk it's on", not an editing permission) ---
  if (body.type === "assignee") {
    const newAssignee = (body.payload.assignee_id as string | null) ?? null;
    updateData = { assignee_id: newAssignee };
    auditAction = newAssignee ? "assigned" : "unassigned";
  }

  // --- Refund update (check_encashment_approver + admin own it end-to-end;
  // uploader may request/adjust just the amount while it's still "pending" —
  // the actual issuing, i.e. any status past "pending" plus the
  // confirmation #/date-issued that go with it, stays approver-only) ---
  if (body.type === "refund") {
    const isApprover = hasRole(roles, "check_encashment_approver");
    if (!isApprover && !hasRole(roles, "uploader")) {
      return NextResponse.json({ error: "Not authorised to update refund details." }, { status: 403 });
    }
    if (isApprover) {
      updateData = {
        refund_amount: body.payload.refund_amount ?? null,
        refund_confirmation: body.payload.refund_confirmation ?? null,
        refund_status: body.payload.refund_status ?? null,
        date_refund_issued: body.payload.date_refund_issued ?? null,
        refund_reaching_on: body.payload.refund_reaching_on ?? null,
      };
    } else {
      // Uploader lane. Once the approver has moved this past "pending"
      // (issued/claimed/expired/returned), it's their record to keep — an
      // uploader edit past that point could clobber real issuing details.
      if (order.refund_status && order.refund_status !== "pending") {
        return NextResponse.json(
          { error: "This refund is already being handled by the approver." },
          { status: 403 }
        );
      }
      updateData = {
        refund_amount: body.payload.refund_amount ?? null,
        refund_status: "pending",
      };
    }
    auditAction = "refund_updated";
  }

  const { error } = await admin.from("mail_orders").update(updateData).eq("id", orderId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await admin.from("audit_log").insert({
    mail_order_id: orderId,
    user_id: user.id,
    action: auditAction,
    old_value: JSON.stringify({
      encashment_status: order.encashment_status,
      order_status: order.order_status,
    }),
    new_value: JSON.stringify(updateData),
  });

  await syncOrderRow(orderId).catch(err => console.error("Sheets sync failed:", err));

  return NextResponse.json({ ok: true });
}
