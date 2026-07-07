import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import * as XLSX from "xlsx";

export const runtime = "nodejs";

// Maps Excel column headers (case-insensitive) to DB field names
const COL_MAP: Record<string, string> = {
  "date received":       "date_received",
  "form no":             "form_no",
  "form number":         "form_no",
  "customer name":       "customer_name",
  "name":                "customer_name",
  "phone":               "phone",
  "email":               "email",
  "mail":                "email",
  "address":             "address",
  "city":                "city",
  "state":               "state",
  "zip":                 "zip",
  "payment method":      "payment_method",
  "credit card":         "credit_card_last4",
  "credit card #":       "credit_card_last4",
  "credit card last 4":  "credit_card_last4",
  "money order #":       "money_order_number",
  "money order number":  "money_order_number",
  "cheque #":            "cheque_number",
  "cheque number":       "cheque_number",
  "check #":             "cheque_number",
  "cheque amount":       "amount_received",
  "amount received":     "amount_received",
  "money order amount":  "amount_received",
  "mail order amount":   "mail_order_amount",
  "amount":              "mail_order_amount",
  "promo code":          "promo_code",
  "promo":               "promo_code",
  "items requested":     "items_requested_text",
  "items":               "items_requested_text",
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "uploader")) {
    return NextResponse.json({ error: "Only uploaders can import." }, { status: 403 });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const wb = XLSX.read(bytes, { type: "buffer", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null });

  if (rawRows.length === 0) {
    return NextResponse.json({ error: "The spreadsheet appears to be empty." }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: batch, error: batchErr } = await admin
    .from("import_batches")
    .insert({ filename: file.name, imported_by: user.id })
    .select("id")
    .single();
  if (batchErr || !batch) {
    return NextResponse.json({ error: "Failed to start import batch." }, { status: 500 });
  }

  const inserted: string[] = [];

  for (const raw of rawRows) {
    const mapped: Record<string, unknown> = {};
    for (const [col, val] of Object.entries(raw)) {
      const key = COL_MAP[col.toLowerCase().trim()];
      if (key && val !== null && val !== undefined && val !== "") {
        mapped[key] = val;
      }
    }

    // Normalise payment method
    if (mapped.payment_method) {
      const pm = String(mapped.payment_method).toLowerCase().replace(/\s+/g, "_");
      if (pm.includes("credit") || pm.includes("card")) mapped.payment_method = "credit_card";
      else if (pm.includes("money") || pm.includes("mo")) mapped.payment_method = "money_order";
      else if (pm.includes("cheque") || pm.includes("check")) mapped.payment_method = "cheque";
      else delete mapped.payment_method;
    }

    // items_requested_text is not a DB column — skip it for now (Phase 2 will parse it)
    delete mapped.items_requested_text;

    const { data: row } = await admin.from("mail_orders").insert({
      ...mapped,
      uploader_id: user.id,
      entry_mode: "imported",
      encashment_status: "pending",
      order_status: "pending",
      import_batch_id: batch.id,
    }).select("id").single();

    if (row?.id) {
      inserted.push(row.id);
      await admin.from("audit_log").insert({
        mail_order_id: row.id,
        user_id: user.id,
        action: "imported",
        new_value: file.name,
      });
    }
  }

  await admin.from("import_batches").update({ row_count: inserted.length }).eq("id", batch.id);

  return NextResponse.json({ imported: inserted.length, ids: inserted, batchId: batch.id });
}
