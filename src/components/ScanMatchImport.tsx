"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";

type Result =
  | { status: "matched"; filename: string; formNo: string; orderId: string }
  | { status: "unmatched"; filename: string; formNo: string }
  | { status: "already_attached"; filename: string; formNo: string; orderId: string }
  | { status: "error"; filename: string; formNo?: string; error: string };

const CONCURRENCY = 4;

export function ScanMatchImport() {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<Result[] | null>(null);

  async function uploadOne(file: File): Promise<Result> {
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/documents/match", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) return { status: "error", filename: file.name, error: data.error ?? "Upload failed." };
      return data as Result;
    } catch {
      return { status: "error", filename: file.name, error: "Network error." };
    }
  }

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setBusy(true);
    setResults(null);
    setProgress({ done: 0, total: files.length });

    const outcomes: Result[] = [];
    let idx = 0;
    async function worker() {
      while (idx < files.length) {
        const i = idx++;
        const result = await uploadOne(files[i]);
        outcomes.push(result);
        setProgress(p => ({ ...p, done: p.done + 1 }));
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));

    setResults(outcomes);
    setBusy(false);
    e.target.value = "";
    router.refresh();
  }

  const matched = results?.filter(r => r.status === "matched").length ?? 0;
  const alreadyAttached = results?.filter(r => r.status === "already_attached").length ?? 0;
  const unmatched = results?.filter(r => r.status === "unmatched") ?? [];
  const errors = results?.filter(r => r.status === "error") ?? [];

  return (
    <div>
      <button
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-paper disabled:opacity-60 transition-colors"
      >
        {busy && <Spinner className="w-3.5 h-3.5 text-ink-soft" />}
        {busy ? `Matching ${progress.done}/${progress.total}…` : "Select Scan Folder"}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="application/pdf,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={onFiles}
        {...{ webkitdirectory: "true" }}
      />

      {results && (
        <div className="mt-3 rounded-md border border-line bg-paper/60 p-3 text-sm space-y-1.5">
          <p><span className="font-medium text-verified">{matched}</span> matched and attached</p>
          {alreadyAttached > 0 && (
            <p className="text-ink-soft">{alreadyAttached} order{alreadyAttached === 1 ? "" : "s"} already had a scan — skipped</p>
          )}
          {unmatched.length > 0 && (
            <div>
              <p className="text-marigold">{unmatched.length} file{unmatched.length === 1 ? "" : "s"} had no matching order (Form No not found):</p>
              <div className="max-h-32 overflow-y-auto mt-1 space-y-0.5">
                {unmatched.slice(0, 30).map((r, i) => (
                  <p key={i} className="text-xs font-mono text-ink-faint truncate">{r.filename}</p>
                ))}
                {unmatched.length > 30 && <p className="text-xs text-ink-faint">+ {unmatched.length - 30} more</p>}
              </div>
            </div>
          )}
          {errors.length > 0 && (
            <p className="text-postal">{errors.length} file{errors.length === 1 ? "" : "s"} failed to upload</p>
          )}
        </div>
      )}
    </div>
  );
}
