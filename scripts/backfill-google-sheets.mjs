// One-time (or re-run-as-needed) backfill: pushes every existing mail_orders
// row (including bulk-imported ones, which the live import flow deliberately
// does NOT auto-sync) into the Google Sheet. Safe to re-run — syncOrderRow
// upserts.
//
// Usage:
//   npx tsx scripts/backfill-google-sheets.mjs
//
// Requires the same env vars as the app: NEXT_PUBLIC_SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY, GOOGLE_SERVICE_ACCOUNT_JSON,
// GOOGLE_SHEETS_SPREADSHEET_ID — loaded from .env.local below (avoids adding
// a dotenv dependency for a one-off script). Never wired to any UI, never
// deployed.

import fs from "node:fs";
import path from "node:path";
import { createAdminClient } from "../src/lib/supabase/admin.ts";
import { syncOrderRow } from "../src/lib/googleSheets.ts";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnvLocal();

async function main() {
  const admin = createAdminClient();
  const { data: orders, error } = await admin.from("mail_orders").select("id");
  if (error) throw error;

  console.log(`Backfilling ${orders.length} orders to Google Sheets...`);
  let done = 0;
  for (const { id } of orders) {
    await syncOrderRow(id);
    done++;
    if (done % 10 === 0) console.log(`  ${done}/${orders.length}`);
  }
  console.log(`Done. Synced ${done} orders.`);
}

main().catch(err => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
