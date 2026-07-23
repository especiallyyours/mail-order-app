import Anthropic from "@anthropic-ai/sdk";
import type { PaymentMethod } from "@/lib/types";

const MODEL = process.env.EXTRACTION_MODEL || "claude-sonnet-4-6";

export interface ExtractedItem {
  item_number: string | null;
  size: string | null;
  qty: number | null;
  unit_price: number | null;
}

export interface ExtractedInstrument {
  instrument_number: string | null;
  amount: number | null;
}

export interface ExtractedOrder {
  date_received: string | null;
  form_no: string | null;
  customer_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  payment_method: PaymentMethod | null;
  credit_card_number: string | null;
  credit_card_expiry: string | null;
  credit_card_cvv: string | null;
  // One entry per cheque or money order visible on the form — a customer can
  // send more than one to cover a single order. Empty for credit_card.
  payment_instruments: ExtractedInstrument[];
  mail_order_amount: number | null;
  promo_code: string | null;
  order_items: ExtractedItem[];
}

const PROMPT = `This is a scanned physical mail order form. Read it carefully and extract every field you can.

Respond with ONLY a single JSON object — no markdown fences, no prose before or after — matching exactly this shape:

{
  "date_received": string | null,   // ISO format YYYY-MM-DD
  "form_no": string | null,
  "customer_name": string | null,
  "phone": string | null,
  "email": string | null,
  "address": string | null,
  "city": string | null,
  "state": string | null,
  "zip": string | null,
  "payment_method": "credit_card" | "money_order" | "cheque" | null,
  "credit_card_number": string | null,   // the full card number, every digit, not just the last 4
  "credit_card_expiry": string | null,
  "credit_card_cvv": string | null,      // the 3-4 digit security code, if written on the form
  "payment_instruments": [
    { "instrument_number": string | null, "amount": number | null }
  ],  // one entry per cheque or money order visible on the form — a customer can send more than one to cover a single order; leave as an empty array if paying by credit card
  "mail_order_amount": number | null, // total order amount written on the form
  "promo_code": string | null,
  "order_items": [
    { "item_number": string | null, "size": string | null, "qty": number | null, "unit_price": number | null }
  ]
}

Leave a field null if it is not present, blank, or illegible — never guess. Amounts must be plain numbers with no currency symbol or commas. Card number and CVV must be digits only, no spaces or dashes. List every line item the customer ordered. If the customer sent more than one cheque or money order, list each separately in payment_instruments.`;

function parseJson(text: string): ExtractedOrder | null {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(trimmed) as ExtractedOrder;
  } catch {
    return null;
  }
}

export async function extractOrderFromScan(bytes: Buffer, mimeType: string): Promise<ExtractedOrder | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;

  const data = bytes.toString("base64");
  const contentBlock: Anthropic.Messages.ContentBlockParam =
    mimeType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : {
          type: "image",
          source: {
            type: "base64",
            media_type: mimeType === "image/jpg" ? "image/jpeg" : (mimeType as "image/png" | "image/jpeg" | "image/webp"),
            data,
          },
        };

  try {
    // Batch uploads fire many of these concurrently in the background (see
    // orderIngest.ts), which can burst past Anthropic's rate limit — the
    // SDK's default of 2 retries isn't always enough to ride that out, so
    // this gives it more room (with the SDK's built-in backoff / Retry-After
    // handling) before giving up and marking the order extraction_status
    // "failed". Non-retryable errors (bad request, auth, model not found)
    // aren't affected — the SDK only retries connection errors and 429/5xx.
    const client = new Anthropic({ maxRetries: 6 });
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 4096,
      messages: [{ role: "user", content: [contentBlock, { type: "text", text: PROMPT }] }],
    });

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") return null;
    return parseJson(textBlock.text);
  } catch (err) {
    console.error("extractOrderFromScan failed:", err);
    return null;
  }
}
