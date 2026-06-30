import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { EncashmentBadge, OrderBadge } from "@/components/StatusBadge";
import { ImportButton } from "@/components/ImportButton";
import { money, fmtDate, daysUntil } from "@/lib/format";
import type { EncashmentStatus, OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user!.id).single();
  const role = profile?.role ?? "uploader";

  let query = supabase
    .from("mail_orders")
    .select("id, form_no, date_received, customer_name, phone, payment_method, mail_order_amount, encashment_status, order_status, refund_reaching_on, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  if (q && q.trim()) {
    const term = q.trim();
    query = query.or(
      `form_no.ilike.%${term}%,customer_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`
    );
  }

  const { data: orders } = await query;
  const rows = orders ?? [];
  const canUpload = role === "uploader" || role === "admin";

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <p className="eyebrow">Mail Orders</p>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5">Orders</h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canUpload && (
            <>
              <Link
                href="/orders/new"
                className="rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors"
              >
                + New Order
              </Link>
              <ImportButton />
            </>
          )}
          <a
            href="/api/export"
            className="rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-paper transition-colors"
          >
            Export CSV
          </a>
        </div>
      </div>

      {q && (
        <p className="text-sm text-ink-soft mb-4">
          {rows.length} result{rows.length === 1 ? "" : "s"} for <span className="font-medium text-ink">&ldquo;{q}&rdquo;</span>{" "}
          <Link href="/orders" className="text-teal hover:underline">Clear</Link>
        </p>
      )}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-12 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-semibold">
            {q ? "No matching orders" : "No orders yet"}
          </p>
          <p className="text-sm text-ink-soft mt-1">
            {q ? "Try a different search term." : "Upload a scan or import an Excel file to get started."}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/60">
                  <Th>Form No</Th>
                  <Th>Date Received</Th>
                  <Th>Customer</Th>
                  <Th>Payment</Th>
                  <Th right>Amount</Th>
                  <Th>Encashment</Th>
                  <Th>Order</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const expiry = daysUntil(r.refund_reaching_on);
                  const isExpiring = expiry !== null && expiry <= 30 && expiry >= 0;
                  return (
                    <tr
                      key={r.id}
                      className={`border-b border-line last:border-0 hover:bg-paper/60 transition-colors ${isExpiring ? "bg-postal-tint/30" : ""}`}
                    >
                      <Td>
                        <Link href={`/orders/${r.id}`} className="font-mono hover:text-teal transition-colors">
                          {r.form_no || <span className="text-ink-faint">—</span>}
                        </Link>
                      </Td>
                      <Td mono>{fmtDate(r.date_received)}</Td>
                      <Td>
                        <Link href={`/orders/${r.id}`} className="font-medium hover:text-teal transition-colors">
                          {r.customer_name || <span className="text-ink-faint italic">Unnamed</span>}
                        </Link>
                      </Td>
                      <Td>
                        <span className="eyebrow">
                          {r.payment_method === "credit_card" ? "Card"
                            : r.payment_method === "money_order" ? "MO"
                            : r.payment_method === "cheque" ? "Cheque"
                            : "—"}
                        </span>
                      </Td>
                      <Td right mono>{money(r.mail_order_amount)}</Td>
                      <Td><EncashmentBadge status={r.encashment_status as EncashmentStatus} /></Td>
                      <Td><OrderBadge status={r.order_status as OrderStatus} /></Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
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
