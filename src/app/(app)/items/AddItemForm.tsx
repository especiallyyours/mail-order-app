"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";

export function AddItemForm() {
  const router = useRouter();
  const [form, setForm] = useState({ item_number: "", item_name: "", size: "", color: "", last_price: "" });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  function set(k: keyof typeof form, v: string) {
    setForm(f => ({ ...f, [k]: v }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.item_number.trim()) return;
    setSaving(true); setMsg(null);
    const res = await fetch("/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        item_number: form.item_number.trim(),
        item_name: form.item_name.trim() || null,
        size: form.size.trim() || null,
        color: form.color.trim() || null,
        last_price: form.last_price ? Number(form.last_price) : null,
      }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) { setMsg(data.error); return; }
    setMsg("Saved."); setForm({ item_number: "", item_name: "", size: "", color: "", last_price: "" });
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {([
        ["item_number", "Item Number *", true],
        ["item_name", "Item Name", false],
        ["size", "Size", false],
        ["color", "Color", false],
        ["last_price", "Price", true],
      ] as [keyof typeof form, string, boolean][]).map(([k, label, mono]) => (
        <label key={k} className="block">
          <span className="eyebrow block mb-1">{label}</span>
          <input
            type="text"
            value={form[k]}
            onChange={e => set(k, e.target.value)}
            className={`w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal ${mono ? "font-mono" : ""}`}
          />
        </label>
      ))}
      <div className="flex items-end gap-3 col-span-2 sm:col-span-1">
        <button
          type="submit"
          disabled={saving || !form.item_number.trim()}
          className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
        >
          {saving && <Spinner />}
          {saving ? "Saving…" : "Save Item"}
        </button>
        {msg && <span className="text-sm text-verified">{msg}</span>}
      </div>
    </form>
  );
}
