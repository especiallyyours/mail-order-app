import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";

export const runtime = "nodejs";

// Search-as-you-type for the Name/Phone/Email fields on the order form —
// same shape as GET /api/items. No role gate: any signed-in user may look
// up existing customers (read-only). order_count rides along via the
// customer_id FK so the order form can show "N previous orders" in its
// match alert without a second round trip.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  if (!q.trim()) return NextResponse.json({ customers: [] });

  const { data, error } = await supabase
    .from("customers")
    .select("*, orders:mail_orders(count)")
    .or(`customer_name.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%`)
    .order("customer_name")
    .limit(10);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const customers = (data ?? []).map((c) => ({
    id: c.id,
    customer_name: c.customer_name,
    phone: c.phone,
    email: c.email,
    address: c.address,
    city: c.city,
    state: c.state,
    zip: c.zip,
    order_count: (c.orders as { count: number }[] | null)?.[0]?.count ?? 0,
  }));

  return NextResponse.json({ customers });
}

// Deletes a customer and every order that belongs to them (cascades to
// order_items/remarks/cx_log/payment_instruments via mail_orders.customer_id
// on delete cascade; audit_log rows are kept with mail_order_id set null).
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "uploader")) {
    return NextResponse.json({ error: "Only uploaders can delete customers." }, { status: 403 });
  }

  const body = await request.json() as { keys?: string[] };
  const ids = (body.keys ?? []).filter(Boolean);
  if (ids.length === 0) {
    return NextResponse.json({ error: "No customers selected." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error, count } = await admin
    .from("customers")
    .delete({ count: "exact" })
    .in("id", ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ deleted: count ?? ids.length });
}
