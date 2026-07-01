"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { TrashIcon } from "@/components/shell/icons";
import { money, fmtDate } from "@/lib/format";

type Item = {
  id: string;
  item_number: string;
  item_name: string | null;
  size: string | null;
  color: string | null;
  last_price: number | null;
  updated_at: string;
};

export function ItemsTable({ items, canDelete }: { items: Item[]; canDelete: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAll() {
    setSelected(selected.size === items.length ? new Set() : new Set(items.map(i => i.id)));
  }
  function toggleOne(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  }

  async function doDelete() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/items", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: target }) });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Delete failed."); return; }
      setSelected(new Set());
      setTarget(null);
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {canDelete && selected.size > 0 && (
        <div className="flex items-center gap-3 mb-3 rounded-md border border-line-strong bg-surface px-3 py-2">
          <span className="text-sm">{selected.size} selected</span>
          <button
            onClick={() => setTarget([...selected])}
            className="inline-flex items-center gap-1.5 rounded-md bg-postal text-white px-3 py-1.5 text-xs font-medium hover:bg-postal/90 transition-colors"
          >
            <TrashIcon className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      )}
      {error && <p className="text-sm text-postal mb-3">{error}</p>}

      <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-paper/60">
              {canDelete && (
                <th className="px-4 py-3 w-8">
                  <input type="checkbox" checked={selected.size === items.length && items.length > 0} onChange={toggleAll} />
                </th>
              )}
              <Th>Item #</Th><Th>Name</Th><Th>Size</Th><Th>Color</Th>
              <Th right>Last Price</Th><Th>Updated</Th>
              {canDelete && <Th right>Action</Th>}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={canDelete ? 8 : 6} className="px-4 py-8 text-center text-ink-faint text-sm">
                No items match.
              </td></tr>
            ) : items.map((item) => (
              <tr
                key={item.id}
                onClick={() => router.push(`/items/${encodeURIComponent(item.item_number)}`)}
                className="border-b border-line last:border-0 hover:bg-paper/60 cursor-pointer transition-colors"
              >
                {canDelete && (
                  <Td onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={selected.has(item.id)} onChange={() => toggleOne(item.id)} />
                  </Td>
                )}
                <Td mono>{item.item_number}</Td>
                <Td>{item.item_name || "—"}</Td>
                <Td>{item.size || "—"}</Td>
                <Td>{item.color || "—"}</Td>
                <Td right mono>{money(item.last_price)}</Td>
                <Td>{fmtDate(item.updated_at)}</Td>
                {canDelete && (
                  <Td right onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => setTarget([item.id])} className="p-1.5 rounded-md text-ink-faint hover:text-postal hover:bg-postal-tint transition-colors" aria-label="Delete item">
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDeleteDialog
        open={target !== null}
        count={target?.length ?? 0}
        itemLabel="item"
        busy={busy}
        onCancel={() => setTarget(null)}
        onConfirm={doDelete}
      />
    </>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return <th className={`eyebrow px-4 py-3 font-normal text-left ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({ children, mono, right, onClick }: { children: React.ReactNode; mono?: boolean; right?: boolean; onClick?: (e: React.MouseEvent) => void }) {
  return <td onClick={onClick} className={`px-4 py-3 ${mono ? "font-mono" : ""} ${right ? "text-right" : ""}`}>{children}</td>;
}
