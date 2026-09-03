import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { EncashmentBadge, RefundBadge } from "@/components/StatusBadge";
import { CustomerLink } from "@/components/CustomerLink";
import { RefundsTrend } from "@/components/RefundsTrend";
import { money, fmtDate, daysUntil } from "@/lib/format";
import type { EncashmentStatus, RefundStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const supabase = await createClient();

  const { data: queue } = await supabase
    .from("mail_orders_view")
    .select("id, form_no, customer_name, email, customer_id, payment_method, mail_order_amount, encashment_status, date_deposited, date_encashed, created_at")
    .in("encashment_status", ["pending"])
    .order("created_at", { ascending: false });

  const { data: refunds } = await supabase
    .from("mail_orders")
    .select("id, form_no, customer_name, email, customer_id, refund_amount, refund_status, refund_confirmation, date_refund_issued, refund_reaching_on")
    .not("refund_status", "is", null)
    .order("refund_reaching_on", { ascending: true, nullsFirst: false });

  const queueRows = queue ?? [];
  const refundRows = refunds ?? [];

  const totalAwaiting = queueRows.reduce((sum, r) => sum + (r.mail_order_amount ?? 0), 0);
  const totalRefundDue = refundRows
    .filter((r) => r.refund_status === "pending" || r.refund_status === "issued")
    .reduce((sum, r) => sum + (r.refund_amount ?? 0), 0);

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <p className="eyebrow">Money</p>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5 mb-6">Finance</h1>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-8">
        <Stat label="Awaiting Cheque Deposit" value={queueRows.length} />
        <Stat label="Amount In Queue" value={money(totalAwaiting)} mono />
        <Stat label="Refunds Outstanding" value={money(totalRefundDue)} mono accent="warn" />
      </div>

      <section className="mb-10">
        <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3">Cheque Deposit Queue</h2>
        {queueRows.length === 0 ? (
          <Empty text="Nothing awaiting deposit or encashment." />
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/60">
                  <Th>Form No</Th><Th>Customer</Th><Th>Payment</Th>
                  <Th right>Amount</Th><Th>Deposited</Th><Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {queueRows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60 transition-colors">
                    <Td><Link href={`/orders/${r.id}`} className="font-mono hover:text-teal">{r.form_no || "—"}</Link></Td>
                    <Td><CustomerLink name={r.customer_name} email={r.email} customerId={r.customer_id} /></Td>
                    <Td>
                      <span className="eyebrow">
                        {r.payment_method === "credit_card" ? "Card" : r.payment_method === "money_order" ? "MO" : r.payment_method === "cheque" ? "Cheque" : "—"}
                      </span>
                    </Td>
                    <Td right mono>{money(r.mail_order_amount)}</Td>
                    <Td mono>{fmtDate(r.date_deposited)}</Td>
                    <Td><EncashmentBadge status={r.encashment_status as EncashmentStatus} /></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3">Refunds</h2>
        {refundRows.length > 0 && <RefundsTrend refunds={refundRows} />}
        {refundRows.length === 0 ? (
          <Empty text="No refunds in progress." />
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/60">
                  <Th>Form No</Th><Th>Customer</Th><Th right>Refund Amt</Th>
                  <Th>Issued</Th><Th>Reaching On</Th><Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {refundRows.map((r) => {
                  const expiry = daysUntil(r.refund_reaching_on);
                  const isExpiring = expiry !== null && expiry <= 30 && expiry >= 0;
                  return (
                    <tr key={r.id} className={`border-b border-line last:border-0 hover:bg-paper/60 transition-colors ${isExpiring ? "bg-postal-tint/30" : ""}`}>
                      <Td><Link href={`/orders/${r.id}`} className="font-mono hover:text-teal">{r.form_no || "—"}</Link></Td>
                      <Td><CustomerLink name={r.customer_name} email={r.email} customerId={r.customer_id} /></Td>
                      <Td right mono>{money(r.refund_amount)}</Td>
                      <Td mono>{fmtDate(r.date_refund_issued)}</Td>
                      <Td className={isExpiring ? "text-postal font-medium" : undefined} mono>
                        {fmtDate(r.refund_reaching_on)}{isExpiring ? ` (${expiry}d)` : ""}
                      </Td>
                      <Td><RefundBadge status={r.refund_status as RefundStatus} /></Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, mono, accent }: { label: string; value: number | string; mono?: boolean; accent?: "warn" }) {
  const color = accent === "warn" ? "text-marigold" : "text-ink";
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
      <div className={`${mono ? "font-mono" : ""} text-2xl font-semibold ${color}`}>{value}</div>
      <div className="eyebrow mt-1">{label}</div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong bg-surface p-8 text-center">
      <p className="text-sm text-ink-faint">{text}</p>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`eyebrow px-4 py-3 font-normal text-left ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({ children, mono, right, className }: { children: React.ReactNode; mono?: boolean; right?: boolean; className?: string }) {
  return <td className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""} ${className ?? ""}`}>{children}</td>;
}
