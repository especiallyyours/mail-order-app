import { createClient } from "@/lib/supabase/server";
import { CustomersTable } from "@/components/CustomersTable";
import { FilterBar } from "@/components/FilterBar";

export const dynamic = "force-dynamic";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; state?: string }>;
}) {
  const { q, state } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user!.id).single();
  const role = profile?.role ?? "uploader";
  const canDelete = role === "uploader" || role === "admin";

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
  let customers = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));

  const stateOptions = [...new Set(customers.map(c => c.state).filter(Boolean))]
    .sort()
    .map(s => ({ value: s, label: s }));

  if (state) customers = customers.filter(c => c.state === state);
  if (q && q.trim()) {
    const term = q.trim().toLowerCase();
    customers = customers.filter(c =>
      c.name.toLowerCase().includes(term) ||
      c.phone.toLowerCase().includes(term) ||
      c.email.toLowerCase().includes(term)
    );
  }

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <p className="eyebrow">Directory</p>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5 mb-6">Customers</h1>

      <FilterBar
        params={{ q, state }}
        searchPlaceholder="Search name, phone, email…"
        filters={[
          { key: "state", label: "State", options: stateOptions },
        ]}
      />

      <CustomersTable customers={customers} canDelete={canDelete} />
    </div>
  );
}
