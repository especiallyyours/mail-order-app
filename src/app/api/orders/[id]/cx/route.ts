import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import { syncOrderRow } from "@/lib/googleSheets";
import type { CxStatus } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: orderId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("full_name, role").eq("id", user.id).single();

  if (!hasRole(profile?.role, "cx_agent")) {
    return NextResponse.json({ error: "Not authorised." }, { status: 403 });
  }

  const body = await request.json() as { status: CxStatus; notes?: string };
  const admin = createAdminClient();

  // Log the communication
  await admin.from("cx_log").insert({
    mail_order_id: orderId,
    cx_user_id: user.id,
    cx_user_name: profile?.full_name ?? user.email ?? "CX Agent",
    status: body.status,
    notes: body.notes ?? null,
  });

  // If resolved, reset any bounced instrument back to pending so it returns
  // to the approver queue — only the bounced one(s), not instruments already
  // deposited on the same order (e.g. the customer sent a second cheque
  // alongside one that already cleared).
  if (body.status === "resolved" || body.status === "customer_confirmed_sending") {
    await admin.from("payment_instruments")
      .update({ encashment_status: "pending" })
      .eq("mail_order_id", orderId)
      .eq("encashment_status", "rejected");
  }

  await admin.from("audit_log").insert({
    mail_order_id: orderId,
    user_id: user.id,
    action: `cx_${body.status}`,
    new_value: body.notes ?? "",
  });

  // Sheets sync happens after the response goes out — same pattern as
  // orders/[id]/save/route.ts and orders/[id]/status/route.ts, so the CX
  // agent doesn't wait on a chain of Google Sheets API round-trips.
  after(() => syncOrderRow(orderId).catch(err => console.error("Sheets sync failed:", err)));

  return NextResponse.json({ ok: true });
}
