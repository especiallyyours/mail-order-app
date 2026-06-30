import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { money, fmtDate } from "@/lib/format";
import { AddItemForm } from "./AddItemForm";

export const dynamic = "force-dynamic";

export default async function ItemsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const role = profile?.role ?? "uploader";
  const canEdit = role === "uploader" || role === "admin";

  const { data: items } = await supabase
    .from("items").select("*").order("item_number").limit(500);

  return (
    <div className="mx-auto max-w-4xl px-5 py-8">
      <p className="eyebrow">Catalog</p>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5 mb-6">Items</h1>

      {canEdit && (
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card mb-6">
          <h2 className="font-[family-name:var(--font-display)] font-semibold mb-4">Add / Update Item</h2>
          <AddItemForm />
        </div>
      )}

      <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-paper/60">
              <Th>Item #</Th><Th>Name</Th><Th>Size</Th><Th>Color</Th>
              <Th right>Last Price</Th><Th>Updated</Th>
            </tr>
          </thead>
          <tbody>
            {(items ?? []).length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-faint text-sm">
                No items yet. They are added automatically as you enter mail orders.
              </td></tr>
            ) : (items ?? []).map((item) => (
              <tr key={item.id} className="border-b border-line last:border-0 hover:bg-paper/60">
                <Td mono>
                  <Link href={`/items/${encodeURIComponent(item.item_number)}`} className="hover:text-teal transition-colors">
                    {item.item_number}
                  </Link>
                </Td>
                <Td>{item.item_name || "—"}</Td>
                <Td>{item.size || "—"}</Td>
                <Td>{item.color || "—"}</Td>
                <Td right mono>{money(item.last_price)}</Td>
                <Td>{fmtDate(item.updated_at)}</Td>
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
