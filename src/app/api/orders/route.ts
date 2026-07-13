import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import { deleteOrderRow } from "@/lib/googleSheets";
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

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }

  const mimeType = file.type;
  const originalFilename = file.name;
  const bytes = Buffer.from(await file.arrayBuffer());

  try {
    const { orderId } = await saveScanAsOrder({
      bytes, mimeType, originalFilename, uploaderId: user.id,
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

  // Capture file_path before the row is gone — it's the only place the
  // storage path is recorded, and deleting the row without also removing
  // the scan leaves the file orphaned in the bucket forever.
  const { data: toDelete } = await admin.from("mail_orders").select("file_path").in("id", ids);
  const filePaths = (toDelete ?? []).map(o => o.file_path).filter((p): p is string => !!p);

  const { error } = await admin.from("mail_orders").delete().in("id", ids);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (filePaths.length > 0) {
    const { error: storageErr } = await admin.storage.from("scans").remove(filePaths);
    if (storageErr) console.error("Failed to delete scan files from storage:", storageErr.message);
  }

  await Promise.all(ids.map(id => deleteOrderRow(id).catch(err => console.error("Sheets delete failed:", err))));

  return NextResponse.json({ deleted: ids.length });
}
