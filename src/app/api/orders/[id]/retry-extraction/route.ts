import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import { finalizeOrderExtraction } from "@/lib/orderIngest";

export const runtime = "nodejs";
export const maxDuration = 60;

// Re-runs AI extraction for an order whose scan is already stored (typically
// after extraction_status went to "failed" — most often a transient rate
// limit from a big batch upload, not a bad scan). Re-downloads the scan from
// Storage since we don't keep the original bytes around after the upload
// request. Awaited synchronously (unlike the original upload's after()) —
// this is a single manual retry, not a batch, so there's no reason to make
// the uploader wait on a page refresh to see it land.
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
    return NextResponse.json({ error: "Only uploaders can retry extraction." }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("mail_orders")
    .select("file_path, mime_type, original_filename")
    .eq("id", orderId)
    .single();
  if (!order || !order.file_path) {
    return NextResponse.json({ error: "No scan attached to this order." }, { status: 400 });
  }

  const { data: file, error: downloadErr } = await admin.storage.from("scans").download(order.file_path);
  if (downloadErr || !file) {
    return NextResponse.json({ error: "Could not load the scan file." }, { status: 500 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());

  await admin.from("mail_orders").update({ extraction_status: "pending" }).eq("id", orderId);

  await finalizeOrderExtraction({
    orderId,
    bytes,
    mimeType: order.mime_type ?? "application/pdf",
    originalFilename: order.original_filename ?? "scan",
    force: true,
  });

  // Return the now-current row so the client can drop it straight into the
  // form instead of relying on router.refresh() — OrderClient seeds its
  // editable state from props only once, at mount, so a refresh alone
  // doesn't reach fields the uploader is actively looking at.
  const [{ data: updatedOrder }, { data: updatedItems }, { data: updatedInstruments }] = await Promise.all([
    admin.from("mail_orders_view").select("*").eq("id", orderId).single(),
    admin.from("order_items").select("*").eq("mail_order_id", orderId).order("position"),
    admin.from("payment_instruments").select("*").eq("mail_order_id", orderId).order("position"),
  ]);

  return NextResponse.json({
    ok: true, order: updatedOrder, orderItems: updatedItems ?? [], paymentInstruments: updatedInstruments ?? [],
  });
}
