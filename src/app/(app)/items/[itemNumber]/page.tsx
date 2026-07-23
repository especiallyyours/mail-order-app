import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CustomerLink } from "@/components/CustomerLink";
import { money, fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ItemDetailPage({
  params,
}: {
  params: Promise<{ itemNumber: string }>;
}) {
  const { itemNumber: raw } = await params;
  const itemNumber = decodeURIComponent(raw);

  const supabase = await createClient();

  const { data: item } = await supabase
    .from("items").select("*").eq("item_number", itemNumber).single();

  if (!item) notFound();

  const { data: orderItems } = await supabase
    .from("order_items")
    .select("*, mail_orders!inner(id, form_no, customer_name, email, customer_id, created_at, order_status)")
    .eq("item_number", itemNumber)
    .order("position");

  const rows = (orderItems ?? []) as Array<{
    id: string;
    qty: number | null;
    unit_price: number | null;
    line_total: number | null;
    size: string | null;
    color: string | null;
    mail_orders: { id: string; form_no: string | null; customer_name: string | null; email: string | null; customer_id: string | null; created_at: string; order_status: string };
  }>;

  const totalQty = rows.reduce((s, r) => s + (r.qty ?? 0), 0);
  const totalRevenue = rows.reduce((s, r) => s + (r.line_total ?? (r.unit_price ?? 0) * (r.qty ?? 0)), 0);

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <Link href="/items" className="eyebrow hover:text-ink transition-colors">← Items</Link>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-2 mb-8">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold font-mono">
            {item.item_number}
          </h1>
          <p className="text-sm text-ink-soft mt-1">
            {item.item_name || "No name on file"}
            {(item.size || item.color) && ` · ${[item.size, item.color].filter(Boolean).join(" / ")}`}
          </p>
        </div>
        <div className="flex gap-3">
          <Stat label="Times Ordered" value={rows.length} />
          <Stat label="Total Qty" value={totalQty} />
          <Stat label="Revenue" value={money(totalRevenue)} />
        </div>
      </div>

      <h2 className="font-[family-name:var(--font-display)] font-semibold mb-3">Order History</h2>
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-8 text-center">
          <p className="text-sm text-ink-faint">This item hasn&rsquo;t appeared on any order yet.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-paper/60">
                <Th>Form No</Th><Th>Customer</Th><Th>Date</Th>
                <Th right>Qty</Th><Th right>Unit Price</Th><Th right>Line Total</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-paper/60">
                  <Td>
                    <Link href={`/orders/${r.mail_orders.id}`} className="font-mono hover:text-teal">
                      {r.mail_orders.form_no || "—"}
                    </Link>
                  </Td>
                  <Td>
                    <CustomerLink
                      name={r.mail_orders.customer_name}
                      email={r.mail_orders.email}
                      customerId={r.mail_orders.customer_id}
                      className="hover:text-teal"
                    />
                  </Td>
                  <Td mono>{fmtDate(r.mail_orders.created_at)}</Td>
                  <Td right mono>{r.qty ?? "—"}</Td>
                  <Td right mono>{money(r.unit_price)}</Td>
                  <Td right mono>{money(r.line_total ?? (r.unit_price ?? 0) * (r.qty ?? 0))}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`eyebrow px-4 py-3 font-normal text-left ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({ children, mono, right }: { children: React.ReactNode; mono?: boolean; right?: boolean }) {
  return <td className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>{children}</td>;
}
