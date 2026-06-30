"use client";

import { useState, useRef, useEffect } from "react";

export function HelpTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-4 h-4 rounded-full border border-line-strong text-ink-faint text-[0.65rem] leading-none grid place-items-center hover:border-teal hover:text-teal transition-colors"
        aria-label="Help"
      >
        ?
      </button>
      {open && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 z-20 w-56 rounded-md border border-line bg-surface shadow-lift px-3 py-2 text-xs text-ink-soft leading-relaxed">
          {text}
        </div>
      )}
    </div>
  );
}
