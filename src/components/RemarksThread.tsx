"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { RemarkRow } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/format";
import type { UserRole } from "@/lib/types";
import { Spinner } from "@/components/Spinner";

export function RemarksThread({ orderId }: { orderId: string }) {
  const [remarks, setRemarks] = useState<RemarkRow[]>([]);
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  // Scrolls only this thread's own list to its latest remark — never the
  // page/main scroll region, which scrollIntoView would otherwise drag down
  // to reveal this element (surfacing the order form scrolled to whatever
  // section sits near Remarks instead of opening at the top).
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/orders/${orderId}/remarks`);
    if (res.ok) {
      const data = await res.json();
      setRemarks(data.remarks);
    }
  }, [orderId]);

  // Fetch-on-mount for this order's remarks — the newer set-state-in-effect
  // rule flags any effect whose callback eventually calls setState, but
  // there's no external-system subscription to model here, just a plain
  // per-order data load.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [remarks]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    const res = await fetch(`/api/orders/${orderId}/remarks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
    if (res.ok) {
      setContent("");
      await load();
    }
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <div ref={listRef} className="space-y-3 max-h-64 overflow-y-auto pr-1">
        {remarks.length === 0 ? (
          <p className="text-sm text-ink-faint">No remarks yet.</p>
        ) : (
          remarks.map((r) => (
            <div key={r.id} className="rounded-lg bg-paper border border-line px-3 py-2.5">
              <div className="flex items-center gap-2 mb-1">
                <span className="font-medium text-sm">{r.user_name}</span>
                <span className="eyebrow">{ROLE_LABELS[r.role as UserRole] ?? r.role}</span>
                <span className="ml-auto text-xs text-ink-faint font-mono">
                  {new Date(r.created_at).toLocaleString()}
                </span>
              </div>
              <p className="text-sm text-ink-soft leading-relaxed">{r.content}</p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="flex gap-2">
        <input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Add a remark…"
          className="flex-1 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm outline-none focus:border-teal transition-colors"
          disabled={saving}
        />
        <button
          type="submit"
          disabled={saving || !content.trim()}
          className="inline-flex items-center justify-center rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-50 transition-colors min-w-[52px]"
        >
          {saving ? <Spinner /> : "Add"}
        </button>
      </form>
    </div>
  );
}
