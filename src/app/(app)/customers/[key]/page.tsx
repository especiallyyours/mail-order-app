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
    .from("mail_orders")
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

  const scans = customerOrders.filter((o) => o.file_path);
  const admin = createAdminClient();
  const scanUrls = new Map<string, string>();
  for (const o of scans) {
    const { data } = await admin.storage.from("scans").createSignedUrl(o.file_path!, 3600);
    if (data?.signedUrl) scanUrls.set(o.id, data.signedUrl);
  }

  const refundOrders = customerOrders.filter((o) => o.refund_status);
  const totalOrdered = customerOrders.reduce((s, o) => s + (o.mail_order_amount ?? 0), 0);

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <Link href="/customers" className="eyebrow hover:text-ink transition-colors">← Customers</Link>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-2 mb-8">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold">
            {first.customer_name || "Unnamed Customer"}
          </h1>
          <p className="text-sm text-ink-soft mt-1">
            {[first.phone, first.email].filter(Boolean).join(" · ") || "No contact info on file"}
          </p>
          {(first.address || first.city) && (
            <p className="text-sm text-ink-faint mt-0.5">
              {[first.address, first.city, first.state, first.zip].filter(Boolean).join(", ")}
            </p>
          )}
        </div>
        <div className="flex gap-3">
          <Stat label="Orders" value={customerOrders.length} />
          <Stat label="Total" value={money(totalOrdered)} />
        </div>
      </div>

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

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-2.5 shadow-card">
      <div className="font-mono text-lg font-semibold">{value}</div>
      <div className="eyebrow mt-0.5">{label}</div>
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
