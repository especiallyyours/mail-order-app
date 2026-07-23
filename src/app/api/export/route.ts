import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function esc(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const HEADERS = [
  "Form No", "Date Received", "Customer Name", "Phone", "Email",
  "Address", "City", "State", "Zip",
  "Payment Method", "Credit Card Number", "Credit Card CVV", "Money Order #", "Cheque #", "Amount Received",
  "Mail Order Amount", "Promo Code",
  "Encashment Status", "Date Deposited", "Date Encashed",
  "Order Status", "Shopify Order #", "Items Ordered", "Shopify Order Value",
  "Refund Amount", "Refund Status", "Date Refund Issued", "Refund Reaching On",
  "Entry Mode", "Created At",
  "Items Requested", "Placement Remarks",
];

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data, error } = await supabase
    .from("mail_orders_view")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const orderIds = (data ?? []).map(r => r.id);
  const { data: items } = await supabase
    .from("order_items")
    .select("mail_order_id, item_number")
    .in("mail_order_id", orderIds.length > 0 ? orderIds : [""]);

  const itemsRequestedByOrder = new Map<string, string>();
  for (const it of items ?? []) {
    if (!it.item_number) continue;
    const prev = itemsRequestedByOrder.get(it.mail_order_id);
    itemsRequestedByOrder.set(it.mail_order_id, prev ? `${prev}, ${it.item_number}` : it.item_number);
  }

  const rows = (data ?? []).map(r => [
    r.form_no, r.date_received, r.customer_name, r.phone, r.email,
    r.address, r.city, r.state, r.zip,
    r.payment_method, r.credit_card_number, r.credit_card_cvv, r.money_order_number, r.cheque_number, r.amount_received,
    r.mail_order_amount, r.promo_code,
    r.encashment_status, r.date_deposited, r.date_encashed,
    r.order_status, r.shopify_order_number, r.items_ordered, r.shopify_order_value,
    r.refund_amount, r.refund_status, r.date_refund_issued, r.refund_reaching_on,
    r.entry_mode, r.created_at,
    itemsRequestedByOrder.get(r.id) ?? "", r.order_placement_remarks,
  ].map(esc).join(","));

  const csv = [HEADERS.join(","), ...rows].join("\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="mail-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
