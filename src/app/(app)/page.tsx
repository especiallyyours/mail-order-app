import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { EncashmentBadge, OrderBadge } from "@/components/StatusBadge";
import { money, fmtDate, daysUntil } from "@/lib/format";
import type { EncashmentStatus, OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from("profiles").select("role, full_name").eq("id", user!.id).single();
  const role = profile?.role ?? "uploader";

  const { data: orders } = await supabase
    .from("mail_orders")
    .select("id, form_no, date_received, customer_name, payment_method, mail_order_amount, encashment_status, order_status, refund_reaching_on, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const { data: customerRows } = await supabase
    .from("mail_orders")
    .select("customer_name, email");

  const rows = orders ?? [];
  const pending   = rows.filter(r => r.order_status === "pending").length;
  const needsEnc  = rows.filter(r => r.encashment_status === "pending").length;
  const completed = rows.filter(r => r.order_status === "completed").length;
  const refundExp = rows.filter(r => {
    const d = daysUntil(r.refund_reaching_on);
    return d !== null && d <= 30 && d >= 0;
  });

  const customerKeys = new Set((customerRows ?? []).map(c => (c.email || c.customer_name || "").toLowerCase()).filter(Boolean));

  const canUpload = role === "uploader" || role === "admin";
  const recent = rows.slice(0, 8);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <p className="eyebrow">Overview</p>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5">
            Welcome back{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}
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

      {/* Refund expiry alert */}
      {refundExp.length > 0 && (
        <div className="mb-6 rounded-lg border border-postal/40 bg-postal-tint px-4 py-3 flex items-start gap-3">
          <span className="text-postal font-bold mt-0.5">!</span>
          <div>
            <p className="text-sm font-medium text-postal">
              {refundExp.length} refund cheque{refundExp.length > 1 ? "s" : ""} expiring within 30 days
            </p>
            <p className="text-xs text-postal/80 mt-0.5">
              <Link href="/finance" className="underline">Review them in Finance</Link> and confirm with the customer.
            </p>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <Stat label="Total Orders" value={rows.length} href="/orders" />
        <Stat label="Pending" value={pending} href="/orders" accent="warn" />
        <Stat label="Awaiting Encashment" value={needsEnc} href="/finance" accent="warn" />
        <Stat label="Completed" value={completed} href="/orders" accent="ok" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent orders */}
        <div className="lg:col-span-2">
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
                      <Th>Encashment</Th>
                      <Th>Order</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((r) => (
                      <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60 transition-colors">
                        <Td>
                          <Link href={`/orders/${r.id}`} className="font-medium hover:text-teal transition-colors">
                            {r.customer_name || <span className="text-ink-faint italic">Unnamed</span>}
                          </Link>
                        </Td>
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

        {/* Quick links */}
        <div>
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3">Modules</h2>
          <div className="space-y-2">
            <QuickLink href="/items" label="Items Catalog" hint="Internal item master" />
            <QuickLink href="/customers" label="Customers" hint={`${customerKeys.size} on file`} />
            <QuickLink href="/documents" label="Documents" hint="Uploaded scans" />
            <QuickLink href="/finance" label="Finance" hint="Encashment & refunds" />
            {(role === "cx_agent" || role === "admin") && (
              <QuickLink href="/cx" label="CX Queue" hint="Bounced & pending" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function QuickLink({ href, label, hint }: { href: string; label: string; hint: string }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between rounded-lg border border-line bg-surface px-4 py-3 shadow-card hover:border-line-strong transition-colors"
    >
      <span className="text-sm font-medium">{label}</span>
      <span className="eyebrow">{hint}</span>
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

function Stat({ label, value, accent, href }: { label: string; value: number; accent?: "warn" | "ok"; href: string }) {
  const color = accent === "warn" ? "text-marigold" : accent === "ok" ? "text-verified" : "text-ink";
  return (
    <Link href={href} className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card hover:border-line-strong transition-colors block">
      <div className={`font-mono text-2xl font-semibold ${color}`}>{value}</div>
      <div className="eyebrow mt-1">{label}</div>
    </Link>
  );
}
