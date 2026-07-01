"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ROLE_LABELS } from "@/lib/format";
import type { UserRole } from "@/lib/types";

const ROLES: UserRole[] = ["uploader", "check_encashment_approver", "order_manager", "cx_agent", "admin"];

export function RoleEditor({ userId, currentRoles, isSelf }: { userId: string; currentRoles: UserRole[]; isSelf: boolean }) {
  const [roles, setRoles] = useState<UserRole[]>(currentRoles);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  async function toggle(r: UserRole) {
    const next = roles.includes(r) ? roles.filter(x => x !== r) : [...roles, r];
    if (next.length === 0) return; // must keep at least one role
    setSaving(true);
    await fetch(`/api/admin/users/${userId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roles: next }),
    });
    setRoles(next);
    setSaving(false);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {ROLES.map(r => {
        const active = roles.includes(r);
        return (
          <label
            key={r}
            className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs cursor-pointer transition-colors ${
              active ? "bg-teal text-white border-teal" : "border-line-strong hover:bg-paper"
            } ${saving || isSelf ? "opacity-60 cursor-not-allowed" : ""}`}
          >
            <input
              type="checkbox"
              className="hidden"
              checked={active}
              disabled={saving || isSelf}
              onChange={() => toggle(r)}
            />
            {ROLE_LABELS[r]}
          </label>
        );
      })}
    </div>
  );
}
