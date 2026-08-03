import { createAdminClient } from "@/lib/supabase/admin";
import { extractOrderFromScan } from "@/lib/extraction";
import { syncOrderRow } from "@/lib/googleSheets";
import { backupScanToDrive } from "@/lib/googleDrive";

export const MAX_SCAN_BYTES = 25 * 1024 * 1024;
export const ALLOWED_SCAN_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

export class OrderIngestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function extOf(name: string, mime: string) {
  if (name.includes(".")) return name.split(".").pop()!.toLowerCase();
  if (mime === "application/pdf") return "pdf";
  return mime.split("/")[1] ?? "bin";
}

// Scans are named after the physical form number (e.g. "1588.pdf" -> "1588")
// — the filename is a more reliable source of truth than OCR, which can
// misread a handwritten or low-quality form number.
export function formNoFromFilename(name: string): string | null {
  const stripped = name.replace(/\.[^./]+$/, "").trim();
  return stripped || null;
}

export interface SaveScanInput {
  bytes: Buffer;
  mimeType: string;
  originalFilename: string;
  uploaderId: string;
  // Set when the upload started from a customer's "+ Add order"/"+ Add
  // document" button — pre-attaches the new order to that customer instead
  // of waiting for AI extraction (which never touches customer_id) or a
  // manual save to resolve one.
  customerId?: string;
}

export interface SaveScanResult {
  orderId: string;
}

// Fast phase: store the file and create a bare order record. No AI call —
// safe to await inside a request handler even for a large batch of files.
export async function saveScanAsOrder(input: SaveScanInput): Promise<SaveScanResult> {
  const { bytes, mimeType, originalFilename, uploaderId, customerId } = input;

  if (!ALLOWED_SCAN_MIME.has(mimeType)) {
    throw new OrderIngestError(400, "Upload a PDF or image (PNG/JPG/WebP).");
  }
  if (bytes.byteLength > MAX_SCAN_BYTES) {
    throw new OrderIngestError(400, "File must be under 25 MB.");
  }

  const admin = createAdminClient();
  const orderId = crypto.randomUUID();
  const filePath = `${orderId}/scan.${extOf(originalFilename, mimeType)}`;

  const { error: uploadErr } = await admin.storage
    .from("scans")
    .upload(filePath, bytes, { contentType: mimeType, upsert: false });
  if (uploadErr) {
    throw new OrderIngestError(500, `Upload failed: ${uploadErr.message}`);
  }

  // Known customer's details go in right away — AI extraction (below, run
  // separately) never touches customer_id, so the link holds regardless of
  // what it reads, and the order shows the right person immediately instead
  // of sitting blank until extraction finishes.
  let customerFields: Record<string, unknown> = { customer_id: null };
  if (customerId) {
    const { data: customer } = await admin
      .from("customers")
      .select("customer_name, phone, email, address, city, state, zip")
      .eq("id", customerId)
      .maybeSingle();
    if (customer) customerFields = { customer_id: customerId, ...customer };
  }

  const { error: insertErr } = await admin.from("mail_orders").insert({
    id: orderId,
    uploader_id: uploaderId,
    file_path: filePath,
    original_filename: originalFilename,
    mime_type: mimeType,
    entry_mode: "manual",
    extraction_status: "pending",
    encashment_status: "pending",
    order_status: "pending",
    form_no: formNoFromFilename(originalFilename),
    ...customerFields,
  });
  if (insertErr) {
    throw new OrderIngestError(500, insertErr.message);
  }

  await admin.from("audit_log").insert({
    mail_order_id: orderId,
    user_id: uploaderId,
    action: "uploaded",
    new_value: originalFilename,
  });

  return { orderId };
}

