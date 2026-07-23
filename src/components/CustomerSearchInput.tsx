"use client";

import { useState, useEffect, useRef } from "react";
import type { CustomerRow } from "@/lib/types";

export type CustomerMatch = CustomerRow & { order_count: number };

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSelect: (customer: CustomerMatch) => void;
  placeholder?: string;
  disabled?: boolean;
  mono?: boolean;
}

// Same search-as-you-type pattern as ItemSearchInput: immediate fetch per
// keystroke (no debounce), absolute dropdown, onMouseDown selection so it
// fires before the input's blur, click-outside close. Used for the Name,
// Phone, and Email fields on the order form — whichever one the uploader
// types into searches across all three so an existing customer surfaces
// no matter which field they start with.
export function CustomerSearchInput({ value, onChange, onSelect, placeholder, disabled, mono }: Props) {
  const [results, setResults] = useState<CustomerMatch[]>([]);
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
    if (q.length < 2) { setResults([]); setOpen(false); return; }
    const res = await fetch(`/api/customers?q=${encodeURIComponent(q)}`);
    if (res.ok) {
      const data = await res.json();
      setResults(data.customers);
      setOpen(data.customers.length > 0);
    }
  }

  return (
    <div ref={ref} className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => search(e.target.value)}
        onFocus={() => value && results.length > 0 && setOpen(true)}
        placeholder={placeholder}
        disabled={disabled}
        className={`w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${mono ? "font-mono" : ""}`}
      />
      {open && (
        <ul className="absolute left-0 right-0 top-full mt-1 z-20 rounded-md border border-line bg-surface shadow-lift max-h-52 overflow-y-auto">
          {results.map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                onMouseDown={() => {
                  onSelect(customer);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 hover:bg-paper transition-colors"
              >
                <span className="text-sm font-medium">{customer.customer_name || "—"}</span>
                <span className="float-right text-xs font-mono text-ink-faint">
                  {customer.order_count} order{customer.order_count === 1 ? "" : "s"}
                </span>
                <br />
                <span className="text-xs text-ink-soft">
                  {[customer.phone, customer.email].filter(Boolean).join(" · ") || "—"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
