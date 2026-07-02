"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";

export function Uploader() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function send(file: File) {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/orders", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Upload failed."); return; }
      router.push(`/orders/${data.orderId}${data.extracted ? "?extracted=1" : ""}`);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  function onFiles(files: FileList | null) {
    if (!files || !files[0]) return;
    void send(files[0]);
  }

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) onFiles(e.dataTransfer.files); }}
        className={`rounded-xl border-2 border-dashed p-6 text-center transition-all ${
          dragging ? "border-teal bg-teal-tint" : "border-line-strong bg-surface hover:border-ink-faint"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => onFiles(e.target.files)}
          disabled={busy}
        />
        {busy ? (
          <div className="py-2">
            <Spinner className="mx-auto w-7 h-7 text-teal" />
            <p className="mt-2 text-sm text-ink-soft">Uploading & reading form…</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-ink-soft mb-3">Drop a PDF or image here</p>
            <button
              onClick={() => inputRef.current?.click()}
              className="rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors"
            >
              Choose file
            </button>
          </>
        )}
      </div>
      {error && (
        <p className="mt-2 text-sm text-postal bg-postal-tint border border-postal/30 rounded-md px-3 py-2">
          {error}{" "}
          <button onClick={() => setError(null)} className="underline ml-1">Dismiss</button>
        </p>
      )}
    </div>
  );
}
