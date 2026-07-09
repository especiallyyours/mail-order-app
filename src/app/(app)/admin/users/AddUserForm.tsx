"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Spinner";
import { ROLE_LABELS } from "@/lib/format";
import type { UserRole } from "@/lib/types";

const ROLES: UserRole[] = ["uploader", "check_encashment_approver", "order_manager", "cx_agent", "admin"];

export function AddUserForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [roles, setRoles] = useState<UserRole[]>(["uploader"]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ email: string; tempPassword: string } | null>(null);

  function toggleRole(r: UserRole) {
    setRoles(prev => (prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r]));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, fullName: fullName || undefined, roles }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Failed to create account."); return; }
      setResult({ email: data.email, tempPassword: data.tempPassword });
      setEmail(""); setFullName(""); setRoles(["uploader"]);
      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (result) {
    return (
      <div className="rounded-xl border border-teal/30 bg-teal-tint p-4 mb-6">
        <p className="text-sm font-medium">Account created for {result.email}</p>
        <p className="text-sm text-ink-soft mt-1">
          Share this temporary password with them directly (Slack, in person — not email).
          It won&rsquo;t be shown again; they can log in immediately and there&rsquo;s no separate
          confirmation step needed.
        </p>
        <div className="mt-2 flex items-center gap-2">
          <code className="rounded-md border border-line-strong bg-surface px-3 py-1.5 text-sm font-mono">
            {result.tempPassword}
          </code>
          <button
            onClick={() => navigator.clipboard.writeText(result.tempPassword)}
            className="rounded-md border border-line-strong px-3 py-1.5 text-xs font-medium hover:bg-paper transition-colors"
          >
            Copy
          </button>
        </div>
        <button
          onClick={() => setResult(null)}
          className="mt-3 text-xs font-medium text-teal hover:underline"
        >
          Add another user
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-4 mb-6">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors"
        >
          + Add User
        </button>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="eyebrow mb-1 block">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded-md border border-line-strong bg-paper/60 px-2.5 py-1.5 text-sm outline-none focus:border-teal transition-colors"
              />
            </label>
            <label className="block">
              <span className="eyebrow mb-1 block">Full Name (optional)</span>
              <input
                type="text"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                className="w-full rounded-md border border-line-strong bg-paper/60 px-2.5 py-1.5 text-sm outline-none focus:border-teal transition-colors"
              />
            </label>
          </div>

          <div>
            <span className="eyebrow mb-1 block">Role(s)</span>
            <div className="flex flex-wrap gap-1.5">
              {ROLES.map(r => {
                const active = roles.includes(r);
                return (
                  <label
                    key={r}
                    className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs cursor-pointer transition-colors ${
                      active ? "bg-teal text-white border-teal" : "border-line-strong hover:bg-paper"
                    }`}
                  >
                    <input type="checkbox" className="hidden" checked={active} onChange={() => toggleRole(r)} />
                    {ROLE_LABELS[r]}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={saving || !email || roles.length === 0}
              className="inline-flex items-center gap-2 rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover disabled:opacity-60 transition-colors"
            >
              {saving && <Spinner className="w-3.5 h-3.5" />}
              {saving ? "Creating…" : "Create Account"}
            </button>
            <button
              type="button"
              onClick={() => { setOpen(false); setError(null); }}
              disabled={saving}
              className="rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-paper transition-colors"
            >
              Cancel
            </button>
          </div>

          {error && (
            <p className="text-sm text-postal bg-postal-tint border border-postal/30 rounded-md px-3 py-2">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
