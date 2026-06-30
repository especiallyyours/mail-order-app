"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand } from "@/components/Brand";
import type { UserRole } from "@/lib/types";
import { getNavItems } from "./navItems";

export function MobileDrawer({
  role,
  open,
  onClose,
}: {
  role: UserRole;
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const items = getNavItems(role);

  if (!open) return null;

  return (
    <div className="md:hidden fixed inset-0 z-30">
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <div className="absolute left-0 top-0 bottom-0 w-64 bg-surface shadow-lift flex flex-col animate-rise">
        <div className="h-14 flex items-center px-5 border-b border-line">
          <Brand size="sm" tagline={false} />
        </div>
        <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
          {items.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`flex items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors ${
                  active ? "bg-teal text-white font-medium" : "text-ink-soft hover:bg-paper hover:text-ink"
                }`}
              >
                <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? "text-white" : "text-ink-faint"}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
