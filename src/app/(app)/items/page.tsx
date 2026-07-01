import { createClient } from "@/lib/supabase/server";
import { AddItemForm } from "./AddItemForm";
import { ItemsTable } from "@/components/ItemsTable";
import { FilterBar } from "@/components/FilterBar";
import { Pagination } from "@/components/Pagination";
import { PAGE_SIZE } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; size?: string; color?: string; page?: string }>;
}) {
  const { q, size, color, page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const role = profile?.role ?? "uploader";
  const canEdit = role === "uploader" || role === "admin";

  // Distinct filter options — a separate, unfiltered, bounded query so the
  // dropdowns don't shrink to whatever happens to be on the current page.
  const { data: optionRows } = await supabase.from("items").select("size, color").limit(1000);
  const sizeOptions = [...new Set((optionRows ?? []).map(i => i.size).filter(Boolean))].sort().map(s => ({ value: s as string, label: s as string }));
  const colorOptions = [...new Set((optionRows ?? []).map(i => i.color).filter(Boolean))].sort().map(c => ({ value: c as string, label: c as string }));

  let query = supabase.from("items").select("*", { count: "exact" }).order("item_number");
  if (size) query = query.eq("size", size);
  if (color) query = query.eq("color", color);
  if (q && q.trim()) {
    const term = q.trim();
    query = query.or(`item_number.ilike.%${term}%,item_name.ilike.%${term}%`);
  }
  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const { data: itemRows, count } = await query;
  const items = itemRows ?? [];
  const total = count ?? 0;

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <p className="eyebrow">Catalog</p>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5 mb-6">Items</h1>

      {canEdit && (
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card mb-6">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Add / Update Item</h2>
          <AddItemForm />
        </div>
      )}

      <FilterBar
        params={{ q, size, color }}
        searchPlaceholder="Search item number, name…"
        filters={[
          { key: "size", label: "Size", options: sizeOptions },
          { key: "color", label: "Color", options: colorOptions },
        ]}
      />

      <ItemsTable items={items} canDelete={canEdit} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={{ q, size, color }} />
    </div>
  );
}
