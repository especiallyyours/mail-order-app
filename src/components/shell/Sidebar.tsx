"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Brand } from "@/components/Brand";
import type { UserRole } from "@/lib/types";
import { MenuIcon } from "./icons";
import { getNavItems } from "./navItems";

export function Sidebar({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const items = getNavItems(role);

  return (
    <aside
      className={`hidden md:flex flex-col shrink-0 border-r border-line bg-surface transition-all duration-200 ${
        collapsed ? "w-[72px]" : "w-[230px]"
      }`}
    >
      <div className={`h-14 flex items-center border-b border-line ${collapsed ? "justify-center px-0" : "px-5"}`}>
        {!collapsed && (
          <Link href="/" className="transition-opacity hover:opacity-70">
            <Brand size="sm" tagline={false} />
          </Link>
        )}
        {collapsed && (
          <Link href="/" className="font-[family-name:var(--font-logo)] font-semibold text-lg">
            EY
          </Link>
        )}
      </div>

      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {!collapsed && <p className="eyebrow px-2 mb-2">Modules</p>}
        {items.map((item) => {
          const active = item.match(pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={`group flex items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors ${
                collapsed ? "justify-center" : ""
              } ${
                active
                  ? "bg-teal text-white font-medium"
                  : "text-ink-soft hover:bg-paper hover:text-ink"
              }`}
            >
              <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? "text-white" : "text-ink-faint group-hover:text-ink-soft"}`} />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-line">
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="w-full flex items-center justify-center gap-2 rounded-md px-2.5 py-2 text-xs text-ink-faint hover:bg-paper hover:text-ink-soft transition-colors"
        >
          <MenuIcon className="w-4 h-4" />
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </aside>
  );
}
