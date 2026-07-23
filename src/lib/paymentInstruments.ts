import type { EncashmentStatus } from "./types";

// Keep this in lockstep with the CASE expression in mail_orders_view
// (supabase/schema.sql and supabase/migrations/010_payment_instruments.sql):
// rejected wins over everything; "deposited" only when every instrument is
// deposited/encashed; else pending.
export function aggregateEncashmentStatus(
  instruments: { encashment_status: EncashmentStatus }[]
): EncashmentStatus {
  if (instruments.length === 0) return "pending";
  if (instruments.some(i => i.encashment_status === "rejected")) return "rejected";
  if (instruments.every(i => i.encashment_status === "deposited" || i.encashment_status === "encashed")) return "deposited";
  return "pending";
}

export function isFullyCleared(instruments: { encashment_status: EncashmentStatus }[]): boolean {
  return instruments.length > 0 && aggregateEncashmentStatus(instruments) === "deposited";
}

export function sumInstrumentAmounts(instruments: { amount: number | null }[]): number | null {
  if (instruments.length === 0) return null;
  return instruments.reduce((s, i) => s + (i.amount ?? 0), 0);
}
