import Link from "next/link";
import type { createClient } from "@/lib/supabase/server";
import { CustomerLink } from "@/components/CustomerLink";
import { RecentImportBanner } from "@/components/dashboard/RecentImportBanner";
import { money, fmtDate, daysUntil } from "@/lib/format";
import { ClockIcon, FinanceIcon, CheckCircleIcon, ArrowUpRightIcon } from "@/components/shell/icons";

export async function ApproverDashboard({
  supabase, displayName, canUpload,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  displayName: string | null;
  canUpload: boolean;
}) {
  // All independent reads — fire together instead of one round trip after
  // another.
  const [
    { data: queue },
    [
      { count: pendingDepositCount },
      { count: awaitingPlacementCount },
      { count: bouncedCount },
    ],
    { data: refundRows },
  ] = await Promise.all([
    supabase
      .from("mail_orders")
      .select("id, form_no, customer_name, email, payment_method, mail_order_amount, encashment_status, created_at")
      .eq("encashment_status", "pending")
      .order("created_at", { ascending: true }), // oldest first — nothing ages unactioned
    Promise.all([
      supabase.from("mail_orders").select("*", { count: "exact", head: true })
        .eq("encashment_status", "pending"),
      supabase.from("mail_orders").select("*", { count: "exact", head: true })
        .in("encashment_status", ["deposited", "encashed"]).eq("order_status", "pending"),
      supabase.from("mail_orders").select("*", { count: "exact", head: true })
        .eq("encashment_status", "rejected"),
    ]),
    supabase
      .from("mail_orders")
      .select("id, form_no, customer_name, refund_reaching_on")
      .not("refund_reaching_on", "is", null)
      .order("refund_reaching_on"),
  ]);

  const queueRows = queue ?? [];
  const refundExpiring = (refundRows ?? []).filter(r => {
    const d = daysUntil(r.refund_reaching_on);
    return d !== null && d <= 30 && d >= 0;
  });

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <p className="eyebrow">Cheque / Encashment Approver</p>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5">
            Welcome back{displayName ? `, ${displayName.split(" ")[0]}` : ""}
          </h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canUpload && (
            <Link href="/orders/new" className="rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors">
              + New Order
            </Link>
          )}
          <Link href="/finance" className="rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-paper transition-colors">
            Open Finance
          </Link>
        </div>
      </div>

      <RecentImportBanner supabase={supabase} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <ApproverStatCard label="Pending Deposit" value={pendingDepositCount ?? 0} href="#queue" icon={ClockIcon} accent="warn" filled />
        <ApproverStatCard label="Awaiting Order Placement" value={awaitingPlacementCount ?? 0} href="/finance" icon={FinanceIcon} />
        <ApproverStatCard label="Bounced — Needs Follow-up" value={bouncedCount ?? 0} href="/orders?encashment=rejected" icon={ArrowUpRightIcon} accent="warn" />
        <ApproverStatCard label="Refunds Expiring ≤30d" value={refundExpiring.length} href="/finance" icon={CheckCircleIcon} accent="warn" />
      </div>

      <div id="queue" className="flex items-center justify-between mb-3">
        <h2 className="font-[family-name:var(--font-display)] font-semibold">Pending Cheque / Money Order Deposits</h2>
        <span className="eyebrow">{queueRows.length} item{queueRows.length === 1 ? "" : "s"} — oldest first</span>
      </div>
      {queueRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center mb-6">
          <p className="font-[family-name:var(--font-display)] text-base font-semibold">Nothing pending</p>
          <p className="text-sm text-ink-soft mt-1">All cheques and money orders are deposited or resolved.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card mb-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-paper/60">
                <th className="eyebrow px-4 py-3 text-left">Form No</th>
                <th className="eyebrow px-4 py-3 text-left">Customer</th>
                <th className="eyebrow px-4 py-3 text-left">Payment</th>
                <th className="eyebrow px-4 py-3 text-right">Amount</th>
                <th className="eyebrow px-4 py-3 text-left">Received</th>
              </tr>
            </thead>
            <tbody>
              {queueRows.map(r => (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60 transition-colors cursor-pointer">
                  <td className="px-4 py-3"><Link href={`/orders/${r.id}`} className="font-mono hover:text-teal">{r.form_no || "—"}</Link></td>
                  <td className="px-4 py-3"><CustomerLink name={r.customer_name} email={r.email} id={r.id} /></td>
                  <td className="px-4 py-3 eyebrow">
                    {r.payment_method === "money_order" ? "Money Order" : r.payment_method === "cheque" ? "Cheque" : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono">{money(r.mail_order_amount)}</td>
                  <td className="px-4 py-3 font-mono">{fmtDate(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {refundExpiring.length > 0 && (
        <>
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3">Refunds Expiring Soon</h2>
          <div className="rounded-xl border border-line bg-surface shadow-card divide-y divide-line mb-6">
            {refundExpiring.map(r => (
              <Link key={r.id} href={`/orders/${r.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-paper/60 transition-colors">
                <span className="text-sm font-medium">{r.customer_name || r.form_no || "Order"}</span>
                <span className="text-xs text-postal">{daysUntil(r.refund_reaching_on)}d left</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ApproverStatCard({
  label, value, href, icon: Icon, accent, filled,
}: {
  label: string; value: number; href: string;
  icon: (p: { className?: string }) => React.ReactElement;
  accent?: "warn" | "ok"; filled?: boolean;
}) {
  const valueColor = filled ? "text-white" : accent === "warn" ? "text-marigold" : accent === "ok" ? "text-verified" : "text-ink";
  return (
    <Link href={href} className={`rounded-xl border p-4 shadow-card hover:border-line-strong transition-colors block ${filled ? "bg-teal border-teal text-white" : "bg-surface border-line"}`}>
      <div className="flex items-start justify-between mb-3">
        <span className={`w-9 h-9 rounded-lg grid place-items-center ${filled ? "bg-white/15" : "bg-teal-tint"}`}>
          <Icon className={`w-[18px] h-[18px] ${filled ? "text-white" : "text-ink"}`} />
        </span>
        <ArrowUpRightIcon className={`w-4 h-4 ${filled ? "text-white/70" : "text-ink-faint"}`} />
      </div>
      <div className={`font-mono text-2xl font-semibold ${valueColor}`}>{value}</div>
      <div className={`eyebrow mt-1 ${filled ? "text-white/70" : ""}`}>{label}</div>
    </Link>
  );
}
