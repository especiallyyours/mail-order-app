import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const supabase = await createClient();

  // Build customers from mail_orders (distinct by name+email)
  const { data: orders } = await supabase
    .from("mail_orders")
    .select("id, customer_name, phone, email, address, city, state, zip, created_at")
    .order("customer_name");

  // Group by email or name
  const map = new Map<string, { key: string; name: string; phone: string; email: string; address: string; city: string; state: string; zip: string; orders: string[] }>();
  for (const o of orders ?? []) {
    const key = (o.email || o.customer_name || o.id).toLowerCase();
    if (!map.has(key)) {
      map.set(key, { key, name: o.customer_name ?? "—", phone: o.phone ?? "—", email: o.email ?? "—", address: o.address ?? "", city: o.city ?? "", state: o.state ?? "", zip: o.zip ?? "", orders: [] });
    }
    map.get(key)!.orders.push(o.id);
  }
  const customers = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-4xl px-5 py-6">
      <p className="eyebrow">Directory</p>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5 mb-6">Customers</h1>

      <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-paper/60">
              <Th>Name</Th><Th>Phone</Th><Th>Email</Th><Th>Location</Th><Th right>Orders</Th>
            </tr>
          </thead>
          <tbody>
            {customers.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-faint text-sm">
                No customers yet.
              </td></tr>
            ) : customers.map((c, i) => (
              <tr key={i} className="border-b border-line last:border-0 hover:bg-paper/60">
                <Td>
                  <Link href={`/customers/${encodeURIComponent(c.key)}`} className="font-medium hover:text-teal transition-colors">
                    {c.name}
                  </Link>
                </Td>
                <Td mono>{c.phone}</Td>
                <Td>{c.email}</Td>
                <Td>{[c.city, c.state].filter(Boolean).join(", ") || "—"}</Td>
                <Td right>
                  <Link href={`/customers/${encodeURIComponent(c.key)}`} className="font-mono text-teal hover:underline">
                    {c.orders.length} order{c.orders.length === 1 ? "" : "s"}
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`eyebrow px-4 py-3 font-normal text-left ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({ children, mono, right }: { children: React.ReactNode; mono?: boolean; right?: boolean }) {
  return <td className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>{children}</td>;
}
