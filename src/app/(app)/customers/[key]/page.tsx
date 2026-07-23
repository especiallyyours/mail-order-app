import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { EncashmentBadge, OrderBadge, RefundBadge } from "@/components/StatusBadge";
import { money, fmtDate } from "@/lib/format";
import type { EncashmentStatus, OrderStatus, RefundStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key: rawKey } = await params;
  const key = decodeURIComponent(rawKey).toLowerCase();

  const supabase = await createClient();
  const { data: orders } = await supabase
    .from("mail_orders_view")
    .select("*")
    .order("created_at", { ascending: false });

  const customerOrders = (orders ?? []).filter(
    (o) => (o.email || o.customer_name || o.id).toLowerCase() === key
  );

  if (customerOrders.length === 0) notFound();

  const first = customerOrders[0];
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
      <Link href="/customers" className="eyebrow hover:text-ink transition-colors">← Customers</Link>

      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-2 mb-6">
        {first.customer_name || "Unnamed Customer"}
      </h1>

      {/* Customer Details */}
      <Section title="Customer Details">
        <div className="rounded-xl border border-line bg-surface shadow-card divide-y divide-line">
          <DetailRow label="Phone" value={first.phone} mono />
          <DetailRow label="Email" value={first.email} />
          <DetailRow label="Address" value={first.address} />
          <DetailRow label="City" value={first.city} />
          <DetailRow label="State" value={first.state} />
          <DetailRow label="Zip" value={first.zip} mono />
          <DetailRow label="Total Orders" value={String(customerOrders.length)} mono />
          <DetailRow label="Total Ordered Amount" value={money(totalOrdered)} mono />
        </div>
      </Section>

      {/* Orders */}
      <Section title="Orders">
        <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-paper/60">
                <Th>Form No</Th><Th>Date</Th><Th right>Amount</Th><Th>Encashment</Th><Th>Order</Th>
              </tr>
            </thead>
            <tbody>
              {customerOrders.map((o) => (
                <tr key={o.id} className="border-b border-line last:border-0 hover:bg-paper/60">
                  <Td><Link href={`/orders/${o.id}`} className="font-mono hover:text-teal">{o.form_no || "—"}</Link></Td>
                  <Td mono>{fmtDate(o.date_received || o.created_at)}</Td>
                  <Td right mono>{money(o.mail_order_amount)}</Td>
                  <Td><EncashmentBadge status={o.encashment_status as EncashmentStatus} /></Td>
                  <Td><OrderBadge status={o.order_status as OrderStatus} /></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* Items */}
      <Section title="Items">
        {customerItems.length === 0 ? (
          <Empty text="No items on record for this customer." />
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/60">
                  <Th>Item #</Th><Th>Name</Th><Th>Size</Th><Th>Color</Th><Th right>Qty</Th><Th right>Revenue</Th>
                </tr>
              </thead>
              <tbody>
                {customerItems.map((it) => (
                  <tr key={it.item_number} className="border-b border-line last:border-0 hover:bg-paper/60">
                    <Td>
                      <Link href={`/items/${encodeURIComponent(it.item_number)}`} className="font-mono hover:text-teal">
                        {it.item_number}
                      </Link>
                    </Td>
                    <Td>{it.item_name || "—"}</Td>
                    <Td>{it.size || "—"}</Td>
                    <Td>{it.color || "—"}</Td>
                    <Td right mono>{it.qty}</Td>
                    <Td right mono>{money(it.revenue)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Documents */}
      <Section title="Documents">
        {scans.length === 0 ? (
          <Empty text="No scans on file for this customer." />
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/60">
                  <Th>File</Th><Th>Order</Th><Th>Date</Th><Th right>Action</Th>
                </tr>
              </thead>
              <tbody>
                {scans.map((o) => (
                  <tr key={o.id} className="border-b border-line last:border-0 hover:bg-paper/60">
                    <Td>{o.original_filename || "scan"}</Td>
                    <Td><Link href={`/orders/${o.id}`} className="font-mono hover:text-teal">{o.form_no || "—"}</Link></Td>
                    <Td mono>{fmtDate(o.created_at)}</Td>
                    <Td right>
                      {scanUrls.get(o.id) ? (
                        <a href={scanUrls.get(o.id)} target="_blank" rel="noreferrer" className="text-teal text-xs font-medium hover:underline">View</a>
                      ) : "—"}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Finance / Refunds */}
      <Section title="Finance">
        {refundOrders.length === 0 ? (
          <Empty text="No refunds on record." />
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/60">
                  <Th>Form No</Th><Th right>Refund Amt</Th><Th>Status</Th><Th>Reaching On</Th>
                </tr>
              </thead>
              <tbody>
                {refundOrders.map((o) => (
                  <tr key={o.id} className="border-b border-line last:border-0 hover:bg-paper/60">
                    <Td><Link href={`/orders/${o.id}`} className="font-mono hover:text-teal">{o.form_no || "—"}</Link></Td>
                    <Td right mono>{money(o.refund_amount)}</Td>
                    <Td><RefundBadge status={o.refund_status as RefundStatus} /></Td>
                    <Td mono>{fmtDate(o.refund_reaching_on)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* CX History */}
      <Section title="CX History">
        {(cxLogs ?? []).length === 0 ? (
          <Empty text="No customer service contact on record." />
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card divide-y divide-line">
            {(cxLogs ?? []).map((log) => (
              <div key={log.id} className="px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{log.status.replace(/_/g, " ")}</span>
                  <span className="eyebrow">{fmtDate(log.created_at)} · {log.cx_user_name}</span>
                </div>
                {log.notes && <p className="text-sm text-ink-soft mt-1">{log.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* Remarks — every remark left on any of this customer's orders */}
      <Section title="Remarks">
        {(remarkRows ?? []).length === 0 ? (
          <Empty text="No remarks on record for this customer." />
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card divide-y divide-line">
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
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3">{title}</h2>
      {children}
    </div>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between px-4 py-3">
      <span className="text-sm text-ink-soft">{label}</span>
      <span className={`text-sm font-medium ${mono ? "font-mono" : ""}`}>{value || "—"}</span>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong bg-surface p-6 text-center">
      <p className="text-sm text-ink-faint">{text}</p>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`eyebrow px-4 py-3 font-normal text-left ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({ children, mono, right }: { children: React.ReactNode; mono?: boolean; right?: boolean }) {
  return <td className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>{children}</td>;
}
