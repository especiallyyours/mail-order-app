import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS, daysUntil, hasRole } from "@/lib/format";
import type { UserRole } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";
import type { ActionItem } from "@/components/shell/Header";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return <SetupNotice />;
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles").select("full_name, role").eq("id", user.id).single();

  const displayName = profile?.full_name ?? user.email ?? "Staff";
  const roles = (profile?.role ?? ["uploader"]) as UserRole[];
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

  if (showApproverQueue) {
    const { data } = await supabase
      .from("mail_orders_view")
      .select("id, form_no, customer_name")
      .eq("encashment_status", "pending")
      .order("created_at", { ascending: false })
      .limit(8);
    for (const o of data ?? []) {
      actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Awaiting cheque deposit", sub: "New order saved", color: "bg-marigold" });
    }

    // An uploader can request a refund (sets refund_status to "pending"),
    // but only the approver can actually issue it — this is the approver's
    // signal that a request is sitting there waiting on them, otherwise
    // there'd be no way to notice a request short of stumbling onto the
    // order itself.
    const { data: refundRequests } = await supabase
      .from("mail_orders_view")
      .select("id, form_no, customer_name")
      .eq("refund_status", "pending")
      .order("created_at", { ascending: false })
      .limit(8);
    for (const o of refundRequests ?? []) {
      actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Refund requested", sub: "Needs issuing", color: "bg-marigold" });
    }
  }

  if (showOrderManagerQueue) {
    const { data } = await supabase
      .from("mail_orders_view")
      .select("id, form_no, customer_name")
      .in("encashment_status", ["deposited", "encashed"])
      .eq("order_status", "pending")
      .order("created_at", { ascending: false })
      .limit(8);
    for (const o of data ?? []) {
      actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Ready to place order", sub: "Deposit cleared", color: "bg-verified" });
    }
  }

  if (showCxQueue) {
    const { data } = await supabase
      .from("mail_orders_view")
      .select("id, form_no, customer_name")
      .eq("encashment_status", "rejected")
      .order("created_at", { ascending: false })
      .limit(8);
    for (const o of data ?? []) {
      actionItems.push({ id: o.id, form_no: o.form_no, customer_name: o.customer_name, label: "Cheque bounced", sub: "Needs contact", color: "bg-postal" });
    }
  }

  if (showApproverQueue || showCxQueue) {
    const { data: refundRows } = await supabase
      .from("mail_orders_view")
      .select("id, form_no, customer_name, refund_reaching_on")
      .not("refund_reaching_on", "is", null)
      .order("refund_reaching_on");
    for (const r of refundRows ?? []) {
      const d = daysUntil(r.refund_reaching_on);
      if (d !== null && d <= 30 && d >= 0) {
        actionItems.push({ id: r.id, form_no: r.form_no, customer_name: r.customer_name, label: "Refund expiring", sub: `${d}d left`, color: "bg-postal" });
      }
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
