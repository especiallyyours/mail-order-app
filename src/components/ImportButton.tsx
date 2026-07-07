"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";

export function ImportButton() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/import", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) { setMsg(data.error ?? "Import failed."); return; }
      const parts = [`Imported ${data.imported} order${data.imported !== 1 ? "s" : ""}.`];
      if (data.skipped > 0) {
        parts.push(`Skipped ${data.skipped} row${data.skipped !== 1 ? "s" : ""} (missing customer name or failed) — see Import History for details.`);
      }
      setMsg(parts.join(" "));
      router.refresh();
    } catch {
      setMsg("Network error — please try again.");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-paper disabled:opacity-60 transition-colors"
      >
        {busy && <Spinner className="w-3.5 h-3.5 text-ink-soft" />}
        {busy ? "Importing…" : "Import Excel"}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={onFile}
      />
      {msg && (
        <div className="absolute right-0 top-full mt-1 z-10 w-64 rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-lift">
          {msg}
          <button onClick={() => setMsg(null)} className="ml-2 text-ink-faint hover:text-ink">✕</button>
        </div>
      )}
    </div>
  );
}
