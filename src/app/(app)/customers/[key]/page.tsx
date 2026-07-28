import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { EncashmentBadge, OrderBadge, RefundBadge } from "@/components/StatusBadge";
import { money, fmtDate, hasRole } from "@/lib/format";
import type { EncashmentStatus, OrderStatus, RefundStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  // A real customers.id (uuid) — not a derived string — so this page always
  // shows every order/document/finance record that belongs to this one real
  // person, regardless of which fields happened to be filled in on any
  // given order.
  const { key: customerId } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user!.id).single();
  const canUpload = hasRole(profile?.role, "uploader");

  const { data: customer } = await supabase
    .from("customers").select("*").eq("id", customerId).single();
  if (!customer) notFound();

  const { data: orders } = await supabase
    .from("mail_orders_view")
    .select("*")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });

  const customerOrders = orders ?? [];
  const orderIds = customerOrders.map((o) => o.id);

  const { data: cxLogs } = await supabase
    .from("cx_log")
    .select("*")
    .in("mail_order_id", orderIds)
    .order("created_at", { ascending: false });

  const { data: remarkRows } = await supabase
    .from("remarks")
    .select("*")
    .in("mail_order_id", orderIds)
    .order("created_at", { ascending: false });

  const orderFormNo = new Map(customerOrders.map((o) => [o.id, o.form_no]));

  const scans = customerOrders.filter((o) => o.file_path);
  const admin = createAdminClient();
  const scanUrls = new Map<string, string>();
  for (const o of scans) {
    const { data } = await admin.storage.from("scans").createSignedUrl(o.file_path!, 3600);
    if (data?.signedUrl) scanUrls.set(o.id, data.signedUrl);
  }

  const refundOrders = customerOrders.filter((o) => o.refund_status);
  const totalOrdered = customerOrders.reduce((s, o) => s + (o.mail_order_amount ?? 0), 0);

  // Items attached to this customer — aggregate order_items across all their orders.
  const { data: orderItemRows } = await supabase
    .from("order_items")
    .select("*")
    .in("mail_order_id", orderIds)
    .order("position");

  const itemMap = new Map<string, { item_number: string; item_name: string | null; size: string | null; color: string | null; qty: number; revenue: number }>();
  for (const oi of orderItemRows ?? []) {
    if (!oi.item_number) continue;
    const existing = itemMap.get(oi.item_number);
    const lineTotal = oi.line_total ?? (oi.unit_price ?? 0) * (oi.qty ?? 0);
    if (existing) {
      existing.qty += oi.qty ?? 0;
      existing.revenue += lineTotal;
    } else {
      itemMap.set(oi.item_number, {
        item_number: oi.item_number,
        item_name: oi.item_name,
        size: oi.size,
        color: oi.color,
        qty: oi.qty ?? 0,
        revenue: lineTotal,
      });
    }
  }
  const customerItems = [...itemMap.values()].sort((a, b) => b.revenue - a.revenue);

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <Link href="/customers" className="eyebrow text-teal hover:text-teal-hover transition-colors">
        ← Customers
      </Link>

      {/* Profile rail: fixed-width left column + flexible right column */}
      <div className="grid grid-cols-[320px_1fr] gap-[22px] mt-4 max-[900px]:grid-cols-1">
        {/* Left column */}
        <div className="space-y-6">
          <ProfileCard
            name={customer.customer_name}
            city={customer.city}
            state={customer.state}
            totalOrders={customerOrders.length}
            totalOrdered={totalOrdered}
            refundsCount={refundOrders.length}
          />

          <RailCard title="Contact & Address">
            <div className="divide-y divide-line">
              <DetailRow label="Phone" value={customer.phone} mono />
              <DetailRow label="Email" value={customer.email} />
              <DetailRow label="Address" value={customer.address} />
              <DetailRow label="City" value={customer.city} />
              <DetailRow label="State" value={customer.state} />
              <DetailRow label="Zip" value={customer.zip} mono />
            </div>
          </RailCard>

          <RailCard title="Finance">
            {refundOrders.length === 0 ? (
              <Empty text="No refunds on record." />
            ) : (
              <div className="divide-y divide-line">
                {refundOrders.map((o) => (
                  <div key={o.id} className="px-4 py-3">
                    <div className="flex items-center justify-between">
                      <Link href={`/orders/${o.id}`} className="font-mono text-sm hover:text-teal">
                        {o.form_no || "—"}
                      </Link>
                      <RefundBadge status={o.refund_status as RefundStatus} />
                    </div>
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-xs text-ink-soft">{fmtDate(o.refund_reaching_on)}</span>
                      <span className="font-mono text-sm font-medium">{money(o.refund_amount)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </RailCard>
        </div>

        {/* Right column — record tables */}
        <div className="space-y-6">
          <RecordTable
            title="Orders"
            action={canUpload && (
              <AddButton href={`/orders/new?customerId=${customer.id}`} label="Add order" />
            )}
            emptyText="No orders on record."
            columns={[
              { key: "form", label: "Form No" },
              { key: "date", label: "Date", mono: true },
              { key: "amount", label: "Amount", align: "right", mono: true },
              { key: "enc", label: "Encashment" },
              { key: "status", label: "Order Status" },
            ]}
            rows={customerOrders.map((o) => ({
              form: (
                <Link href={`/orders/${o.id}`} className="font-mono hover:text-teal">
                  {o.form_no || "—"}
                </Link>
              ),
              date: fmtDate(o.date_received || o.created_at),
              amount: money(o.mail_order_amount),
              enc: <EncashmentBadge status={o.encashment_status as EncashmentStatus} />,
              status: <OrderBadge status={o.order_status as OrderStatus} />,
            }))}
          />

          <RecordTable
            title="Items"
            emptyText="No items on record for this customer."
            columns={[
              { key: "num", label: "Item #" },
              { key: "name", label: "Name" },
              { key: "size", label: "Size" },
              { key: "color", label: "Color" },
              { key: "qty", label: "Qty", align: "right", mono: true },
              { key: "revenue", label: "Revenue", align: "right", mono: true },
            ]}
            rows={customerItems.map((it) => ({
              num: (
                <Link href={`/items/${encodeURIComponent(it.item_number)}`} className="font-mono hover:text-teal">
                  {it.item_number}
                </Link>
              ),
              name: it.item_name || "—",
              size: it.size || "—",
              color: it.color || "—",
              qty: it.qty,
              revenue: money(it.revenue),
            }))}
          />

          <RecordTable
            title="Documents"
            action={canUpload && (
              <AddButton href={`/orders/new?customerId=${customer.id}`} label="Add document" />
            )}
            emptyText="No scans on file for this customer."
            columns={[
              { key: "file", label: "File" },
              { key: "order", label: "Order" },
              { key: "date", label: "Date", mono: true },
              { key: "action", label: "Action", align: "right" },
            ]}
            rows={scans.map((o) => ({
              file: o.original_filename || "scan",
              order: (
                <Link href={`/orders/${o.id}`} className="font-mono hover:text-teal">
                  {o.form_no || "—"}
                </Link>
              ),
              date: fmtDate(o.created_at),
              action: scanUrls.get(o.id) ? (
                <a
                  href={scanUrls.get(o.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-teal text-xs font-semibold hover:underline"
                >
                  View →
                </a>
              ) : (
                "—"
              ),
            }))}
          />
        </div>
      </div>

      {/* CX History and Remarks span full width below the rail */}
      <div className="mt-8 space-y-8">
        <Section title="CX History">
          {(cxLogs ?? []).length === 0 ? (
            <Empty text="No customer service contact on record." />
          ) : (
            <div className="rounded-xl border border-line bg-surface shadow-card divide-y divide-line">
              {(cxLogs ?? []).map((log) => (
                <div key={log.id} className="px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{log.status.replace(/_/g, " ")}</span>
                    <span className="eyebrow">
                      {fmtDate(log.created_at)} · {log.cx_user_name}
                    </span>
                  </div>
                  {log.notes && <p className="text-sm text-ink-soft mt-1">{log.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="Remarks">
          {(remarkRows ?? []).length === 0 ? (
            <Empty text="No remarks on record for this customer." />
          ) : (
            <div className="rounded-xl border border-line bg-surface shadow-card divide-y divide-line">
              {(remarkRows ?? []).map((r) => (
                <div key={r.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium">{r.user_name}</span>
                    <span className="eyebrow shrink-0">
                      {fmtDate(r.created_at)}
                      {orderFormNo.get(r.mail_order_id) && (
                        <>
                          {" · "}
                          <Link href={`/orders/${r.mail_order_id}`} className="hover:text-teal">
                            {orderFormNo.get(r.mail_order_id)}
                          </Link>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-sm text-ink-soft mt-1">{r.content}</p>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}

function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

function ProfileCard({
  name,
  city,
  state,
  totalOrders,
  totalOrdered,
  refundsCount,
}: {
  name: string | null;
  city: string | null;
  state: string | null;
  totalOrders: number;
  totalOrdered: number;
  refundsCount: number;
}) {
  const locality = [city, state].filter(Boolean).join(", ");
  return (
    <div className="rounded-xl border border-line bg-surface shadow-card p-5">
      <div className="flex items-center gap-3">
        <div
          className="w-14 h-14 shrink-0 rounded-full flex items-center justify-center text-surface font-[family-name:var(--font-display)] font-semibold text-lg"
          style={{ background: "linear-gradient(135deg, var(--teal), var(--ink-soft))" }}
        >
          {initials(name)}
        </div>
        <div className="min-w-0">
          <h1 className="font-[family-name:var(--font-display)] text-xl font-semibold truncate">
            {name || "Unnamed Customer"}
          </h1>
          {locality && <p className="text-sm text-ink-soft truncate">{locality}</p>}
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-line border-t border-line mt-4 pt-4">
        <StatCell label="Orders" value={String(totalOrders)} />
        <StatCell label="Total Ordered" value={money(totalOrdered)} />
        <StatCell label="Refunds" value={String(refundsCount)} />
      </div>
    </div>
  );
}

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-1.5 text-center first:pl-0 last:pr-0 min-w-0">
      <div className="font-mono text-[0.8125rem] sm:text-sm font-semibold">{value}</div>
      <div className="eyebrow mt-0.5">{label}</div>
    </div>
  );
}

function RailCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface shadow-card overflow-hidden">
      <div className="px-4 py-3 border-b border-line bg-paper/60">
        <h2 className="font-[family-name:var(--font-display)] font-semibold text-sm">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function AddButton({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-teal text-surface text-sm font-semibold leading-none hover:bg-teal-hover transition-colors"
    >
      +
    </Link>
  );
}

type Column = { key: string; label: string; align?: "right"; mono?: boolean };

function RecordTable({
  title,
  columns,
  rows,
  emptyText,
  action,
}: {
  title: string;
  columns: Column[];
  rows: Record<string, React.ReactNode>[];
  emptyText: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface shadow-card overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-line bg-paper/60">
        <h2 className="font-[family-name:var(--font-display)] font-semibold text-sm">{title}</h2>
        <span className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full bg-line font-mono text-[0.6875rem] text-ink-soft">
          {rows.length}
        </span>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {rows.length === 0 ? (
        <Empty text={emptyText} bare />
      ) : (
        <table className="w-full text-sm rail-table">
          <thead>
            <tr className="border-b border-line">
              {columns.map((c) => (
                <Th key={c.key} right={c.align === "right"}>
                  {c.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-b border-line last:border-0 hover:bg-paper/60">
                {columns.map((c) => (
                  <Td key={c.key} label={c.label} right={c.align === "right"} mono={c.mono}>
                    {row[c.key]}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3">{title}</h2>
      {children}
    </div>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3">
      <span className="text-sm text-ink-soft shrink-0">{label}</span>
      <span className={`text-sm font-medium text-right break-all min-w-0 ${mono ? "font-mono" : ""}`}>{value || "—"}</span>
    </div>
  );
}

function Empty({ text, bare }: { text: string; bare?: boolean }) {
  if (bare) {
    return (
      <div className="p-6 text-center">
        <p className="text-sm text-ink-faint">{text}</p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-dashed border-line-strong bg-surface p-6 text-center">
      <p className="text-sm text-ink-faint">{text}</p>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`eyebrow px-4 py-3 font-normal text-left ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({
  children,
  label,
  mono,
  right,
}: {
  children: React.ReactNode;
  label: string;
  mono?: boolean;
  right?: boolean;
}) {
  return (
    <td data-label={label} className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>
      {children}
    </td>
  );
}
