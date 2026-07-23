"use client";

import { useRouter } from "next/navigation";
import { EncashmentBadge, OrderBadge } from "@/components/StatusBadge";
import { CustomerLink } from "@/components/CustomerLink";
import { money, fmtDate } from "@/lib/format";
import type { EncashmentStatus, OrderStatus } from "@/lib/types";

type Row = {
  id: string;
  customer_name: string | null;
  email: string | null;
  customer_id: string | null;
  date_received: string | null;
  mail_order_amount: number | null;
  encashment_status: EncashmentStatus;
  order_status: OrderStatus;
};

export function RecentOrdersTable({ rows }: { rows: Row[] }) {
  const router = useRouter();

  return (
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
            {rows.map((r) => (
              <tr
                key={r.id}
                onClick={() => router.push(`/orders/${r.id}`)}
                className="border-b border-line last:border-0 hover:bg-paper/60 transition-colors cursor-pointer"
              >
                <Td onClick={(e) => e.stopPropagation()}>
                  <CustomerLink name={r.customer_name} email={r.email} customerId={r.customer_id} />
                </Td>
                <Td mono>{fmtDate(r.date_received)}</Td>
                <Td right mono>{money(r.mail_order_amount)}</Td>
                <Td><EncashmentBadge status={r.encashment_status} /></Td>
                <Td><OrderBadge status={r.order_status} /></Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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

function Td({ children, mono, right, onClick }: { children: React.ReactNode; mono?: boolean; right?: boolean; onClick?: (e: React.MouseEvent) => void }) {
  return (
    <td onClick={onClick} className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>
      {children}
    </td>
  );
}
