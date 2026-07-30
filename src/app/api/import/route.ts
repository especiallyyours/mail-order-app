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
  "credit card":         "credit_card_number",
  "credit card #":       "credit_card_number",
  "credit card number":  "credit_card_number",
  "credit card last 4":  "credit_card_number",
  "cvv":                 "credit_card_cvv",
  "cvv2":                "credit_card_cvv",
  "cvc":                 "credit_card_cvv",
  "security code":       "credit_card_cvv",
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

interface SkipReason {
  row: number;
  reason: string;
}

// "Items Requested" is a single cell holding one or more item numbers,
// comma-separated (e.g. "BLUYLW XL-1, S0139"). No qty/price is encoded —
// each token becomes one order_items row with just the item number.
function parseItemTokens(text: string): string[] {
  return text.split(",").map(t => t.trim()).filter(Boolean);
}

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
  const skipped: SkipReason[] = [];
  const allItemNumbers = new Set<string>();

  for (let i = 0; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const rowNum = i + 2; // +1 for header row, +1 for 1-indexing

    const mapped: Record<string, unknown> = {};
    for (const [col, val] of Object.entries(raw)) {
      const key = COL_MAP[col.toLowerCase().trim()];
      if (key && val !== null && val !== undefined && val !== "") {
        mapped[key] = val;
      }
    }

    // Required: a row with no customer name is treated as blank/junk (e.g.
    // a trailing empty row in the spreadsheet), not a real order.
    if (!mapped.customer_name || String(mapped.customer_name).trim() === "") {
      skipped.push({ row: rowNum, reason: "Missing Customer Name" });
      continue;
    }

    // Normalise payment method from an explicit "Payment Method" column if present
    if (mapped.payment_method) {
      const pm = String(mapped.payment_method).toLowerCase().replace(/\s+/g, "_");
      if (pm.includes("credit") || pm.includes("card")) mapped.payment_method = "credit_card";
      else if (pm.includes("money") || pm.includes("mo")) mapped.payment_method = "money_order";
      else if (pm.includes("cheque") || pm.includes("check")) mapped.payment_method = "cheque";
      else delete mapped.payment_method;
    }
    // Otherwise infer it from whichever payment-specific field actually got
    // filled in — previously payment_method only ever came from a literal
    // "Payment Method" column, so it stayed null on every row whose sheet
    // only had "Cheque #" / "Money Order #" / "Credit Card" columns instead.
    if (!mapped.payment_method) {
      if (mapped.cheque_number) mapped.payment_method = "cheque";
      else if (mapped.money_order_number) mapped.payment_method = "money_order";
      else if (mapped.credit_card_number) mapped.payment_method = "credit_card";
    }

    // items_requested_text is not a mail_orders column — pull it out to parse
    // into order_items separately, after the order itself is created.
    const itemsText = mapped.items_requested_text ? String(mapped.items_requested_text) : null;
    delete mapped.items_requested_text;

    // cheque_number/money_order_number/amount_received become a
    // payment_instruments row instead of mail_orders columns — same rule as
    // the scan-upload path, so an imported order's cheque/MO shows up in the
    // approver's per-instrument deposit-status panel rather than nowhere.
    const importedChequeNumber = mapped.cheque_number ? String(mapped.cheque_number) : null;
    const importedMoNumber = mapped.money_order_number ? String(mapped.money_order_number) : null;
    const importedAmount = mapped.amount_received != null ? Number(mapped.amount_received) : null;
    delete mapped.cheque_number;
    delete mapped.money_order_number;
    delete mapped.amount_received;

    // Same rule as the scan-upload save path: a credit card order with a
    // card number on file has no cheque/money order to deposit, so it
    // shouldn't land in the approver's Pending queue.
    const isImportedCreditCard = mapped.payment_method === "credit_card" && !!mapped.credit_card_number;

    const { data: row } = await admin.from("mail_orders").insert({
      ...mapped,
      uploader_id: user.id,
      entry_mode: "imported",
      extraction_status: "done", // no scan to read — fields came from the spreadsheet
      encashment_status: isImportedCreditCard ? "deposited" : "pending",
      date_deposited: isImportedCreditCard ? new Date().toISOString().slice(0, 10) : null,
      order_status: "pending",
      import_batch_id: batch.id,
    }).select("id").single();

    if (row?.id) {
      inserted.push(row.id);

      if (
        (mapped.payment_method === "cheque" && importedChequeNumber) ||
        (mapped.payment_method === "money_order" && importedMoNumber)
      ) {
        await admin.from("payment_instruments").insert({
          mail_order_id: row.id,
          position: 0,
          instrument_type: mapped.payment_method,
          instrument_number: mapped.payment_method === "cheque" ? importedChequeNumber : importedMoNumber,
          amount: importedAmount,
        });
      }

      if (itemsText) {
        const tokens = parseItemTokens(itemsText);
        if (tokens.length > 0) {
          await admin.from("order_items").insert(
            tokens.map((item_number, position) => ({
              mail_order_id: row.id,
              position,
              item_number,
            }))
          );
          for (const t of tokens) allItemNumbers.add(t);
        }
      }
    } else {
      skipped.push({ row: rowNum, reason: "Database insert failed" });
    }
  }

  // One batched upsert for every item number seen across the whole import,
  // instead of one call per token — ignoreDuplicates so we never clobber
  // richer item_name/size/color/last_price data already in the catalog.
  if (allItemNumbers.size > 0) {
    await admin.from("items").upsert(
      [...allItemNumbers].map(item_number => ({ item_number })),
      { onConflict: "item_number", ignoreDuplicates: true }
    );
  }

  await admin.from("import_batches").update({
    row_count: inserted.length,
    skipped_count: skipped.length,
    skip_reasons: skipped,
  }).eq("id", batch.id);

  // One summary entry instead of one audit_log row per order — a bulk
  // import can be 1000+ rows, which would otherwise drown out every other
  // recent-activity entry on the dashboard for everyone else.
  await admin.from("audit_log").insert({
    mail_order_id: null,
    user_id: user.id,
    action: "bulk_import",
    old_value: file.name,
    new_value: `${inserted.length} imported, ${skipped.length} skipped`,
  });

  return NextResponse.json({
    imported: inserted.length,
    skipped: skipped.length,
    skipReasons: skipped,
    ids: inserted,
    batchId: batch.id,
  });
}
