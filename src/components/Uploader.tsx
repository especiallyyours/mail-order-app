"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Spinner } from "@/components/Spinner";
import { CheckCircleIcon } from "@/components/shell/icons";

// Uploading only saves the file and creates the order — no waiting on AI to
// read it. That happens in the background on the server (see api/orders),
// so a batch of many files all save in seconds instead of one at a time.

type QueueStatus = "queued" | "uploading" | "saved" | "error";

interface QueueItem {
  key: string;
  file: File;
  status: QueueStatus;
  orderId?: string;
  error?: string;
}

const CONCURRENCY = 4;

export function Uploader({ customerId }: { customerId?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragging, setDragging] = useState(false);

  const busy = queue.some((q) => q.status === "queued" || q.status === "uploading");

  function updateItem(key: string, patch: Partial<QueueItem>) {
    setQueue((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  async function uploadOne(item: QueueItem) {
    updateItem(item.key, { status: "uploading" });
    const form = new FormData();
    form.append("file", item.file);
    if (customerId) form.append("customerId", customerId);
    try {
      const res = await fetch("/api/orders", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        updateItem(item.key, { status: "error", error: data.error ?? "Upload failed." });
        return;
      }
      updateItem(item.key, { status: "saved", orderId: data.orderId });
    } catch {
      updateItem(item.key, { status: "error", error: "Network error — please try again." });
    }
  }

  async function processQueue(items: QueueItem[]) {
    let next = 0;
    async function worker() {
      while (next < items.length) {
        await uploadOne(items[next++]);
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  }

  function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const items: QueueItem[] = Array.from(files).map((file, i) => ({
      key: `${Date.now()}-${i}-${file.name}`,
      file,
      status: "queued",
    }));
    setQueue((prev) => [...items, ...prev]);
    void processQueue(items);
  }

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); onFiles(e.dataTransfer.files); }}
        className={`rounded-xl border-2 border-dashed p-6 text-center transition-all ${
          dragging ? "border-teal bg-teal-tint" : "border-line-strong bg-surface hover:border-ink-faint"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          multiple
          className="hidden"
          onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }}
        />
        <p className="text-sm text-ink-soft mb-3">
          Drop one or many PDFs/images here — each saves right away, AI fills in the details a moment later.
        </p>
        <button
          onClick={() => inputRef.current?.click()}
          className="rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors"
        >
          Choose files
        </button>
      </div>

      {queue.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface overflow-hidden">
          {queue.map((item) => (
            <li key={item.key} className="flex items-center gap-2 px-3 py-2 text-sm">
              {item.status === "queued" || item.status === "uploading" ? (
                <Spinner className="w-4 h-4 text-teal shrink-0" />
              ) : item.status === "saved" ? (
                <CheckCircleIcon className="w-4 h-4 text-verified shrink-0" />
              ) : (
                <span className="w-4 h-4 shrink-0 flex items-center justify-center text-postal font-bold">!</span>
              )}
              <span className="truncate flex-1">{item.file.name}</span>
              {item.status === "saved" && item.orderId && (
                <Link href={`/orders/${item.orderId}`} className="text-teal hover:underline shrink-0 text-xs">
                  Review →
                </Link>
              )}
              {item.status === "error" && (
                <span className="text-postal text-xs shrink-0">{item.error}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {queue.length > 0 && !busy && (
        <p className="mt-2 text-xs text-ink-soft">
          Saved — AI is reading them now. <Link href="/orders" className="text-teal hover:underline">View Orders</Link>
        </p>
      )}
    </div>
  );
}
