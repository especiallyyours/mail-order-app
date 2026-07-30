import { redirect } from "next/navigation";
import { getSession } from "@/lib/supabase/session";
import { ROLE_LABELS, daysUntil, hasRole } from "@/lib/format";
import { AppShell } from "@/components/shell/AppShell";
import type { ActionItem } from "@/components/shell/Header";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return <SetupNotice />;
  }

  const { supabase, user, profile } = await getSession();
  if (!user) redirect("/login");

  const displayName = profile?.full_name ?? user.email ?? "Staff";
  const roles = profile?.role ?? ["uploader"];
  const isAdmin = hasRole(roles, "admin");
  // roleLabel shows every role a person holds, e.g. "Order Manager, Uploader"
  const roleLabel = roles.map(r => ROLE_LABELS[r]).join(", ");

  // "What's waiting on you" — a role-aware action queue, always reflecting
  // current state (no read/unread tracking): each step in the workflow
  // notifies whichever role handles the next step, purely by querying the
  // same status fields the order-detail gates already use.
  const actionItems: ActionItem[] = [];

  const showApproverQueue = hasRole(roles, "check_encashment_approver");
  const showOrderManagerQueue = hasRole(roles, "order_manager");
  const showCxQueue = hasRole(roles, "cx_agent");
  const showRefundQueue = showApproverQueue || showCxQueue;

  // Fire whichever of these four queries this role needs all at once instead
  // of one after another — same data, same order once built below, just not
  // serialized on the network round trip.
  const [approverData, orderManagerData, cxData, refundData] = await Promise.all([
    showApproverQueue
      ? supabase.from("mail_orders_view").select("id, form_no, customer_name")
          .eq("encashment_status", "pending").order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: null }),
    showOrderManagerQueue
      ? supabase.from("mail_orders_view").select("id, form_no, customer_name")
          .in("encashment_status", ["deposited", "encashed"]).eq("order_status", "pending")
          .order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: null }),
    showCxQueue
      ? supabase.from("mail_orders_view").select("id, form_no, customer_name")
          .eq("encashment_status", "rejected").order("created_at", { ascending: false }).limit(8)
      : Promise.resolve({ data: null }),
    showRefundQueue
      ? supabase.from("mail_orders_view").select("id, form_no, customer_name, refund_reaching_on")
          .not("refund_reaching_on", "is", null).order("refund_reaching_on")
      : Promise.resolve({ data: null }),
  ]);

  for (const o of approverData.data ?? []) {
    actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Awaiting cheque deposit", sub: "New order saved", color: "bg-marigold" });
  }
  for (const o of orderManagerData.data ?? []) {
    actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Ready to place order", sub: "Deposit cleared", color: "bg-verified" });
  }
  for (const o of cxData.data ?? []) {
    actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Cheque bounced", sub: "Needs contact", color: "bg-postal" });
  }
  for (const r of refundData.data ?? []) {
    const d = daysUntil(r.refund_reaching_on);
    if (d !== null && d <= 30 && d >= 0) {
      actionItems.push({ id: r.id, form_no: r.form_no, customer_name: r.customer_name, label: "Refund expiring", sub: `${d}d left`, color: "bg-postal" });
    }
  }

  return (
    <AppShell
      displayName={displayName}
      roleLabel={roleLabel}
      isAdmin={isAdmin}
      actionItems={actionItems.slice(0, 20)}
    >
      {children}
    </AppShell>
  );
}

function SetupNotice() {
  return (
    <div className="min-h-screen grid place-items-center p-8">
      <div className="max-w-md text-center">
        <p className="eyebrow">Setup Required</p>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-2">
          Add your Supabase keys
        </h1>
        <p className="text-ink-soft mt-3 leading-relaxed">
          Open <code className="font-mono text-ink">.env.local</code> and add your{" "}
          <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then restart.
        </p>
      </div>
    </div>
  );
}
