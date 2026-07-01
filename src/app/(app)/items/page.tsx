import { createClient } from "@/lib/supabase/server";
import { AddItemForm } from "./AddItemForm";
import { ItemsTable } from "@/components/ItemsTable";
import { FilterBar } from "@/components/FilterBar";

export const dynamic = "force-dynamic";

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; size?: string; color?: string }>;
}) {
  const { q, size, color } = await searchParams;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const role = profile?.role ?? "uploader";
  const canEdit = role === "uploader" || role === "admin";

  const { data: allItems } = await supabase
    .from("items").select("*").order("item_number").limit(500);

  let items = allItems ?? [];

  const sizeOptions = [...new Set(items.map(i => i.size).filter(Boolean))].sort().map(s => ({ value: s, label: s }));
  const colorOptions = [...new Set(items.map(i => i.color).filter(Boolean))].sort().map(c => ({ value: c, label: c }));

  if (size) items = items.filter(i => i.size === size);
  if (color) items = items.filter(i => i.color === color);
  if (q && q.trim()) {
    const term = q.trim().toLowerCase();
    items = items.filter(i =>
      i.item_number.toLowerCase().includes(term) ||
      (i.item_name ?? "").toLowerCase().includes(term)
    );
  }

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
    </div>
  );
}
