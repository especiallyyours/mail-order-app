import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import { syncOrderRow } from "@/lib/googleSheets";
import { isFullyCleared } from "@/lib/paymentInstruments";
import type { EncashmentStatus, OrderStatus } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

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
    type: "encashment" | "order" | "shopify" | "refund" | "assignee";
    payload: Record<string, unknown>;
  };

  const admin = createAdminClient();
  const [{ data: order }, { data: instruments }] = await Promise.all([
    admin.from("mail_orders").select("*").eq("id", orderId).single(),
    admin.from("payment_instruments").select("*").eq("mail_order_id", orderId),
  ]);
  if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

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
    after(() => syncOrderRow(orderId).catch(err => console.error("Sheets sync failed:", err)));
    return NextResponse.json({ ok: true });
  }

  // --- Order status update (order_manager + admin; also the uploader
  // themselves for a card-ready order, since there's no approver hand-off
  // needed) ---
  if (body.type === "order") {
    if (!hasRole(roles, "order_manager") && !(cardPaymentReady && hasRole(roles, "uploader"))) {
      return NextResponse.json({ error: "Not authorised to update order status." }, { status: 403 });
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
      order_status: "ordered",
    };
    auditAction = "shopify_updated";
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

  after(() => syncOrderRow(orderId).catch(err => console.error("Sheets sync failed:", err)));

  return NextResponse.json({ ok: true });
}
