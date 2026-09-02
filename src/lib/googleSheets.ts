import { google, sheets_v4 } from "googleapis";
import { createAdminClient } from "@/lib/supabase/admin";

// Mirrors src/app/api/orders (mail_orders + order_items) into a Google Sheet
// as a live backup. Follows the same house pattern as extraction.ts: no-op
// silently if credentials aren't configured, wrap every call in try/catch,
// console.error on failure, never throw to the caller — a Sheets outage must
// never block or break an order save.

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;

const ORDERS_SHEET = "Orders";
const ITEMS_SHEET = "OrderItems";
const INSTRUMENTS_SHEET = "PaymentInstruments";

// Mirrors src/app/api/export/route.ts's HEADERS exactly, plus a leading
// "Order ID" column (used as the upsert lookup key — the CSV export has no
// need for a stable ID column since it's a one-shot download, but the Sheet
// needs one to know which row to update) and a trailing "Updated At" for
// eyeballing sync freshness in the Sheet itself.
// "Credit Card CVV" is appended at the end rather than next to "Credit Card
// Number" — this array's positions must stay stable for every column that
// existed before it, since values.update() writes each order's row back by
// position and older un-resynced rows in the live Sheet would otherwise
// silently shift under a renumbered header.
const ORDERS_HEADERS = [
  "Order ID", "Form No", "Date Received", "Customer Name", "Phone", "Email",
  "Address", "City", "State", "Zip",
  "Payment Method", "Credit Card Number", "Money Order #", "Cheque #", "Amount Received",
  "Mail Order Amount", "Promo Code",
  "Encashment Status", "Date Deposited", "Date Encashed",
  "Order Status", "Shopify Order #", "Items Ordered", "Shopify Order Value",
  "Refund Amount", "Refund Status", "Date Refund Issued", "Refund Reaching On",
  "Entry Mode", "Created At", "Updated At", "Credit Card CVV",
  "Items Requested", "Placement Remarks", "Placed Date",
] as const;

const ITEMS_HEADERS = [
  "Order ID", "Position", "Item Number", "Item Name", "Size", "Color",
  "Qty", "Unit Price", "Line Total", "Fulfillment Status", "Qty Placed",
] as const;

const INSTRUMENTS_HEADERS = [
  "Order ID", "Position", "Type", "Instrument Number", "Amount",
  "Encashment Status", "Date Deposited", "Date Encashed",
] as const;

let cachedClient: sheets_v4.Sheets | null = null;
let headersEnsured = false;

function getClient(): sheets_v4.Sheets | null {
  if (cachedClient) return cachedClient;
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON || !SPREADSHEET_ID) return null;
  try {
    const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    cachedClient = google.sheets({ version: "v4", auth });
    return cachedClient;
  } catch (err) {
    console.error("googleSheets: failed to construct client:", err);
    return null;
  }
}

async function ensureSheetHeaders(sheets: sheets_v4.Sheets): Promise<void> {
  if (headersEnsured) return;
  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID! });
    const existingTitles = new Set((meta.data.sheets ?? []).map(s => s.properties?.title));

    const requests: sheets_v4.Schema$Request[] = [];
    if (!existingTitles.has(ORDERS_SHEET)) {
      requests.push({ addSheet: { properties: { title: ORDERS_SHEET } } });
    }
    if (!existingTitles.has(ITEMS_SHEET)) {
      requests.push({ addSheet: { properties: { title: ITEMS_SHEET } } });
    }
    if (!existingTitles.has(INSTRUMENTS_SHEET)) {
      requests.push({ addSheet: { properties: { title: INSTRUMENTS_SHEET } } });
    }
    if (requests.length > 0) {
      await sheets.spreadsheets.batchUpdate({ spreadsheetId: SPREADSHEET_ID!, requestBody: { requests } });
    }

    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID!,
      range: `${ORDERS_SHEET}!A1`,
      valueInputOption: "RAW",
      requestBody: { values: [[...ORDERS_HEADERS]] },
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID!,
      range: `${ITEMS_SHEET}!A1`,
      valueInputOption: "RAW",
      requestBody: { values: [[...ITEMS_HEADERS]] },
    });
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID!,
      range: `${INSTRUMENTS_SHEET}!A1`,
      valueInputOption: "RAW",
      requestBody: { values: [[...INSTRUMENTS_HEADERS]] },
    });

    headersEnsured = true;
  } catch (err) {
    console.error("googleSheets: failed to ensure headers:", err);
  }
}

