// One-time fix: an order's background AI extraction can die (serverless
// timeout, uncaught error before the catch handler) without ever reaching
// its own success or failure write, leaving extraction_status stuck at
// "pending" forever — the "AI Reading…" badge shows permanently even
// though a human already reviewed and saved the order (form_saved_at set).
// See PR #38 for the forward-looking fix (finalizeOrderExtraction now
// checks form_saved_at before overwriting); this script clears out the
// orders that were already stuck before that fix existed.
//
// A row only qualifies if extraction_status = "pending" AND form_saved_at
// is set (i.e. a human has already reviewed/saved it) — never touches an
// order still legitimately mid-extraction with no human review yet.
//
// Usage:
//   npx tsx scripts/fix-stuck-extraction-status.mjs            (dry run, default — prints affected orders, writes nothing)
//   npx tsx scripts/fix-stuck-extraction-status.mjs --apply     (writes for real)
//
// Idempotent: only ever touches rows still matching the query above, so
// it's safe to re-run.

import fs from "node:fs";
import path from "node:path";
import { createAdminClient } from "../src/lib/supabase/admin.ts";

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

const apply = process.argv.includes("--apply");
const admin = createAdminClient();

const { data: stuck, error } = await admin
  .from("mail_orders")
  .select("id, form_no, customer_name, order_status, extraction_status, form_saved_at, created_at")
  .eq("extraction_status", "pending")
  .not("form_saved_at", "is", null)
  .order("form_no");

if (error) {
  console.error("Query failed:", error.message);
  process.exit(1);
}

if (!stuck || stuck.length === 0) {
  console.log("No stuck orders found (extraction_status=pending with form_saved_at set).");
  process.exit(0);
}

console.log(`Found ${stuck.length} stuck order(s):\n`);
for (const o of stuck) {
  console.log(`  form_no=${o.form_no ?? "(none)"}  order_status=${o.order_status}  saved_at=${o.form_saved_at}  customer=${o.customer_name ?? "(none)"}  id=${o.id}`);
}

if (!apply) {
  console.log("\nDry run only — no changes written. Re-run with --apply to fix these.");
  process.exit(0);
}

const ids = stuck.map(o => o.id);
const { error: updateErr } = await admin
  .from("mail_orders")
  .update({ extraction_status: "done" })
  .in("id", ids);

if (updateErr) {
  console.error("Update failed:", updateErr.message);
  process.exit(1);
}

console.log(`\nUpdated ${ids.length} order(s) to extraction_status="done". No other fields were touched.`);
