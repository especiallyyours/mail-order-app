"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";
import { CheckCircleIcon } from "@/components/shell/icons";

type Result =
  | { status: "matched"; filename: string; formNo: string; orderId: string }
  | { status: "unmatched"; filename: string; formNo: string }
  | { status: "already_attached"; filename: string; formNo: string; orderId: string }
  | { status: "error"; filename: string; formNo?: string; error: string };

const CONCURRENCY = 4;
const SCAN_EXTENSIONS = new Set(["pdf", "png", "jpg", "jpeg", "webp"]);

// Selecting a whole folder (webkitdirectory) ignores the input's `accept`
// filter entirely, so anything sitting in that folder — a stray Excel
// sheet, its "~$…" Office lock file, a .DS_Store — comes along for the
// ride. Filter those out client-side instead of sending them to the server
// just to bounce back as an error.
function isScanFile(file: File): boolean {
  const name = file.name.split(/[\\/]/).pop() ?? file.name;
  if (name.startsWith("~$") || name.startsWith(".")) return false;
  const ext = name.split(".").pop()?.toLowerCase();
  return !!ext && SCAN_EXTENSIONS.has(ext);
}

export function ScanMatchImport() {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<Result[] | null>(null);
  // Kept alongside results so a failed file can be retried without having to
  // re-browse to the folder and re-pick it by hand.
  const [failedFiles, setFailedFiles] = useState<File[]>([]);
  const [skippedCount, setSkippedCount] = useState(0);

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

  async function runBatch(files: File[]) {
    setBusy(true);
    setProgress({ done: 0, total: files.length });

    const outcomes: Result[] = new Array(files.length);
    let idx = 0;
    async function worker() {
      while (idx < files.length) {
        const i = idx++;
        outcomes[i] = await uploadOne(files[i]);
        setProgress(p => ({ ...p, done: p.done + 1 }));
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));

    // Merge into any previous results (a retry replaces just the files that
    // were retried, keeping everything else from the prior run visible).
    setResults(prev => {
      const retriedNames = new Set(files.map(f => f.name));
      const kept = (prev ?? []).filter(r => !retriedNames.has(r.filename));
      return [...kept, ...outcomes];
    });
    setFailedFiles(files.filter((_, i) => outcomes[i].status === "error"));
    setBusy(false);
    router.refresh();
  }

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const allFiles = Array.from(e.target.files ?? []);
    if (allFiles.length === 0) return;
    const files = allFiles.filter(isScanFile);
    setResults(null);
    setFailedFiles([]);
    setSkippedCount(allFiles.length - files.length);
    if (files.length > 0) await runBatch(files);
    e.target.value = "";
  }

  async function retryFailed() {
    if (failedFiles.length === 0) return;
    await runBatch(failedFiles);
  }

  const matchedResults = results?.filter((r): r is Extract<Result, { status: "matched" }> => r.status === "matched") ?? [];
  const alreadyAttached = results?.filter(r => r.status === "already_attached").length ?? 0;
  const unmatched = results?.filter(r => r.status === "unmatched") ?? [];
  const errors = results?.filter((r): r is Extract<Result, { status: "error" }> => r.status === "error") ?? [];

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

      {(results || skippedCount > 0) && !busy && (
        <div className="mt-3 rounded-lg border border-teal/30 bg-teal-tint px-4 py-3 flex items-start gap-2">
          <CheckCircleIcon className="w-4 h-4 text-verified shrink-0 mt-0.5" />
          <p className="text-sm text-ink">
            {results && (
              <>
                <span className="font-medium">{matchedResults.length}</span> of{" "}
                <span className="font-medium">{results.length}</span> scan{results.length === 1 ? "" : "s"} matched and attached.
                {errors.length > 0 && (
                  <span className="text-postal"> {errors.length} failed</span>
                )}
                {unmatched.length > 0 && (
                  <span className="text-marigold"> {unmatched.length} had no matching order</span>
                )}
              </>
            )}
            {skippedCount > 0 && (
              <span className="text-ink-soft"> {skippedCount} non-scan file{skippedCount === 1 ? "" : "s"} in the folder skipped.</span>
            )}
            {" — "}
            <Link href="/orders" className="text-teal hover:underline">View Orders →</Link>
          </p>
        </div>
      )}

      {results && (
        <div className="mt-3 rounded-md border border-line bg-paper/60 p-3 text-sm space-y-2.5">
          {matchedResults.length > 0 && (
            <div>
              <p className="text-verified font-medium">{matchedResults.length} matched and attached</p>
              <div className="max-h-32 overflow-y-auto mt-1 space-y-0.5">
                {matchedResults.map((r, i) => (
                  <p key={i} className="text-xs font-mono text-ink-faint truncate">
                    {r.filename} →{" "}
                    <Link href={`/orders/${r.orderId}`} className="text-teal hover:underline">
                      Form {r.formNo}
                    </Link>
                  </p>
                ))}
              </div>
            </div>
          )}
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
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-postal">{errors.length} file{errors.length === 1 ? "" : "s"} failed to upload:</p>
                <button
                  onClick={retryFailed}
                  disabled={busy}
                  className="text-xs font-medium text-teal hover:underline shrink-0 disabled:opacity-60"
                >
                  Retry failed
                </button>
              </div>
              <div className="max-h-32 overflow-y-auto mt-1 space-y-0.5">
                {errors.map((r, i) => (
                  <p key={i} className="text-xs font-mono text-postal truncate">{r.filename} — {r.error}</p>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
