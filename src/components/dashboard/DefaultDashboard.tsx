import Link from "next/link";
import type { createClient } from "@/lib/supabase/server";
import { RecentImportBanner } from "@/components/dashboard/RecentImportBanner";
import { RecentOrdersTable } from "@/components/dashboard/RecentOrdersTable";
import { StatCard } from "@/components/dashboard/StatCard";
import { fmtDate, timeAgo, daysUntil, money } from "@/lib/format";
import {
  ClipboardIcon, ClockIcon, FinanceIcon, CheckCircleIcon,
  BoxIcon, UsersIcon, FileIcon, HeadsetIcon,
} from "@/components/shell/icons";

// One mutually-exclusive stage per order, checked in this priority order so
// every order lands in exactly one bucket and the counts always sum to the
// total order count (unlike showing "cheque pending" / "order pending" as
// two independent, overlapping numbers).
type StageKey = "bounced" | "awaiting_deposit" | "awaiting_placement" | "placed" | "completed" | "cancelled" | "other";

const STAGE_META: Record<StageKey, { label: string; color: string; href: string }> = {
  bounced:            { label: "Cheque Bounced",           color: "var(--postal)",   href: "/orders?encashment=rejected" },
  awaiting_deposit:   { label: "Awaiting Deposit",         color: "var(--marigold)", href: "/orders?encashment=pending" },
  awaiting_placement: { label: "Paid, Awaiting Placement",  color: "#0891b2",         href: "/orders?status=pending" },
  placed:             { label: "Order Placed",             color: "#1d4ed8",         href: "/orders?status=ordered" },
  completed:          { label: "Completed",                color: "var(--verified)", href: "/orders?status=completed" },
  cancelled:          { label: "Cancelled",                color: "var(--ink-faint)", href: "/orders?status=cancelled" },
  other:              { label: "Other",                    color: "var(--line-strong)", href: "/orders" },
};

function classifyStage(r: { order_status: string; encashment_status: string }): StageKey {
  if (r.encashment_status === "rejected") return "bounced";
  if (r.encashment_status === "pending") return "awaiting_deposit";
  if (r.order_status === "pending") return "awaiting_placement";
  if (r.order_status === "ordered") return "placed";
  if (r.order_status === "completed") return "completed";
  if (r.order_status === "cancelled") return "cancelled";
  return "other";
}

