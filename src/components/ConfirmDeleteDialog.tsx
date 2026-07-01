"use client";

import { useState } from "react";

export function ConfirmDeleteDialog({
  open,
  count,
  itemLabel,
  cascadeWarning,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  count: number;
  itemLabel: string;
  cascadeWarning?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [ack, setAck] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const needsAck = Boolean(cascadeWarning);

  // Reset the acknowledgement checkbox whenever the dialog transitions closed→open,
  // without an effect (setState-during-render is React's sanctioned way to derive
  // state from a prop change).
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setAck(false);
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 backdrop-blur-sm px-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-line bg-surface shadow-lift p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-[family-name:var(--font-display)] font-semibold text-lg">
          Delete {count} {itemLabel}{count === 1 ? "" : "s"}?
        </h2>
        <p className="text-sm text-ink-soft mt-2">
          {cascadeWarning ?? "This can't be undone."}
        </p>
        {needsAck && (
          <label className="flex items-start gap-2 mt-4 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
              className="mt-0.5"
            />
            <span>I understand this action is permanent and accept it.</span>
          </label>
        )}
        <div className="flex items-center justify-end gap-2 mt-5">
          <button
            onClick={onCancel}
            disabled={busy}
            className="rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-paper transition-colors disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={busy || (needsAck && !ack)}
            className="rounded-md bg-postal text-white px-4 py-2 text-sm font-medium hover:bg-postal/90 transition-colors disabled:opacity-40"
          >
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
