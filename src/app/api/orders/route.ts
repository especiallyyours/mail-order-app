import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import { deleteOrderRow, syncOrderRow } from "@/lib/googleSheets";
import { saveScanAsOrder, finalizeOrderExtraction, OrderIngestError } from "@/lib/orderIngest";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "uploader")) {
    return NextResponse.json({ error: "Only uploaders can create orders." }, { status: 403 });
  }

  const form = await request.formData();
  const file = form.get("file");
  const customerId = form.get("customerId");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }

  const mimeType = file.type;
  const originalFilename = file.name;
  const bytes = Buffer.from(await file.arrayBuffer());

  try {
    const { orderId } = await saveScanAsOrder({
      bytes, mimeType, originalFilename, uploaderId: user.id,
      customerId: typeof customerId === "string" && customerId ? customerId : undefined,
    });

    // AI reading, the Sheets mirror, and the Drive backup all happen after
    // the response goes out — the uploader shouldn't wait on any of them.
    after(() => finalizeOrderExtraction({ orderId, bytes, mimeType, originalFilename }));

    return NextResponse.json({ orderId });
  } catch (err) {
    if (err instanceof OrderIngestError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "uploader")) {
    return NextResponse.json({ error: "Only uploaders can delete orders." }, { status: 403 });
  }

  const body = await request.json() as { ids?: string[] };
  const ids = (body.ids ?? []).filter(Boolean);
  if (ids.length === 0) {
    return NextResponse.json({ error: "No orders selected." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from("mail_orders").delete().in("id", ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await Promise.all(ids.map(id => deleteOrderRow(id).catch(err => console.error("Sheets delete failed:", err))));

  return NextResponse.json({ deleted: ids.length });
}

// Bulk assign — same "whose desk it's on" rule as the single-order assignee
// update in [id]/status/route.ts: not role-gated, any signed-in teammate can
// reassign. Kept as a separate bulk endpoint (rather than looping the client
// over the single-order route) so it's one round trip and one toast either way.
export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const body = await request.json() as { ids?: string[]; assignee_id?: string | null };
  const ids = (body.ids ?? []).filter(Boolean);
  if (ids.length === 0) {
    return NextResponse.json({ error: "No orders selected." }, { status: 400 });
  }
  const newAssignee = body.assignee_id ?? null;

  const admin = createAdminClient();
  const { data: orders } = await admin.from("mail_orders").select("id, assignee_id").in("id", ids);
  const { error } = await admin.from("mail_orders").update({ assignee_id: newAssignee }).in("id", ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const auditAction = newAssignee ? "assigned" : "unassigned";
  await admin.from("audit_log").insert(
    (orders ?? []).map(o => ({
      mail_order_id: o.id,
      user_id: user.id,
      action: auditAction,
      old_value: JSON.stringify({ assignee_id: o.assignee_id }),
      new_value: JSON.stringify({ assignee_id: newAssignee }),
    }))
  );

  // Sheets sync happens after the response goes out — same as the upload
  // handler above — so a bulk assign doesn't make the UI wait on N Sheets
  // API calls.
  after(() => Promise.all(ids.map(id => syncOrderRow(id).catch(err => console.error("Sheets sync failed:", err)))));

  return NextResponse.json({ updated: ids.length });
}
