"use client";

import { useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { EncashmentBadge, OrderBadge, ExtractionBadge, DuplicateFormNoBadge } from "@/components/StatusBadge";
import { OrderProgressBadge } from "@/components/OrderProgress";
import { CustomerLink } from "@/components/CustomerLink";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { TrashIcon } from "@/components/shell/icons";
import { money, fmtDate, daysUntil } from "@/lib/format";
import type { EncashmentStatus, OrderStatus, ExtractionStatus } from "@/lib/types";
import type { OrderProgress } from "@/lib/orderProgress";

type Row = {
  id: string;
  form_no: string | null;
  date_received: string | null;
  customer_name: string | null;
  email: string | null;
  customer_id: string | null;
  payment_method: string | null;
  mail_order_amount: number | null;
  encashment_status: EncashmentStatus;
  order_status: OrderStatus;
  extraction_status: ExtractionStatus;
  assignee_id: string | null;
  refund_reaching_on: string | null;
  placed_date: string | null;
  progress: OrderProgress;
  isDuplicateFormNo: boolean;
};

type Teammate = { id: string; full_name: string | null; email: string | null };

export function OrdersTable({
  rows: initialRows, canDelete, teammates,
}: { rows: Row[]; canDelete: boolean; teammates: Teammate[] }) {
  const assigneeName = (id: string | null) => {
    if (!id) return null;
    const t = teammates.find(t => t.id === id);
    return t?.full_name || t?.email || "Someone";
  };
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Local copy so a delete removes the row instantly instead of waiting on
  // router.refresh() to re-run the whole page's server queries. Re-synced
  // whenever the server sends new rows (pagination, filters, that refresh).
  const [rows, setRows] = useState(initialRows);
  const [prevInitialRows, setPrevInitialRows] = useState(initialRows);
  if (initialRows !== prevInitialRows) {
    setPrevInitialRows(initialRows);
    setRows(initialRows);
  }
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [retrying, setRetrying] = useState<Set<string>>(new Set());

  async function retryExtraction(id: string) {
    setRetrying(prev => new Set(prev).add(id));
    try {
      await fetch(`/api/orders/${id}/retry-extraction`, { method: "POST" });
      router.refresh();
    } finally {
      setRetrying(prev => { const next = new Set(prev); next.delete(id); return next; });
    }
  }

  // Form No sort — first click sorts ascending, click again to flip to
  // descending; any other filter change (search, status, etc.) resets
  // pagination to page 1 the same way, since "page" is simply dropped here.
  // Orders are sorted by form_no descending by default (see orders/page.tsx),
  // so absence of a sort param still counts as an active form_no/desc sort.
  const activeSort = searchParams.get("sort") ?? "form_no";
  const activeDir = searchParams.get("dir") ?? "desc";
  function toggleFormNoSort() {
    const nextDir = activeSort === "form_no" && activeDir === "asc" ? "desc" : "asc";
    const usp = new URLSearchParams(searchParams.toString());
    usp.set("sort", "form_no");
    usp.set("dir", nextDir);
    usp.delete("page");
    router.push(`${pathname}?${usp.toString()}`);
  }

  function toggleAll() {
    setSelected(selected.size === rows.length ? new Set() : new Set(rows.map(r => r.id)));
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
      const res = await fetch("/api/orders", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: target }) });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Delete failed."); return; }
      setRows(prev => prev.filter(r => !target.includes(r.id)));
      setSelected(new Set());
      setTarget(null);
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  // Bulk assign is not role-gated — same "whose desk it's on" rule as the
  // single-order assignee select — so it's available whenever rows are
  // selected, independent of canDelete.
  async function doBulkAssign(assigneeId: string) {
    const ids = [...selected];
    if (ids.length === 0) return;
    setAssigning(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, assignee_id: assigneeId || null }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Assign failed."); return; }
      setRows(prev => prev.map(r => (ids.includes(r.id) ? { ...r, assignee_id: assigneeId || null } : r)));
      setSelected(new Set());
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setAssigning(false);
    }
  }

  return (
    <>
      {selected.size > 0 && (
        <div className="flex items-center gap-3 mb-3 rounded-md border border-line-strong bg-surface px-3 py-2">
          <span className="text-sm">{selected.size} selected</span>
          <label className="flex items-center gap-1.5 text-xs">
            <span className="text-ink-soft">Assign to</span>
            <select
              defaultValue=""
              disabled={assigning}
              onChange={(e) => { doBulkAssign(e.target.value); e.target.value = ""; }}
              className="rounded-md border border-line-strong bg-surface px-2 py-1.5 text-xs outline-none focus:border-teal disabled:opacity-60"
            >
              <option value="" disabled>{assigning ? "Assigning…" : "Choose…"}</option>
              <option value="">Unassigned</option>
              {teammates.map(t => (
                <option key={t.id} value={t.id}>{t.full_name || t.email || "Someone"}</option>
              ))}
            </select>
          </label>
          {canDelete && (
            <button
              onClick={() => setTarget([...selected])}
              className="inline-flex items-center gap-1.5 rounded-md bg-postal text-white px-3 py-1.5 text-xs font-medium hover:bg-postal/90 transition-colors"
            >
              <TrashIcon className="w-3.5 h-3.5" /> Delete
            </button>
          )}
        </div>
      )}
      {error && <p className="text-sm text-postal mb-3">{error}</p>}

      <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-paper/60">
                <th className="px-4 py-3 w-8">
                  <input type="checkbox" checked={selected.size === rows.length && rows.length > 0} onChange={toggleAll} />
                </th>
                <th className="eyebrow px-4 py-3 font-normal text-left whitespace-nowrap">
                  <button
                    type="button"
                    onClick={toggleFormNoSort}
                    className="inline-flex items-center gap-1 hover:text-ink transition-colors"
                  >
                    Form No
                    <span className={`text-[0.6rem] leading-none ${activeSort === "form_no" ? "text-ink" : "text-ink-faint"}`}>
                      {activeSort === "form_no" ? (activeDir === "asc" ? "▲" : "▼") : "↕"}
                    </span>
                  </button>
                </th>
                <Th>Date Received</Th>
                <Th>Customer</Th>
                <Th>Payment</Th>
                <Th right>Amount</Th>
                <Th>Cheque Deposit</Th>
                <Th>Order</Th>
                <Th>Placed</Th>
                <Th>Progress</Th>
                <Th>Assigned To</Th>
                {canDelete && <Th right>Action</Th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const expiry = daysUntil(r.refund_reaching_on);
                const isExpiring = expiry !== null && expiry <= 30 && expiry >= 0;
                return (
                  <tr
                    key={r.id}
                    onClick={() => router.push(`/orders/${r.id}`)}
                    className={`border-b border-line last:border-0 hover:bg-paper/60 transition-colors cursor-pointer ${isExpiring ? "bg-postal-tint/30" : ""}`}
                  >
                    <Td onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleOne(r.id)} />
                    </Td>
                    <Td>
                      <span className="font-mono">{r.form_no || <span className="text-ink-faint">—</span>}</span>
                      {r.isDuplicateFormNo && (
                        <span className="flex items-center gap-1.5 mt-1">
                          <DuplicateFormNoBadge />
                        </span>
                      )}
                      {r.extraction_status !== "done" && (
                        <span className="flex items-center gap-1.5 mt-1">
                          <ExtractionBadge status={r.extraction_status} />
                          {r.extraction_status === "failed" && canDelete && (
                            <button
                              onClick={(e) => { e.stopPropagation(); retryExtraction(r.id); }}
                              disabled={retrying.has(r.id)}
                              className="text-[0.65rem] text-teal hover:underline disabled:opacity-60 disabled:no-underline"
                            >
                              {retrying.has(r.id) ? "Retrying…" : "Retry"}
                            </button>
                          )}
                        </span>
                      )}
                    </Td>
                    <Td mono>{fmtDate(r.date_received)}</Td>
                    <Td onClick={(e) => e.stopPropagation()}><CustomerLink name={r.customer_name} email={r.email} customerId={r.customer_id} /></Td>
                    <Td>
                      <span className="eyebrow">
                        {r.payment_method === "credit_card" ? "Card"
                          : r.payment_method === "money_order" ? "MO"
                          : r.payment_method === "cheque" ? "Cheque"
                          : "—"}
                      </span>
                    </Td>
                    <Td right mono>{money(r.mail_order_amount)}</Td>
                    <Td><EncashmentBadge status={r.encashment_status} /></Td>
                    <Td><OrderBadge status={r.order_status} /></Td>
                    <Td mono>{r.placed_date ? fmtDate(r.placed_date) : <span className="text-ink-faint">—</span>}</Td>
                    <Td><OrderProgressBadge progress={r.progress} compact /></Td>
                    <Td>
                      {assigneeName(r.assignee_id) || <span className="text-ink-faint">Unassigned</span>}
                    </Td>
                    {canDelete && (
                      <Td right onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => setTarget([r.id])} className="p-1.5 rounded-md text-ink-faint hover:text-postal hover:bg-postal-tint transition-colors" aria-label="Delete order">
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      </Td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDeleteDialog
        open={target !== null}
        count={target?.length ?? 0}
        itemLabel="order"
        busy={busy}
        onCancel={() => setTarget(null)}
        onConfirm={doDelete}
      />
    </>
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
