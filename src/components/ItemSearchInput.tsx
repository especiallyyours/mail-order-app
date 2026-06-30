"use client";

import { useState, useEffect, useRef } from "react";
import type { ItemRow } from "@/lib/types";

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSelect: (item: ItemRow) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function ItemSearchInput({ value, onChange, onSelect, placeholder, disabled }: Props) {
  const [results, setResults] = useState<ItemRow[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  async function search(q: string) {
    onChange(q);
    if (q.length < 1) { setResults([]); setOpen(false); return; }
    const res = await fetch(`/api/items?q=${encodeURIComponent(q)}`);
    if (res.ok) {
      const data = await res.json();
      setResults(data.items);
      setOpen(data.items.length > 0);
    }
  }

  return (
    <div ref={ref} className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => search(e.target.value)}
        onFocus={() => value && results.length > 0 && setOpen(true)}
        placeholder={placeholder ?? "Search item number or name…"}
        disabled={disabled}
        className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-mono outline-none focus:border-teal transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
      />
      {open && (
        <ul className="absolute left-0 right-0 top-full mt-1 z-20 rounded-md border border-line bg-surface shadow-lift max-h-52 overflow-y-auto">
          {results.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onMouseDown={() => {
                  onSelect(item);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 hover:bg-paper transition-colors"
              >
                <span className="font-mono text-sm font-medium">{item.item_number}</span>
                {item.item_name && (
                  <span className="text-sm text-ink-soft ml-2">{item.item_name}</span>
                )}
                {item.last_price != null && (
                  <span className="float-right text-xs font-mono text-ink-faint">
                    ${Number(item.last_price).toFixed(2)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
