// One-time backfill: creates a real `customers` row per distinct real
// customer found in existing mail_orders, and sets mail_orders.customer_id
// to point at it — matched by normalized email first, then normalized
// phone (never by name alone, since two different people can share a name).
// Run this AFTER applying supabase/migrations/011_customer_identity.sql.
//
// Usage:
//   npx tsx scripts/backfill-customers.mjs            (dry run, default — prints a plan, writes nothing)
//   npx tsx scripts/backfill-customers.mjs --apply     (writes for real)
//
// Idempotent: skips any order that already has customer_id set, so it's
// safe to re-run.
//
// Note: when an order links to an already-existing customer, that
// customer's stored fields are left as-is here (not gap-filled from the
// order) — keeping this one-off script simple. The save-route safety net
// (added alongside this backfill) refreshes customer fields on every future
// save, so records improve naturally as new orders come in regardless.

import fs from "node:fs";
import path from "node:path";
import { createAdminClient } from "../src/lib/supabase/admin.ts";
import { normalizeEmail, normalizePhone } from "../src/lib/customerMatch.ts";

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

const APPLY = process.argv.includes("--apply");

async function main() {
  const admin = createAdminClient();

  const { data: orders, error } = await admin
    .from("mail_orders")
    .select("id, form_no, customer_name, phone, email, address, city, state, zip, customer_id, created_at")
    .order("created_at", { ascending: true });
  if (error) throw error;

  const pending = orders.filter((o) => !o.customer_id);
  console.log(
    `${orders.length} total orders — ${orders.length - pending.length} already linked, ${pending.length} to resolve.`
  );

  const { data: existingCustomers, error: custErr } = await admin
    .from("customers")
    .select("id, email, phone");
  if (custErr) throw custErr;

  const emailMap = new Map(); // normalized email -> customer id (real or placeholder)
  const phoneMap = new Map(); // normalized phone -> customer id (real or placeholder)
  for (const c of existingCustomers ?? []) {
    const e = normalizeEmail(c.email);
    const p = normalizePhone(c.phone);
    if (e && !emailMap.has(e)) emailMap.set(e, c.id);
    if (p && !phoneMap.has(p)) phoneMap.set(p, c.id);
  }

  // Resolve every pending order to either an existing customer id or a
  // placeholder for a brand-new one, in chronological order, so later
  // orders can still match a customer "created" earlier in this same pass.
  let newCounter = 0;
  const resolutions = [];
  for (const o of pending) {
    const e = normalizeEmail(o.email);
    const p = normalizePhone(o.phone);
    let customerId = (e && emailMap.get(e)) || (p && phoneMap.get(p));
    let isNew = false;
    if (!customerId) {
      isNew = true;
      customerId = `new-${++newCounter}`;
      if (e) emailMap.set(e, customerId);
      if (p) phoneMap.set(p, customerId);
    }
    resolutions.push({ order: o, customerId, isNew });
  }

  const groups = new Map();
  for (const r of resolutions) {
    if (!groups.has(r.customerId)) groups.set(r.customerId, []);
    groups.get(r.customerId).push(r.order.form_no ?? r.order.id);
  }
  const created = resolutions.filter((r) => r.isNew).length;
  const multiOrderGroups = [...groups.entries()].filter(([, ids]) => ids.length > 1);

  console.log(`\nPlan: ${created} new customer(s) will be created, ${pending.length} order(s) will get a customer_id.`);
  console.log(`${multiOrderGroups.length} customer(s) will end up with more than one order:`);
  for (const [, ids] of multiOrderGroups) {
    console.log(`  orders ${ids.join(", ")} -> same customer`);
  }

  if (!APPLY) {
    console.log("\nDry run only — nothing written. Re-run with --apply to write these changes.");
    return;
  }

  console.log("\nApplying...");
  const placeholderToReal = new Map();
  let done = 0;
  for (const r of resolutions) {
    let realId = r.customerId;
    if (r.isNew) {
      const o = r.order;
      const { data: inserted, error: insErr } = await admin
        .from("customers")
        .insert({
          customer_name: o.customer_name,
          phone: o.phone,
          email: o.email,
          address: o.address,
          city: o.city,
          state: o.state,
          zip: o.zip,
        })
        .select("id")
        .single();
      if (insErr) throw insErr;
      realId = inserted.id;
      placeholderToReal.set(r.customerId, realId);
    } else if (placeholderToReal.has(r.customerId)) {
      realId = placeholderToReal.get(r.customerId);
    }

    const { error: updErr } = await admin
      .from("mail_orders")
      .update({ customer_id: realId })
      .eq("id", r.order.id);
    if (updErr) throw updErr;

    done++;
    if (done % 25 === 0) console.log(`  ${done}/${resolutions.length}`);
  }
  console.log(`Done. ${created} customer(s) created, ${done} order(s) updated.`);
}

main().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
