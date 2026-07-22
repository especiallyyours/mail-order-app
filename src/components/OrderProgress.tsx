"use client";

import { useEffect, useRef, useState } from "react";
import type { OrderProgress as OrderProgressData, ProgressPhase } from "@/lib/orderProgress";

const PHASE_BAR: Record<ProgressPhase, string> = {
  reading:   "bg-line",
  ai_filled: "bg-marigold",
  reviewed:  "bg-teal",
  placed:    "bg-verified",
};

const PHASE_LABEL: Record<ProgressPhase, string> = {
  reading:   "Reading scan…",
  ai_filled: "AI-filled — needs review",
  reviewed:  "Reviewed",
  placed:    "Order placed",
};

// Compact badge for table rows; a fuller version (bigger bar, always-visible
// header) for the order detail page. Click toggles a checklist of exactly
// which fields are still missing — closes on an outside click.
export function OrderProgressBadge({ progress, compact }: { progress: OrderProgressData; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block" onClick={e => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5"
        title={PHASE_LABEL[progress.phase]}
      >
        <div className={`${compact ? "w-14" : "w-32"} h-1.5 rounded-full bg-line overflow-hidden shrink-0`}>
          <div
            className={`h-full rounded-full ${PHASE_BAR[progress.phase]} transition-all`}
            style={{ width: `${progress.percent}%` }}
          />
        </div>
        <span className="font-mono text-[0.65rem] text-ink-soft tabular-nums">{progress.percent}%</span>
      </button>

      {open && (
        <div className="absolute z-10 mt-1.5 w-56 rounded-lg border border-line bg-surface shadow-card p-2.5 text-xs">
          <p className="eyebrow mb-1.5">{PHASE_LABEL[progress.phase]}</p>
          {progress.missing.length === 0 ? (
            <p className="text-ink-soft">All required fields are filled in.</p>
          ) : (
            <ul className="space-y-1">
              {progress.missing.map(f => (
                <li key={f.key} className="flex items-center gap-1.5 text-ink-soft">
                  <span className="w-1.5 h-1.5 rounded-full bg-postal shrink-0" />
                  {f.label}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
