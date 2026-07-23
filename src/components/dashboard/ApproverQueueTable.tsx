"use client";

import { useRouter } from "next/navigation";
import { CustomerLink } from "@/components/CustomerLink";
import { money, fmtDate } from "@/lib/format";

type Row = {
  id: string;
  form_no: string | null;
  customer_name: string | null;
  email: string | null;
  customer_id: string | null;
  payment_method: string | null;
  mail_order_amount: number | null;
  created_at: string;
};

export function ApproverQueueTable({ rows }: { rows: Row[] }) {
  const router = useRouter();

  return (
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
          {rows.map(r => (
            <tr
              key={r.id}
              onClick={() => router.push(`/orders/${r.id}`)}
              className="border-b border-line last:border-0 hover:bg-paper/60 transition-colors cursor-pointer"
            >
              <td className="px-4 py-3 font-mono">{r.form_no || "—"}</td>
              <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                <CustomerLink name={r.customer_name} email={r.email} customerId={r.customer_id} />
              </td>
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
  );
}
