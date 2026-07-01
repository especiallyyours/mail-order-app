import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";

export const runtime = "nodejs";

// "Customers" aren't a real table — each one is mail_orders rows grouped by
// lower(email || customer_name). Deleting a customer deletes every one of
// their orders (cascades to order_items/remarks/cx_log; audit_log rows are
// kept with mail_order_id set null).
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
  const keys = new Set((body.keys ?? []).filter(Boolean).map((k) => k.toLowerCase()));
  if (keys.size === 0) {
    return NextResponse.json({ error: "No customers selected." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: rows, error: fetchErr } = await admin
    .from("mail_orders").select("id, email, customer_name");
  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });

  const idsToDelete = (rows ?? [])
    .filter((r) => keys.has((r.email || r.customer_name || r.id).toLowerCase()))
    .map((r) => r.id);

  if (idsToDelete.length === 0) return NextResponse.json({ deleted: 0 });

  const { error } = await admin.from("mail_orders").delete().in("id", idsToDelete);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ deleted: idsToDelete.length });
}
