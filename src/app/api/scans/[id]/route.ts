import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// Streams a scan through our own domain instead of handing the browser a
// direct supabase.co signed URL. Some teammates' networks/security software
// block the Supabase storage domain outright (connection reset, not an auth
// or expiry issue) — routing the bytes through this app's own domain sidesteps
// that entirely, since the browser never talks to supabase.co itself.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: orderId } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("mail_orders")
    .select("file_path, mime_type, original_filename")
    .eq("id", orderId)
    .single();
  if (!order || !order.file_path) {
    return NextResponse.json({ error: "No scan attached to this order." }, { status: 404 });
  }

  const { data: file, error } = await admin.storage.from("scans").download(order.file_path);
  if (error || !file) {
    return NextResponse.json({ error: "Could not load the scan file." }, { status: 500 });
  }

  return new NextResponse(await file.arrayBuffer(), {
    headers: {
      "Content-Type": order.mime_type ?? "application/pdf",
      "Content-Disposition": `inline; filename="${order.original_filename ?? "scan"}"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
