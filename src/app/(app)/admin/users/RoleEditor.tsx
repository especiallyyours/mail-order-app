"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ROLE_LABELS } from "@/lib/format";
import type { UserRole } from "@/lib/types";

const ROLES: UserRole[] = ["uploader", "check_encashment_approver", "order_manager", "cx_agent", "admin"];

export function RoleEditor({ userId, currentRole, isSelf }: { userId: string; currentRole: UserRole; isSelf: boolean }) {
  const [role, setRole] = useState<UserRole>(currentRole);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  async function save(newRole: UserRole) {
    if (newRole === role) return;
    setSaving(true);
    await fetch(`/api/admin/users/${userId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    });
    setRole(newRole);
    setSaving(false);
    router.refresh();
  }

  return (
    <select
      value={role}
      onChange={e => save(e.target.value as UserRole)}
      disabled={saving || isSelf}
      className="rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-teal disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {ROLES.map(r => (
        <option key={r} value={r}>{ROLE_LABELS[r]}</option>
      ))}
    </select>
  );
}
