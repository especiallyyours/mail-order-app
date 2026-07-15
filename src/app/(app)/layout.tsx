import { getSession } from "@/lib/supabase/session";
import { ROLE_LABELS, dateWindowISO, daysUntil, hasRole } from "@/lib/format";
import { AppShell } from "@/components/shell/AppShell";
import type { ActionItem } from "@/components/shell/Header";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return <SetupNotice />;
  }

  const { supabase, user, profile } = await getSession();

  const displayName = profile.full_name ?? user.email ?? "Staff";
  const roles = profile.role;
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

  // Bounds for the refund-expiring queue: same "0-30 days from now" window
  // the old JS filter enforced, computed up front so it can run in SQL.
  const { from: todayISO, to: in30ISO } = dateWindowISO(30);

  const [approverResult, orderManagerResult, cxResult, refundResult] = await Promise.all([
    showApproverQueue
      ? supabase
          .from("mail_orders")
          .select("id, form_no, customer_name")
          .eq("encashment_status", "pending")
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: null }),
    showOrderManagerQueue
      ? supabase
          .from("mail_orders")
          .select("id, form_no, customer_name")
          .in("encashment_status", ["deposited", "encashed"])
          .eq("order_status", "pending")
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: null }),
    showCxQueue
      ? supabase
          .from("mail_orders")
          .select("id, form_no, customer_name")
          .eq("encashment_status", "rejected")
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: null }),
    showApproverQueue || showCxQueue
      ? supabase
          .from("mail_orders")
          .select("id, form_no, customer_name, refund_reaching_on")
          .gte("refund_reaching_on", todayISO)
          .lte("refund_reaching_on", in30ISO)
          .order("refund_reaching_on")
          .limit(50)
      : Promise.resolve({ data: null }),
  ]);

  for (const o of approverResult.data ?? []) {
    actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Awaiting cheque deposit", sub: "New order saved", color: "bg-marigold" });
  }
  for (const o of orderManagerResult.data ?? []) {
    actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Ready to place order", sub: "Deposit cleared", color: "bg-verified" });
  }
  for (const o of cxResult.data ?? []) {
    actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Cheque bounced", sub: "Needs contact", color: "bg-postal" });
  }
  for (const r of refundResult.data ?? []) {
    const d = daysUntil(r.refund_reaching_on);
    actionItems.push({ id: r.id, form_no: r.form_no, customer_name: r.customer_name, label: "Refund expiring", sub: `${d}d left`, color: "bg-postal" });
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