// Comma-joined item numbers, e.g. "BLUYLW XL-1, S0139" — same format the
// Excel-import "Items Requested" column already uses, so both entry paths
// read the same way in the Sheet.
function itemsRequestedSummary(items: { item_number: string | null }[]): string {
  return items.map(it => it.item_number).filter(Boolean).join(", ");
}

// "Items Requested"/"Placement Remarks" are appended at the end rather than
// grouped near related columns — this array's positions must stay stable
// for every column that existed before it (see ORDERS_HEADERS comment).
function orderToRow(order: Record<string, unknown>, itemsRequested: string): unknown[] {
  return [
    order.id, order.form_no, order.date_received, order.customer_name, order.phone, order.email,
    order.address, order.city, order.state, order.zip,
    order.payment_method, order.credit_card_number, order.money_order_number, order.cheque_number, order.amount_received,
    order.mail_order_amount, order.promo_code,
    order.encashment_status, order.date_deposited, order.date_encashed,
    order.order_status, order.shopify_order_number, order.items_ordered, order.shopify_order_value,
    order.refund_amount, order.refund_status, order.date_refund_issued, order.refund_reaching_on,
    order.entry_mode, order.created_at, order.updated_at, order.credit_card_cvv,
    itemsRequested, order.order_placement_remarks, order.placed_date,
  ];
}

async function getSheetId(sheets: sheets_v4.Sheets, title: string): Promise<number | null> {
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID! });
  return meta.data.sheets?.find(s => s.properties?.title === title)?.properties?.sheetId ?? null;
}

async function findRowByOrderId(
  sheets: sheets_v4.Sheets, sheetName: string, orderId: string
): Promise<number | null> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID!,
    range: `${sheetName}!A2:A`,
  });
  const col = res.data.values ?? [];
  const idx = col.findIndex(row => row[0] === orderId);
  return idx === -1 ? null : idx + 2; // +2: 1-indexed, header is row 1
}

async function deleteOrderItemRows(sheets: sheets_v4.Sheets, orderId: string): Promise<void> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID!,
    range: `${ITEMS_SHEET}!A2:A`,
  });
  const col = res.data.values ?? [];
  const rowIndexes = col
    .map((row, i) => (row[0] === orderId ? i + 2 : null))
    .filter((i): i is number => i !== null);
  if (rowIndexes.length === 0) return;

  const itemsSheetId = await getSheetId(sheets, ITEMS_SHEET);
  if (itemsSheetId == null) return;

  // Row deletion must happen highest-index-first so earlier deletes don't
  // shift the indexes of rows still queued for deletion.
  const requests = rowIndexes
    .sort((a, b) => b - a)
    .map(rowNum => ({
      deleteDimension: {
        range: { sheetId: itemsSheetId, dimension: "ROWS" as const, startIndex: rowNum - 1, endIndex: rowNum },
      },
    }));
  await sheets.spreadsheets.batchUpdate({ spreadsheetId: SPREADSHEET_ID!, requestBody: { requests } });
}

// Same delete-and-reappend pattern as deleteOrderItemRows, for the
// PaymentInstruments tab.
async function deletePaymentInstrumentRows(sheets: sheets_v4.Sheets, orderId: string): Promise<void> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID!,
    range: `${INSTRUMENTS_SHEET}!A2:A`,
  });
  const col = res.data.values ?? [];
  const rowIndexes = col
    .map((row, i) => (row[0] === orderId ? i + 2 : null))
    .filter((i): i is number => i !== null);
  if (rowIndexes.length === 0) return;

  const instrumentsSheetId = await getSheetId(sheets, INSTRUMENTS_SHEET);
  if (instrumentsSheetId == null) return;

  const requests = rowIndexes
    .sort((a, b) => b - a)
    .map(rowNum => ({
      deleteDimension: {
        range: { sheetId: instrumentsSheetId, dimension: "ROWS" as const, startIndex: rowNum - 1, endIndex: rowNum },
      },
    }));
  await sheets.spreadsheets.batchUpdate({ spreadsheetId: SPREADSHEET_ID!, requestBody: { requests } });
}

