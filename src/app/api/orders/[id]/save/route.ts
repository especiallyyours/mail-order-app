import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import { syncOrderRow } from "@/lib/googleSheets";
import { normalizeEmail, normalizePhone } from "@/lib/customerMatch";

export const runtime = "nodejs";
export const maxDuration = 60;

const TRACKED_FIELDS = [
  "date_received", "form_no", "customer_name", "phone", "email",
  "address", "city", "state", "zip", "payment_method",
  "credit_card_number", "credit_card_expiry", "credit_card_cvv",
  "mail_order_amount", "discount_type", "discount_value",
  "shipping_fee", "tax_amount", "promo_code",
] as const;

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

  if (!hasRole(profile?.role, "uploader")) {
    return NextResponse.json({ error: "Only uploaders can edit form data." }, { status: 403 });
  }

  const body = await request.json() as {
    formData: Record<string, unknown>;
    orderItems: Array<Record<string, unknown>>;
    paymentInstruments: Array<Record<string, unknown>>;
  };

  const admin = createAdminClient();

  // Fetch existing to diff for audit log
  const { data: existing } = await admin
    .from("mail_orders").select("*").eq("id", orderId).single();

  const updatePayload: Record<string, unknown> = { ...body.formData, form_saved_at: existing?.form_saved_at ?? new Date().toISOString() };

  // Resolve which customer this order belongs to, so the same real person
  // never ends up split across multiple customer records. Three paths, in
  // order: (1) the uploader explicitly picked a match from the Name/Phone/
  // Email search dropdown (formData.customer_id) — honor it and refresh
  // that customer's stored fields with what was just submitted; (2) no
  // explicit pick, but the submitted email/phone exactly matches an
  // existing customer — link it anyway as a safety net, so a duplicate
  // can't be created just because the alert was missed; (3) no match at
  // all — create a new customer record. Mirrors the item-master upsert
  // below (same file, same request), one section down.
  const customerFields = {
    customer_name: (updatePayload.customer_name as string | null) ?? null,
    phone: (updatePayload.phone as string | null) ?? null,
    email: (updatePayload.email as string | null) ?? null,
    address: (updatePayload.address as string | null) ?? null,
    city: (updatePayload.city as string | null) ?? null,
    state: (updatePayload.state as string | null) ?? null,
    zip: (updatePayload.zip as string | null) ?? null,
  };
  const hasCustomerInfo = !!(customerFields.customer_name || customerFields.email || customerFields.phone);
  const submittedEmail = normalizeEmail(customerFields.email);
  const submittedPhone = normalizePhone(customerFields.phone);

  let resolvedCustomerId = (updatePayload.customer_id as string | null | undefined) ?? null;

  if (resolvedCustomerId) {
    const { data: picked } = await admin
      .from("customers").select("id").eq("id", resolvedCustomerId).maybeSingle();
    if (picked) {
      await admin.from("customers").update(customerFields).eq("id", resolvedCustomerId);
    } else {
      resolvedCustomerId = null; // stale id (e.g. the customer was deleted) — resolve fresh below
    }
  }

  if (!resolvedCustomerId && hasCustomerInfo && (submittedEmail || submittedPhone)) {
    // Small dataset (internal tool) — fetching every customer and comparing
    // normalized values in JS is simpler and more reliable than an indexed
    // DB-side match, since stored phone numbers aren't normalized to digits.
    const { data: allCustomers } = await admin.from("customers").select("id, email, phone");
    const matches = (allCustomers ?? []).filter((c) =>
      (submittedEmail && normalizeEmail(c.email) === submittedEmail) ||
      (submittedPhone && normalizePhone(c.phone) === submittedPhone)
    );
    if (matches.length === 1) {
      resolvedCustomerId = matches[0].id;
      await admin.from("customers").update(customerFields).eq("id", resolvedCustomerId);
    }
  }

  if (!resolvedCustomerId && hasCustomerInfo) {
    const { data: created } = await admin.from("customers").insert(customerFields).select("id").single();
    resolvedCustomerId = created?.id ?? null;
  }

  updatePayload.customer_id = resolvedCustomerId;

  // A credit card order with the full number + CVV on file has no
  // cheque/money order to deposit, so treat it as settled automatically
  // instead of leaving it in the approver's Pending queue. Switching back
  // to Cheque/Money Order un-does that — there's now a real deposit for the
  // approver to confirm.
  const wasCreditCard = existing?.payment_method === "credit_card";
  const isCreditCard = updatePayload.payment_method === "credit_card";
  if (isCreditCard && updatePayload.credit_card_number && updatePayload.credit_card_cvv) {
    updatePayload.encashment_status = "deposited";
    updatePayload.date_deposited = existing?.date_deposited ?? new Date().toISOString().slice(0, 10);
  } else if (wasCreditCard && !isCreditCard && existing?.encashment_status === "deposited") {
    updatePayload.encashment_status = "pending";
    updatePayload.date_deposited = null;
  }

  const { error: updateErr } = await admin
    .from("mail_orders")
    .update(updatePayload)
    .eq("id", orderId);

  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 500 });

  // Rebuild order items
  await admin.from("order_items").delete().eq("mail_order_id", orderId);
  if (body.orderItems.length > 0) {
    const rows = body.orderItems.map((it, i) => ({
      ...it,
      mail_order_id: orderId,
      position: i,
      // A newly added row (from "+ Add item") never had a created_at set on
      // the client — falling back here instead of relying on a DB default
      // avoids a null-constraint violation regardless of whether the column
      // actually has one in the live database.
      created_at: (it.created_at as string | null | undefined) ?? new Date().toISOString(),
    }));
    const { error: itemsErr } = await admin.from("order_items").insert(rows);
    if (itemsErr) return NextResponse.json({ error: itemsErr.message }, { status: 500 });

    // Upsert every item into the item master in one round-trip so it's
    // searchable in future orders, instead of one request per item. Deduped
    // by item_number first (last occurrence wins, same as the old
    // sequential-upsert loop) — a single upsert() call with two rows sharing
    // the same onConflict key makes Postgres error the whole statement out
    // ("ON CONFLICT DO UPDATE command cannot affect row a second time"), and
    // nothing in the order form stops a user from adding the same item
    // number twice.
    const itemMasterRows = new Map(
      body.orderItems
        .filter((it) => it.item_number)
        .map((it) => [it.item_number, {
          item_number: it.item_number,
          item_name: it.item_name ?? null,
          size: it.size ?? null,
          color: it.color ?? null,
          last_price: it.unit_price ?? null,
        }])
    );
    if (itemMasterRows.size > 0) {
      await admin.from("items").upsert([...itemMasterRows.values()], { onConflict: "item_number" });
    }
  }

  // Rebuild payment instruments (cheques/money orders) — same whole-array
  // replace pattern as order_items above. Only the uploader-editable fields
  // (instrument_type, instrument_number, amount) ever change here; a
  // instrument's encashment_status/dates are seeded from whatever the client
  // already had (set only by the approver via the "encashment" status-route
  // path, never by this save route) and round-trip unchanged.
  await admin.from("payment_instruments").delete().eq("mail_order_id", orderId);
  if (body.paymentInstruments.length > 0) {
    // Whitelist fields explicitly rather than spreading the raw client
    // object — a batch insert requires every row to share the same column
    // set, and a stray extra key on some rows but not others (e.g.
    // `updated_at`, present on an instrument fetched from the DB but absent
    // on a brand-new one added client-side) makes PostgREST fill it with
    // NULL instead of its column default for the rows missing it, which
    // violates payment_instruments.updated_at's not-null constraint.
    const rows = body.paymentInstruments.map((inst, i) => ({
      id: inst.id,
      mail_order_id: orderId,
      position: i,
      instrument_type: inst.instrument_type,
      instrument_number: inst.instrument_number ?? null,
      amount: inst.amount ?? null,
      encashment_status: inst.encashment_status,
      date_deposited: inst.date_deposited ?? null,
      date_encashed: inst.date_encashed ?? null,
      created_at: (inst.created_at as string | null | undefined) ?? new Date().toISOString(),
    }));
    const { error: instrumentsErr } = await admin.from("payment_instruments").insert(rows);
    if (instrumentsErr) return NextResponse.json({ error: instrumentsErr.message }, { status: 500 });
  }

  // Audit log — record changed fields
  if (existing) {
    const auditRows = TRACKED_FIELDS
      .filter(f => {
        const oldV = String(existing[f] ?? "");
        const newV = String((updatePayload as Record<string, unknown>)[f] ?? "");
        return oldV !== newV;
      })
      .map(f => ({
        mail_order_id: orderId,
        user_id: user.id,
        action: "field_edited",
        field_changed: f,
        old_value: String(existing[f] ?? ""),
        new_value: String((updatePayload as Record<string, unknown>)[f] ?? ""),
      }));

    if (auditRows.length > 0) await admin.from("audit_log").insert(auditRows);
  }

  await admin.from("audit_log").insert({
    mail_order_id: orderId,
    user_id: user.id,
    action: "saved",
  });

  // Sheets sync happens after the response goes out — same pattern as the
  // upload handler in src/app/api/orders/route.ts — so saving a form doesn't
  // make the uploader wait on 10+ sequential Google Sheets API round-trips.
  after(() => syncOrderRow(orderId).catch(err => console.error("Sheets sync failed:", err)));

  return NextResponse.json({ ok: true });
}
