"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";
import { timeAgo } from "@/lib/format";
import type { ImportBatchRow } from "@/lib/types";

export function ImportHistory({ batches }: { batches: ImportBatchRow[] }) {
  const router = useRouter();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  async function undo(batchId: string) {
    setBusyId(batchId);
    setError(null);
    try {
      const res = await fetch(`/api/import/${batchId}/undo`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Undo failed."); return; }
      setConfirmId(null);
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  if (batches.length === 0) {
    return <p className="text-sm text-ink-faint">No imports yet.</p>;
  }

  return (
    <div className="space-y-2.5">
      {batches.map((b) => (
        <div key={b.id} className="rounded-lg border border-line p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{b.filename}</p>
              <p className="text-xs text-ink-soft mt-0.5">
                {b.row_count} order{b.row_count === 1 ? "" : "s"} · {b.imported_by_name ?? "Someone"} · {timeAgo(b.imported_at)}
              </p>
              {b.skipped_count > 0 && (
                <button
                  onClick={() => setExpandedId(expandedId === b.id ? null : b.id)}
                  className="text-xs text-marigold hover:underline mt-0.5"
                >
                  {b.skipped_count} row{b.skipped_count === 1 ? "" : "s"} skipped — {expandedId === b.id ? "hide" : "why?"}
                </button>
              )}
            </div>
            {b.undone_at ? (
              <span className="eyebrow text-ink-faint shrink-0 whitespace-nowrap">
                Undone{b.undone_by_name ? ` by ${b.undone_by_name}` : ""}
              </span>
            ) : confirmId === b.id ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => undo(b.id)}
                  disabled={busyId === b.id}
                  className="inline-flex items-center gap-1.5 rounded-md bg-postal text-white px-2.5 py-1 text-xs font-medium hover:bg-postal/90 disabled:opacity-60 transition-colors"
                >
                  {busyId === b.id && <Spinner className="w-3 h-3" />}
                  {busyId === b.id ? "Undoing…" : "Confirm undo"}
                </button>
                <button
                  onClick={() => setConfirmId(null)}
                  disabled={busyId === b.id}
                  className="rounded-md border border-line-strong px-2.5 py-1 text-xs font-medium hover:bg-paper transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmId(b.id)}
                className="rounded-md border border-line-strong px-2.5 py-1 text-xs font-medium hover:bg-paper transition-colors shrink-0"
              >
                Undo
              </button>
            )}
          </div>
          {confirmId === b.id && !b.undone_at && (
            <p className="text-xs text-postal mt-2">
              This permanently deletes all {b.row_count} orders from this import. This can&rsquo;t be undone.
            </p>
          )}
          {expandedId === b.id && b.skip_reasons.length > 0 && (
            <div className="mt-2 pt-2 border-t border-line max-h-40 overflow-y-auto">
              {b.skip_reasons.slice(0, 50).map((s, i) => (
                <p key={i} className="text-xs text-ink-soft font-mono">Row {s.row}: {s.reason}</p>
              ))}
              {b.skip_reasons.length > 50 && (
                <p className="text-xs text-ink-faint mt-1">+ {b.skip_reasons.length - 50} more</p>
              )}
            </div>
          )}
        </div>
      ))}
      {error && (
        <p className="text-sm text-postal bg-postal-tint border border-postal/30 rounded-md px-3 py-2">
          {error}{" "}
          <button onClick={() => setError(null)} className="underline ml-1">Dismiss</button>
        </p>
      )}
    </div>
  );
}