export async function DefaultDashboard({
  supabase, displayName, canUpload,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  displayName: string | null;
  canUpload: boolean;
}) {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  // Single full fetch of every order (no row cap) — every stat below is
  // derived from this same complete set, so pipeline/refund/amount totals
  // can never drift out of sync with each other or with the top stat cards
  // the way the old "most recent 200" window could once order volume grew.
  const [
    { data: orders },
    { count: customerCount },
    { data: teammates },
    { data: auditRows },
  ] = await Promise.all([
    supabase
      .from("mail_orders_view")
      .select("id, form_no, date_received, customer_name, email, customer_id, payment_method, mail_order_amount, refund_amount, refund_status, encashment_status, order_status, assignee_id, refund_reaching_on, created_at")
      .order("created_at", { ascending: false }),
    supabase.from("customer_directory").select("*", { count: "exact", head: true }),
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
    supabase
      .from("audit_log")
      .select("id, mail_order_id, user_id, action, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const rows = orders ?? [];
  const total = rows.length;
  const newThisMonth = rows.filter(r => new Date(r.created_at) >= startOfMonth).length;

  // --- Pipeline (mutually exclusive, sums to `total`) ---
  const stageCounts = new Map<StageKey, number>();
  for (const r of rows) {
    const stage = classifyStage(r);
    stageCounts.set(stage, (stageCounts.get(stage) ?? 0) + 1);
  }
  const pipeline = (Object.keys(STAGE_META) as StageKey[])
    .map(key => ({ key, count: stageCounts.get(key) ?? 0, ...STAGE_META[key] }))
    .filter(s => s.count > 0);

  const placedCount = (stageCounts.get("placed") ?? 0) + (stageCounts.get("completed") ?? 0);
  const completedCount = stageCounts.get("completed") ?? 0;

  // --- Amounts ---
  const totalAmount = rows.reduce((s, r) => s + (r.mail_order_amount ?? 0), 0);
  const missingAmountCount = rows.filter(r => r.mail_order_amount == null).length;
  const amountPlaced = rows
    .filter(r => r.order_status === "ordered" || r.order_status === "completed")
    .reduce((s, r) => s + (r.mail_order_amount ?? 0), 0);
  const pctPlaced = totalAmount > 0 ? Math.round((amountPlaced / totalAmount) * 100) : 0;

  // --- Refunds — issued counts as refunded (claimed implies it was already
  // issued); pending is still owed; expired/returned_to_company resolved but
  // never reached the customer, so kept as a separate bucket. The three
  // buckets always sum to refundTotal. ---
  const refundCases = rows.filter(r => r.refund_status !== null);
  const refundTotal = refundCases.reduce((s, r) => s + (r.refund_amount ?? 0), 0);
  const refundIssued = refundCases
    .filter(r => r.refund_status === "issued" || r.refund_status === "claimed")
    .reduce((s, r) => s + (r.refund_amount ?? 0), 0);
  const refundPending = refundCases
    .filter(r => r.refund_status === "pending")
    .reduce((s, r) => s + (r.refund_amount ?? 0), 0);
  const refundNotDelivered = refundCases
    .filter(r => r.refund_status === "expired" || r.refund_status === "returned_to_company")
    .reduce((s, r) => s + (r.refund_amount ?? 0), 0);

  // --- Assignees ---
  const teammateMap = new Map<string, string>();
  for (const t of teammates ?? []) teammateMap.set(t.id, t.full_name || t.email || "Someone");
  const assigneeCounts = new Map<string | null, number>();
  for (const r of rows) {
    const key = r.assignee_id;
    assigneeCounts.set(key, (assigneeCounts.get(key) ?? 0) + 1);
  }
  const unassignedCount = assigneeCounts.get(null) ?? 0;
  const assigneeRows = [...assigneeCounts.entries()]
    .filter(([id]) => id !== null)
    .map(([id, count]) => ({ id: id as string, name: teammateMap.get(id as string) ?? "Unknown", count }))
    .sort((a, b) => b.count - a.count);
  const maxAssigneeCount = Math.max(1, unassignedCount, ...assigneeRows.map(a => a.count));

  const refundExp = rows
    .filter(r => {
      const d = daysUntil(r.refund_reaching_on);
      return d !== null && d <= 30 && d >= 0;
    })
    .sort((a, b) => (daysUntil(a.refund_reaching_on) ?? 0) - (daysUntil(b.refund_reaching_on) ?? 0));

  const recent = rows.slice(0, 8);

  // Needs attention — merge encashment-pending, refund-expiring, bounced, deduped by id, capped at 6
  const attention: Array<{ id: string; label: string; sub: string; color: string; formNo: string | null; customer: string | null }> = [];
  const seen = new Set<string>();
  for (const r of refundExp) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    attention.push({ id: r.id, label: "Refund expiring", sub: `${daysUntil(r.refund_reaching_on)}d left`, color: "bg-postal", formNo: r.form_no, customer: r.customer_name });
  }
  for (const r of rows.filter(r => r.encashment_status === "pending")) {
    if (seen.has(r.id) || attention.length >= 6) continue;
    seen.add(r.id);
    attention.push({ id: r.id, label: "Awaiting cheque deposit", sub: fmtDate(r.date_received), color: "bg-marigold", formNo: r.form_no, customer: r.customer_name });
  }
  for (const r of rows.filter(r => r.encashment_status === "rejected")) {
    if (seen.has(r.id) || attention.length >= 6) continue;
    seen.add(r.id);
    attention.push({ id: r.id, label: "Cheque bounced", sub: fmtDate(r.date_received), color: "bg-postal", formNo: r.form_no, customer: r.customer_name });
  }
  const attentionRows = attention.slice(0, 6);

  // 7-day order activity
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const dayCounts = days.map(d => rows.filter(r => new Date(r.created_at).toDateString() === d.toDateString()).length);
  const maxDayCount = Math.max(1, ...dayCounts);

  const activity = auditRows ?? [];
  const actorIds = [...new Set(activity.map(a => a.user_id).filter(Boolean))] as string[];
  const orderIds = [...new Set(activity.map(a => a.mail_order_id).filter(Boolean))] as string[];

  const actorMap = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: actors } = await supabase.from("profiles").select("id, full_name, email").in("id", actorIds);
    for (const a of actors ?? []) actorMap.set(a.id, a.full_name || a.email || "Someone");
  }
  const orderMap = new Map<string, { form_no: string | null; customer_name: string | null }>();
  if (orderIds.length > 0) {
    const { data: refOrders } = await supabase.from("mail_orders_view").select("id, form_no, customer_name").in("id", orderIds);
    for (const o of refOrders ?? []) orderMap.set(o.id, { form_no: o.form_no, customer_name: o.customer_name });
  }

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <p className="eyebrow">Overview</p>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5">
            Welcome back{displayName ? `, ${displayName.split(" ")[0]}` : ""}
          </h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canUpload && (
            <Link
              href="/orders/new"
              className="rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors"
            >
              + New Order
            </Link>
          )}
          <Link
            href="/orders"
            className="rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-paper transition-colors"
          >
            View All Orders
          </Link>
        </div>
      </div>

      <RecentImportBanner supabase={supabase} />

      {/* Top-line stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Total Orders" value={total} href="/orders" icon={ClipboardIcon}
          trend={`+${newThisMonth} this month`} filled
        />
        <StatCard
          label="Total Amount" value={money(totalAmount)} href="/orders" icon={FinanceIcon}
          trend={missingAmountCount > 0 ? `${missingAmountCount} order${missingAmountCount === 1 ? "" : "s"} missing amount` : "Every order has an amount"}
        />
        <StatCard
          label="Amount Placed" value={money(amountPlaced)} href="/orders?status=ordered" icon={CheckCircleIcon}
          trend={`${pctPlaced}% of total amount`} accent="ok"
        />
        <StatCard
          label="Refund Outstanding" value={money(refundPending)} href="/finance" icon={ClockIcon}
          trend={refundTotal > 0 ? `${money(refundTotal)} total refund value` : "No refunds on record"} accent="warn"
        />
      </div>

      {/* Order Pipeline — every order in exactly one stage, sums to total */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-card mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-[family-name:var(--font-display)] font-semibold">Order Pipeline</h2>
          <span className="eyebrow">{total} total</span>
        </div>
        {total === 0 ? (
          <p className="text-sm text-ink-faint">No orders yet.</p>
        ) : (
          <>
            <div className="flex h-3 rounded-full overflow-hidden border border-line">
              {pipeline.map(s => (
                <div
                  key={s.key}
                  style={{ background: s.color, width: `${(s.count / total) * 100}%` }}
                  title={`${s.label}: ${s.count}`}
                />
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-4">
              {pipeline.map(s => (
                <Link key={s.key} href={s.href} className="group">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: s.color }} />
                    <span className="text-xs text-ink-soft truncate group-hover:text-teal transition-colors">{s.label}</span>
                  </div>
                  <div className="font-mono text-lg font-semibold mt-0.5">{s.count}</div>
                  <div className="eyebrow">{Math.round((s.count / total) * 100)}%</div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        {/* Order activity */}
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Order Activity</h2>
          <div className="flex items-end justify-between gap-2 h-24">
            {days.map((d, i) => (
              <div
                key={i}
                className={`flex-1 rounded-md ${i === 6 ? "bg-teal" : "bg-teal-tint"}`}
                style={{ height: `${Math.max(6, (dayCounts[i] / maxDayCount) * 96)}px` }}
                title={`${dayCounts[i]} order${dayCounts[i] === 1 ? "" : "s"}`}
              />
            ))}
          </div>
          <div className="flex justify-between gap-2 mt-2">
            {days.map((d, i) => (
              <span key={i} className="flex-1 eyebrow text-center">
                {d.toLocaleDateString("en-US", { weekday: "narrow" })}
              </span>
            ))}
          </div>
        </div>

        {/* Reminders */}
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card flex flex-col">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Reminders</h2>
          {refundExp.length === 0 ? (
            <p className="text-sm text-ink-faint flex-1 grid place-items-center text-center">Nothing to flag right now.</p>
          ) : (
            <div className="flex-1">
              <p className="text-sm font-medium">
                {refundExp[0].customer_name || "Unnamed customer"}
              </p>
              <p className="text-xs text-postal mt-1">
                Refund cheque expires {fmtDate(refundExp[0].refund_reaching_on)} ({daysUntil(refundExp[0].refund_reaching_on)}d)
              </p>
              {refundExp.length > 1 && (
                <p className="eyebrow mt-2">+{refundExp.length - 1} more expiring within 30 days</p>
              )}
            </div>
          )}
          <Link
            href="/finance"
            className="mt-4 inline-flex items-center justify-center rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors"
          >
            Review in Finance
          </Link>
        </div>

        {/* Needs attention */}
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-[family-name:var(--font-display)] font-semibold">Needs Attention</h2>
            <span className="eyebrow">{attentionRows.length}</span>
          </div>
          {attentionRows.length === 0 ? (
            <p className="text-sm text-ink-faint">All clear — nothing needs action.</p>
          ) : (
            <div className="space-y-3">
              {attentionRows.map((a) => (
                <Link key={a.id} href={`/orders/${a.id}`} className="flex items-start gap-2.5 group">
                  <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${a.color}`} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate group-hover:text-teal transition-colors">
                      {a.customer || a.formNo || "Order"}
                    </p>
                    <p className="eyebrow">{a.label} · {a.sub}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 3 — Refunds + Assigned Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        {/* Refunds */}
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Refunds</h2>
          {refundCases.length === 0 ? (
            <p className="text-sm text-ink-faint">No refunds on record.</p>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="font-mono text-lg font-semibold">{money(refundTotal)}</div>
                <div className="eyebrow mt-0.5">Total Refund Value</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-verified">{money(refundIssued)}</div>
                <div className="eyebrow mt-0.5">Refunded So Far</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-marigold">{money(refundPending)}</div>
                <div className="eyebrow mt-0.5">Left to Refund</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-ink-faint">{money(refundNotDelivered)}</div>
                <div className="eyebrow mt-0.5">Not Delivered</div>
              </div>
            </div>
          )}
        </div>

        {/* Assigned Orders */}
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Assigned Orders</h2>
          <div className="space-y-2.5">
            {assigneeRows.map(a => (
              <Link key={a.id} href={`/orders?assignee=${a.id}`} className="block group">
                <div className="flex items-center justify-between text-sm mb-1">
                  <span className="truncate group-hover:text-teal transition-colors">{a.name}</span>
                  <span className="font-mono">{a.count}</span>
                </div>
                <div className="h-1.5 rounded-full bg-teal-tint overflow-hidden">
                  <div className="h-full bg-teal" style={{ width: `${(a.count / maxAssigneeCount) * 100}%` }} />
                </div>
              </Link>
            ))}
            <div className="pt-1">
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-ink-faint">Unassigned</span>
                <span className="font-mono text-ink-faint">{unassignedCount}</span>
              </div>
              <div className="h-1.5 rounded-full bg-line overflow-hidden">
                <div className="h-full bg-ink-faint" style={{ width: `${(unassignedCount / maxAssigneeCount) * 100}%` }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4 — Recent activity + Quick links */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <div className="lg:col-span-2 rounded-xl border border-line bg-surface p-5 shadow-card">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Recent Activity</h2>
          {activity.length === 0 ? (
            <p className="text-sm text-ink-faint">No activity recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {activity.map((a) => {
                const actorName = a.user_id ? (actorMap.get(a.user_id) ?? "Someone") : "System";
                const initials = actorName.split(" ").map(s => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
                const order = a.mail_order_id ? orderMap.get(a.mail_order_id) : undefined;
                const actionLabel = a.action.replace(/_/g, " ").replace(/^\w/, (c: string) => c.toUpperCase());
                return (
                  <div key={a.id} className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-full bg-teal-tint text-ink grid place-items-center text-[0.65rem] font-semibold shrink-0">
                      {initials || "?"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm truncate">
                        <span className="font-medium">{actorName}</span>{" "}
                        <span className="text-ink-soft">{actionLabel.toLowerCase()}</span>
                        {order && (
                          <>
                            {" "}
                            <Link href={`/orders/${a.mail_order_id}`} className="text-teal hover:underline">
                              {order.form_no || order.customer_name || "order"}
                            </Link>
                          </>
                        )}
                      </p>
                    </div>
                    <span className="eyebrow shrink-0">{timeAgo(a.created_at)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Quick Links</h2>
          <div className="flex flex-wrap gap-1.5">
            <QuickChip href="/items" label="Items" icon={BoxIcon} />
            <QuickChip href="/customers" label={`Customers (${customerCount ?? 0})`} icon={UsersIcon} />
            <QuickChip href="/documents" label="Documents" icon={FileIcon} />
            <QuickChip href="/cx" label="CX Queue" icon={HeadsetIcon} />
            <QuickChip href="/finance" label="Finance" icon={FinanceIcon} />
          </div>
          <div className="border-t border-line mt-4 pt-4 space-y-1.5">
            <p className="eyebrow">Order Placed</p>
            <p className="font-mono text-lg font-semibold">{placedCount} <span className="text-ink-faint text-sm font-normal">of {total}</span></p>
            <p className="eyebrow mt-2">Completed</p>
            <p className="font-mono text-lg font-semibold">{completedCount} <span className="text-ink-faint text-sm font-normal">of {total}</span></p>
          </div>
        </div>
      </div>

      {/* Recent orders */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-[family-name:var(--font-display)] font-semibold">Recent Orders</h2>
        <Link href="/orders" className="text-xs font-medium text-teal hover:underline">View all →</Link>
      </div>
      {recent.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center">
          <p className="font-[family-name:var(--font-display)] text-base font-semibold">No orders yet</p>
          <p className="text-sm text-ink-soft mt-1">Upload a scan or import an Excel file to get started.</p>
        </div>
      ) : (
        <RecentOrdersTable rows={recent} />
      )}
    </div>
  );
}

function QuickChip({ href, label, icon: Icon }: { href: string; label: string; icon: (p: { className?: string }) => React.ReactElement }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-xs font-medium hover:bg-paper transition-colors"
    >
      <Icon className="w-3.5 h-3.5 text-ink-faint" />
      {label}
    </Link>
  );
}