// Deferred phase: run after the HTTP response has already gone out (via
// Next's after()). Reads the scan with AI, fills in the order's fields,
// backs the file up to Drive, and mirrors the row into the Sheets backup.
// Never throws — any failure here must not surface as a crashed background
// task, it should just leave the order flagged for manual review.
export async function finalizeOrderExtraction(input: {
  orderId: string;
  bytes: Buffer;
  mimeType: string;
  originalFilename: string;
  // Set by the explicit "Retry" button (only offered once extraction has
  // already failed, so there's nothing AI-written to protect) — an
  // intentional request to (re)fill fields from the scan should always take
  // effect, even over a human save made after the failed first attempt.
  force?: boolean;
}): Promise<void> {
  const { orderId, bytes, mimeType, originalFilename, force = false } = input;
  const admin = createAdminClient();

  try {
    const extracted = await extractOrderFromScan(bytes, mimeType);

    if (extracted) {
      // An order that arrived via a customer's "+ Add order" button already
      // has customer_id (and their known name/phone/email/address) set at
      // upload time — that's a known-good identity, not a guess, so AI's
      // reading of the scan shouldn't overwrite it even if it differs
      // slightly (e.g. a misread letter). Bare uploads (the normal path)
      // have no customer_id yet, so extraction fills these fields as usual.
      const { data: existing } = await admin
        .from("mail_orders").select("customer_id, form_saved_at").eq("id", orderId).single();
      const customerFields = existing?.customer_id ? {} : {
        customer_name: extracted.customer_name,
        phone: extracted.phone,
        email: extracted.email,
        address: extracted.address,
        city: extracted.city,
        state: extracted.state,
        zip: extracted.zip,
      };

      // A human can save the order (via the review form) before this
      // background extraction lands — that save is authoritative and must
      // win. In that case only flip extraction_status so the "AI Reading"
      // badge clears; leave every field and the item/instrument rows as the
      // human entered them instead of overwriting or duplicating them.
      const alreadySaved = !force && !!existing?.form_saved_at;

      await admin.from("mail_orders").update(alreadySaved ? {
        extraction_status: "done",
      } : {
        extraction_status: "done",
        date_received: extracted.date_received,
        // form_no is not set here — it's already derived from the scan's
        // filename at upload time (saveScanAsOrder), which is more reliable
        // than OCR. See the fallback update just below for the one case
        // where the filename didn't yield anything.
        ...customerFields,
        payment_method: extracted.payment_method,
        credit_card_number: extracted.credit_card_number,
        credit_card_expiry: extracted.credit_card_expiry,
        credit_card_cvv: extracted.credit_card_cvv,
        // money_order_number/cheque_number/amount_received are not set here —
        // they're now payment_instruments rows, inserted just below.
        mail_order_amount: extracted.mail_order_amount,
        promo_code: extracted.promo_code,
      }).eq("id", orderId);

      if (!alreadySaved) {
        // Fallback only: fill form_no from the AI reading if the filename
        // didn't produce one (e.g. a generically-named scan).
        if (extracted.form_no) {
          await admin.from("mail_orders").update({ form_no: extracted.form_no })
            .eq("id", orderId).is("form_no", null);
        }

        // A customer can send more than one cheque/money order for one order —
        // each becomes its own payment_instruments row, only for the physical
        // payment methods (credit_card has no instrument to deposit).
        if (extracted.payment_method === "cheque" || extracted.payment_method === "money_order") {
          const extractedInstruments = (extracted.payment_instruments ?? []).filter(
            (inst) => inst.instrument_number || inst.amount != null
          );
          if (extractedInstruments.length > 0) {
            await admin.from("payment_instruments").insert(
              extractedInstruments.map((inst, i) => ({
                mail_order_id: orderId,
                position: i,
                instrument_type: extracted.payment_method,
                instrument_number: inst.instrument_number,
                amount: inst.amount,
              }))
            );
          }
        }

        const extractedItems = (extracted.order_items ?? []).filter((it) => it.item_number);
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
      }
    } else {
      await admin.from("mail_orders").update({ extraction_status: "failed" }).eq("id", orderId);
    }
  } catch (err) {
    console.error(`finalizeOrderExtraction(${orderId}): extraction step failed:`, err);
    await admin.from("mail_orders").update({ extraction_status: "failed" }).eq("id", orderId).then(
      () => {},
      (updateErr) => console.error(`finalizeOrderExtraction(${orderId}): failed to mark as failed:`, updateErr)
    );
  }

  await syncOrderRow(orderId).catch((err) => console.error(`Sheets sync failed for ${orderId}:`, err));
  await backupScanToDrive({ orderId, bytes, mimeType, originalFilename }).catch((err) =>
    console.error(`Drive backup failed for ${orderId}:`, err)
  );
}
