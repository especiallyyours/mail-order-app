import { createClient } from "@/lib/supabase/server";
import { CustomersTable } from "@/components/CustomersTable";
import { FilterBar } from "@/components/FilterBar";
import { Pagination } from "@/components/Pagination";
import { PAGE_SIZE } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; state?: string; page?: string }>;
}) {
  const { q, state, page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user!.id).single();
  const role = profile?.role ?? "uploader";
  const canDelete = role === "uploader" || role === "admin";

  // Distinct state options — a separate, unfiltered query over the (already
  // deduped-per-customer) view so the dropdown doesn't shrink to the current page.
  const { data: stateRows } = await supabase.from("customer_directory").select("state").limit(2000);
  const stateOptions = [...new Set((stateRows ?? []).map(r => r.state).filter(Boolean))]
    .sort()
    .map(s => ({ value: s as string, label: s as string }));

  let query = supabase.from("customer_directory").select("*", { count: "exact" }).order("name");
  if (state) query = query.eq("state", state);
  if (q && q.trim()) {
    const term = q.trim();
    query = query.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  }
  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const { data: customerRows, count } = await query;
  const customers = (customerRows ?? []).map(c => ({
    key: c.key,
    name: c.name ?? "—",
    phone: c.phone ?? "—",
    email: c.email ?? "—",
    city: c.city ?? "",
    state: c.state ?? "",
    order_count: c.order_count as number,
  }));
  const total = count ?? 0;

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
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={{ q, state }} />
    </div>
  );
}