export async function syncOrderRow(orderId: string): Promise<void> {
  const sheets = getClient();
  if (!sheets) return;
  try {
    await ensureSheetHeaders(sheets);

    const admin = createAdminClient();
    const { data: order } = await admin.from("mail_orders_view").select("*").eq("id", orderId).single();
    if (!order) return;
    const { data: items } = await admin.from("order_items").select("*").eq("mail_order_id", orderId).order("position");
    const { data: instruments } = await admin.from("payment_instruments").select("*").eq("mail_order_id", orderId).order("position");

    const existingRow = await findRowByOrderId(sheets, ORDERS_SHEET, orderId);
    const orderRow = orderToRow(order, itemsRequestedSummary(items ?? []));
    if (existingRow) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID!,
        range: `${ORDERS_SHEET}!A${existingRow}`,
        valueInputOption: "RAW",
        requestBody: { values: [orderRow] },
      });
    } else {
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID!,
        range: `${ORDERS_SHEET}!A:A`,
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: [orderRow] },
      });
    }

    // Keep the most recently edited orders at the bottom: re-sort the whole
    // sheet by "Updated At" ascending after every write, so a row never sits
    // stuck wherever it first landed.
    const ordersSheetId = await getSheetId(sheets, ORDERS_SHEET);
    if (ordersSheetId != null) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID!,
        requestBody: {
          requests: [{
            sortRange: {
              range: { sheetId: ordersSheetId, startRowIndex: 1, startColumnIndex: 0 },
              sortSpecs: [{ dimensionIndex: ORDERS_HEADERS.indexOf("Updated At"), sortOrder: "ASCENDING" }],
            },
          }],
        },
      });
    }

    // Replace this order's OrderItems rows entirely (delete-and-reappend,
    // mirroring how orders/[id]/save/route.ts rebuilds order_items in Postgres)
    await deleteOrderItemRows(sheets, orderId);
    if (items && items.length > 0) {
      const itemRows = items.map(it => [
        orderId, it.position, it.item_number, it.item_name, it.size, it.color,
        it.qty, it.unit_price, it.line_total, it.fulfillment_status, it.qty_placed,
      ]);
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID!,
        range: `${ITEMS_SHEET}!A:A`,
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: itemRows },
      });
    }

    // Replace this order's PaymentInstruments rows entirely — same
    // delete-and-reappend pattern as OrderItems above.
    await deletePaymentInstrumentRows(sheets, orderId);
    if (instruments && instruments.length > 0) {
      const instrumentRows = instruments.map(inst => [
        orderId, inst.position, inst.instrument_type, inst.instrument_number, inst.amount,
        inst.encashment_status, inst.date_deposited, inst.date_encashed,
      ]);
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID!,
        range: `${INSTRUMENTS_SHEET}!A:A`,
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: instrumentRows },
      });
    }
  } catch (err) {
    console.error(`googleSheets: syncOrderRow(${orderId}) failed:`, err);
  }
}

export async function deleteOrderRow(orderId: string): Promise<void> {
  const sheets = getClient();
  if (!sheets) return;
  try {
    await ensureSheetHeaders(sheets);
    const ordersSheetId = await getSheetId(sheets, ORDERS_SHEET);

    const rowNum = await findRowByOrderId(sheets, ORDERS_SHEET, orderId);
    if (rowNum && ordersSheetId != null) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID!,
        requestBody: {
          requests: [{
            deleteDimension: {
              range: { sheetId: ordersSheetId, dimension: "ROWS", startIndex: rowNum - 1, endIndex: rowNum },
            },
          }],
        },
      });
    }
    await deleteOrderItemRows(sheets, orderId);
    await deletePaymentInstrumentRows(sheets, orderId);
  } catch (err) {
    console.error(`googleSheets: deleteOrderRow(${orderId}) failed:`, err);
  }
}
