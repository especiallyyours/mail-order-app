import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import { extractOrderFromScan } from "@/lib/extraction";
import { syncOrderRow, deleteOrderRow } from "@/lib/googleSheets";

export const runtime = "nodejs";
export const maxDuration = 60;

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
  if (!hasRole(profile?.role, "uploader")) {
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

  const extracted = await extractOrderFromScan(bytes, file.type);

  const { error: insertErr } = await admin.from("mail_orders").insert({
    id: orderId,
    uploader_id: user.id,
    file_path: filePath,
    original_filename: file.name,
    mime_type: file.type,
    entry_mode: "manual",
    encashment_status: "pending",
    order_status: "pending",
    ...(extracted && {
      date_received: extracted.date_received,
      form_no: extracted.form_no,
      customer_name: extracted.customer_name,
      phone: extracted.phone,
      email: extracted.email,
      address: extracted.address,
      city: extracted.city,
      state: extracted.state,
      zip: extracted.zip,
      payment_method: extracted.payment_method,
      credit_card_last4: extracted.credit_card_last4,
      credit_card_expiry: extracted.credit_card_expiry,
      money_order_number: extracted.money_order_number,
      cheque_number: extracted.cheque_number,
      amount_received: extracted.amount_received,
      mail_order_amount: extracted.mail_order_amount,
      promo_code: extracted.promo_code,
    }),
  });

  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  const extractedItems = (extracted?.order_items ?? []).filter((it) => it.item_number);
  if (extractedItems.length > 0) {
    await admin.from("order_items").insert(
      extractedItems.map((it, i) => ({
        mail_order_id: orderId,
        position: i,
        item_number: it.item_number,
        size: it.size,
        qty: it.qty,
        unit_price: it.unit_price,
        line_total: it.qty != null && it.unit_price != null ? it.qty * it.unit_price : null,
      }))
    );
  }

  await admin.from("audit_log").insert({
    mail_order_id: orderId,
    user_id: user.id,
    action: "uploaded",
    new_value: file.name,
  });

  await syncOrderRow(orderId).catch(err => console.error("Sheets sync failed:", err));

  return NextResponse.json({ orderId, extracted: extracted !== null });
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
