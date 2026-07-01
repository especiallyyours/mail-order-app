import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

function ext(name: string, mime: string) {
  if (name.includes(".")) return name.split(".").pop()!.toLowerCase();
  if (mime === "application/pdf") return "pdf";
  return mime.split("/")[1] ?? "bin";
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "uploader" && profile?.role !== "admin") {
    return NextResponse.json({ error: "Only uploaders can create orders." }, { status: 403 });
  }

  const form = await request.formData();
  const file = form.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return NextResponse.json({ error: "Upload a PDF or image (PNG/JPG/WebP)." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File must be under 25 MB." }, { status: 400 });
  }

  const admin = createAdminClient();
  const orderId = crypto.randomUUID();
  const filePath = `${orderId}/scan.${ext(file.name, file.type)}`;
  const bytes = Buffer.from(await file.arrayBuffer());

  const { error: uploadErr } = await admin.storage
    .from("scans")
    .upload(filePath, bytes, { contentType: file.type, upsert: false });

  if (uploadErr) {
    return NextResponse.json({ error: `Upload failed: ${uploadErr.message}` }, { status: 500 });
  }

  const { error: insertErr } = await admin.from("mail_orders").insert({
    id: orderId,
    uploader_id: user.id,
    file_path: filePath,
    original_filename: file.name,
    mime_type: file.type,
    entry_mode: "manual",
    encashment_status: "pending",
    order_status: "pending",
  });

  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  await admin.from("audit_log").insert({
    mail_order_id: orderId,
    user_id: user.id,
    action: "uploaded",
    new_value: file.name,
  });

  return NextResponse.json({ orderId });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "uploader" && profile?.role !== "admin") {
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

  return NextResponse.json({ deleted: ids.length });
}
