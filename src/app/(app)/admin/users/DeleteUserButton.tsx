"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { TrashIcon } from "@/components/shell/icons";

export function DeleteUserButton({ userId, email, isSelf }: { userId: string; email: string; isSelf: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Failed to remove user."); return; }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (isSelf) return null;

  return (
    <>
      <button
        onClick={() => { setOpen(true); setError(null); }}
        title={`Remove ${email}`}
        className="rounded-md border border-line-strong p-1.5 text-ink-soft hover:bg-postal-tint hover:text-postal hover:border-postal/30 transition-colors"
      >
        <TrashIcon className="w-3.5 h-3.5" />
      </button>
      <ConfirmDeleteDialog
        open={open}
        count={1}
        itemLabel="user"
        cascadeWarning={`This permanently deletes ${email}'s account and sign-in. It fails instead if they've uploaded orders, added remarks, or logged CX entries — remove their role assignments first if so.`}
        busy={busy}
        onCancel={() => setOpen(false)}
        onConfirm={confirm}
      />
      {error && <p className="text-xs text-postal mt-1">{error}</p>}
    </>
  );
}
