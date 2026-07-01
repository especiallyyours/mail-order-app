"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { TrashIcon } from "@/components/shell/icons";

type Customer = {
  key: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  state: string;
  orders: string[];
};

export function CustomersTable({ customers, canDelete }: { customers: Customer[]; canDelete: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAll() {
    setSelected(selected.size === customers.length ? new Set() : new Set(customers.map(c => c.key)));
  }
  function toggleOne(key: string) {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key); else next.add(key);
    setSelected(next);
  }

  const targetOrderCount = target
    ? customers.filter(c => target.includes(c.key)).reduce((sum, c) => sum + c.orders.length, 0)
    : 0;

  async function doDelete() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/customers", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: target }) });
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
                  <input type="checkbox" checked={selected.size === customers.length && customers.length > 0} onChange={toggleAll} />
                </th>
              )}
              <Th>Name</Th><Th>Phone</Th><Th>Email</Th><Th>Location</Th><Th right>Orders</Th>
              {canDelete && <Th right>Action</Th>}
            </tr>
          </thead>
          <tbody>
            {customers.length === 0 ? (
              <tr><td colSpan={canDelete ? 7 : 5} className="px-4 py-8 text-center text-ink-faint text-sm">
                No customers match.
              </td></tr>
            ) : customers.map((c) => (
              <tr
                key={c.key}
                onClick={() => router.push(`/customers/${encodeURIComponent(c.key)}`)}
                className="border-b border-line last:border-0 hover:bg-paper/60 cursor-pointer transition-colors"
              >
                {canDelete && (
                  <Td onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={selected.has(c.key)} onChange={() => toggleOne(c.key)} />
                  </Td>
                )}
                <Td><span className="font-medium">{c.name}</span></Td>
                <Td mono>{c.phone}</Td>
                <Td>{c.email}</Td>
                <Td>{[c.city, c.state].filter(Boolean).join(", ") || "—"}</Td>
                <Td right>
                  <span className="font-mono text-teal">{c.orders.length} order{c.orders.length === 1 ? "" : "s"}</span>
                </Td>
                {canDelete && (
                  <Td right onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => setTarget([c.key])} className="p-1.5 rounded-md text-ink-faint hover:text-postal hover:bg-postal-tint transition-colors" aria-label="Delete customer">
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
        itemLabel="customer"
        cascadeWarning={`This permanently deletes all ${targetOrderCount} order(s) belonging to the selected customer(s), including scans, remarks, and CX history.`}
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
