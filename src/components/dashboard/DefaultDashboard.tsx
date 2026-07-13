import Link from "next/link";
import type { createClient } from "@/lib/supabase/server";
import { EncashmentBadge, OrderBadge } from "@/components/StatusBadge";
import { CustomerLink } from "@/components/CustomerLink";
import { RecentImportBanner } from "@/components/dashboard/RecentImportBanner";
import { money, fmtDate, timeAgo, daysUntil } from "@/lib/format";
import {
  ClipboardIcon, ClockIcon, FinanceIcon, CheckCircleIcon, ArrowUpRightIcon,
  BoxIcon, UsersIcon, FileIcon, HeadsetIcon,
} from "@/components/shell/icons";
import type { EncashmentStatus, OrderStatus } from "@/lib/types";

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

  // All of these are independent reads — fire them together instead of one
  // round trip after another, which was the biggest single contributor to
  // how slow this page felt to load.
  const [
    { data: orders },
    [
      { count: totalOrders },
      { count: newThisMonthCount },
      { count: pendingCount },
      { count: needsEncCount },
      { count: completedCount },
      { count: customerCount },
    ],
    { data: auditRows },
  ] = await Promise.all([
    // Recent-data window — deliberately capped, feeds the activity chart,
    // recent orders list, needs-attention, and recent-activity feed (all
    // "recent", not totals).
    supabase
      .from("mail_orders")
      .select("id, form_no, date_received, customer_name, email, payment_method, mail_order_amount, encashment_status, order_status, refund_reaching_on, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    // Stat-row numbers are true totals, not scoped to the 200-row window above.
    Promise.all([
      supabase.from("mail_orders").select("*", { count: "exact", head: true }),
      supabase.from("mail_orders").select("*", { count: "exact", head: true }).gte("created_at", startOfMonth.toISOString()),
      supabase.from("mail_orders").select("*", { count: "exact", head: true }).eq("order_status", "pending"),
      supabase.from("mail_orders").select("*", { count: "exact", head: true }).eq("encashment_status", "pending"),
      supabase.from("mail_orders").select("*", { count: "exact", head: true }).eq("order_status", "completed"),
      supabase.from("customer_directory").select("*", { count: "exact", head: true }),
    ]),
    supabase
      .from("audit_log")
      .select("id, mail_order_id, user_id, action, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const rows = orders ?? [];

  const total = totalOrders ?? 0;
  const newThisMonth = newThisMonthCount ?? 0;
  const pending = pendingCount ?? 0;
  const needsEnc = needsEncCount ?? 0;
  const completed = completedCount ?? 0;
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

  // Order status breakdown donut
  const statusBuckets = [
    { key: "pending", label: "Pending", color: "var(--marigold)", count: rows.filter(r => r.order_status === "pending").length },
    { key: "ordered", label: "Order Placed", color: "#1d4ed8", count: rows.filter(r => r.order_status === "ordered").length },
    { key: "completed", label: "Completed", color: "var(--verified)", count: rows.filter(r => r.order_status === "completed").length },
    { key: "other", label: "Other", color: "var(--ink-faint)", count: rows.filter(r => !["pending", "ordered", "completed"].includes(r.order_status)).length },
  ].filter(s => s.count > 0);
  const statusTotal = rows.length || 1;
  let cumulative = 0;
  const donutStops = statusBuckets.map(s => {
    const start = (cumulative / statusTotal) * 360;
    cumulative += s.count;
    const end = (cumulative / statusTotal) * 360;
    return `${s.color} ${start}deg ${end}deg`;
  });
  const donutGradient = donutStops.length > 0 ? `conic-gradient(${donutStops.join(", ")})` : "var(--line)";
  const dominant = statusBuckets.slice().sort((a, b) => b.count - a.count)[0];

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
    const { data: refOrders } = await supabase.from("mail_orders").select("id, form_no, customer_name").in("id", orderIds);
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

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Total Orders" value={total} href="/orders" icon={ClipboardIcon}
          trend={`+${newThisMonth} this month`} filled
        />
        <StatCard label="Pending" value={pending} href="/orders" icon={ClockIcon} accent="warn" />
        <StatCard label="Awaiting Deposit" value={needsEnc} href="/finance" icon={FinanceIcon} accent="warn" />
        <StatCard label="Completed" value={completed} href="/orders" icon={CheckCircleIcon} accent="ok" />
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

      {/* Row 3 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        {/* Recent activity */}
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

        {/* Order status donut + quick links */}
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Order Status</h2>
          {rows.length === 0 ? (
            <p className="text-sm text-ink-faint">No orders yet.</p>
          ) : (
            <>
              <div className="flex items-center gap-4">
                <div
                  className="w-24 h-24 rounded-full shrink-0 grid place-items-center"
                  style={{ background: donutGradient }}
                >
                  <div className="w-14 h-14 rounded-full bg-surface grid place-items-center">
                    <span className="font-mono text-sm font-semibold">{Math.round(((dominant?.count ?? 0) / statusTotal) * 100)}%</span>
                  </div>
                </div>
                <div className="space-y-1.5 min-w-0">
                  {statusBuckets.map((s) => (
                    <div key={s.key} className="flex items-center gap-1.5 text-xs">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: s.color }} />
                      <span className="text-ink-soft truncate">{s.label}</span>
                      <span className="font-mono ml-auto pl-2">{Math.round((s.count / statusTotal) * 100)}%</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-line mt-4 pt-4 flex flex-wrap gap-1.5">
                <QuickChip href="/items" label="Items" icon={BoxIcon} />
                <QuickChip href="/customers" label={`Customers (${customerCount ?? 0})`} icon={UsersIcon} />
                <QuickChip href="/documents" label="Documents" icon={FileIcon} />
                <QuickChip href="/cx" label="CX Queue" icon={HeadsetIcon} />
              </div>
            </>
          )}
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
        <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/60">
                  <Th>Customer</Th>
                  <Th>Date</Th>
                  <Th right>Amount</Th>
                  <Th>Cheque Deposit</Th>
                  <Th>Order</Th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60 transition-colors">
                    <Td><CustomerLink name={r.customer_name} email={r.email} id={r.id} /></Td>
                    <Td mono>{fmtDate(r.date_received)}</Td>
                    <Td right mono>{money(r.mail_order_amount)}</Td>
                    <Td><EncashmentBadge status={r.encashment_status as EncashmentStatus} /></Td>
                    <Td><OrderBadge status={r.order_status as OrderStatus} /></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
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

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th className={`eyebrow px-4 py-3 font-normal text-left whitespace-nowrap ${right ? "text-right" : ""}`}>
      {children}
    </th>
  );
}

function Td({ children, mono, right }: { children: React.ReactNode; mono?: boolean; right?: boolean }) {
  return (
    <td className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>
      {children}
    </td>
  );
}

function StatCard({
  label, value, accent, href, icon: Icon, trend, filled,
}: {
  label: string; value: number; accent?: "warn" | "ok"; href: string;
  icon: (p: { className?: string }) => React.ReactElement; trend?: string; filled?: boolean;
}) {
  const valueColor = filled ? "text-white" : accent === "warn" ? "text-marigold" : accent === "ok" ? "text-verified" : "text-ink";
  return (
    <Link
      href={href}
      className={`rounded-xl border p-4 shadow-card hover:border-line-strong transition-colors block ${
        filled ? "bg-teal border-teal text-white" : "bg-surface border-line"
      }`}
    >
      <div className="flex items-start justify-between mb-3">
        <span className={`w-9 h-9 rounded-lg grid place-items-center ${filled ? "bg-white/15" : "bg-teal-tint"}`}>
          <Icon className={`w-[18px] h-[18px] ${filled ? "text-white" : "text-ink"}`} />
        </span>
        <ArrowUpRightIcon className={`w-4 h-4 ${filled ? "text-white/70" : "text-ink-faint"}`} />
      </div>
      <div className={`font-mono text-2xl font-semibold ${valueColor}`}>{value}</div>
      <div className={`eyebrow mt-1 ${filled ? "text-white/70" : ""}`}>{label}</div>
      {trend && <div className={`text-xs mt-1 ${filled ? "text-white/80" : "text-ink-faint"}`}>{trend}</div>}
    </Link>
  );
}
