"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  SearchIcon, BellIcon, ChevronDownIcon, LogOutIcon, SettingsIcon, MenuIcon,
} from "./icons";

// Role-aware "what's waiting on you" queue item — always reflects current
// state (no read/unread tracking), computed server-side in (app)/layout.tsx.
export type ActionItem = {
  id: string;
  form_no: string | null;
  customer_name: string | null;
  label: string;
  sub: string;
  color: string;
};

function groupActionItems(items: ActionItem[]): [string, ActionItem[]][] {
  const groups = new Map<string, ActionItem[]>();
  for (const item of items) {
    const list = groups.get(item.label) ?? [];
    list.push(item);
    groups.set(item.label, list);
  }
  return [...groups.entries()];
}

export function Header({
  displayName,
  roleLabel,
  isAdmin,
  actionItems,
  onMobileMenu,
}: {
  displayName: string;
  roleLabel: string;
  isAdmin: boolean;
  actionItems: ActionItem[];
  onMobileMenu?: () => void;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [bellOpen, setBellOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/orders?q=${encodeURIComponent(term)}` : "/orders");
  }

  const initials = displayName
    .split(" ")
    .map((s) => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <header className="h-14 border-b border-line bg-surface/90 backdrop-blur sticky top-0 z-20 flex items-center gap-3 px-4 sm:px-5">
      {onMobileMenu && (
        <button onClick={onMobileMenu} className="md:hidden p-1.5 -ml-1.5 text-ink-soft hover:text-ink">
          <MenuIcon className="w-5 h-5" />
        </button>
      )}

      <form onSubmit={submitSearch} className="flex-1 max-w-sm">
        <div className="relative">
          <SearchIcon className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            type="text"
            placeholder="Search orders, customers, form no…"
            className="w-full rounded-md border border-line-strong bg-paper/60 pl-9 pr-3 py-1.5 text-sm placeholder:text-ink-faint focus:bg-surface transition-colors"
          />
        </div>
      </form>

      <div className="flex-1" />

      <div className="flex items-center gap-1.5">
        <div className="relative" ref={bellRef}>
          <button
            onClick={() => setBellOpen((v) => !v)}
            className="relative p-2 rounded-md text-ink-soft hover:bg-paper hover:text-ink transition-colors"
            aria-label="Notifications"
          >
            <BellIcon className="w-[18px] h-[18px]" />
            {actionItems.length > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-postal" />
            )}
          </button>
          {bellOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-lg border border-line bg-surface shadow-lift overflow-hidden">
              <div className="px-4 py-3 border-b border-line">
                <p className="text-sm font-medium">Needs your action</p>
                <p className="eyebrow mt-0.5">{actionItems.length} item{actionItems.length === 1 ? "" : "s"}</p>
              </div>
              <div className="max-h-72 overflow-y-auto">
                {actionItems.length === 0 ? (
                  <p className="text-sm text-ink-faint px-4 py-6 text-center">Nothing to flag right now.</p>
                ) : (
                  groupActionItems(actionItems).map(([label, items]) => (
                    <div key={label}>
                      <div className="px-4 pt-2.5 pb-1 flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink-soft">{label}</span>
                        <span className="eyebrow">{items.length}</span>
                      </div>
                      {items.map((a) => (
                        <Link
                          key={`${a.id}-${a.label}`}
                          href={`/orders/${a.id}`}
                          onClick={() => setBellOpen(false)}
                          className="flex items-start gap-2.5 px-4 py-2.5 hover:bg-paper transition-colors border-b border-line last:border-0"
                        >
                          <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${a.color}`} />
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{a.customer_name || a.form_no || "Order"}</p>
                            <p className="text-xs text-ink-soft mt-0.5">{a.sub}</p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  ))
                )}
              </div>
              <Link
                href="/orders"
                onClick={() => setBellOpen(false)}
                className="block text-center text-xs font-medium text-teal px-4 py-2.5 border-t border-line hover:bg-paper transition-colors"
              >
                View all orders →
              </Link>
            </div>
          )}
        </div>

        <div className="relative" ref={profileRef}>
          <button
            onClick={() => setProfileOpen((v) => !v)}
            className="flex items-center gap-2 rounded-md pl-1.5 pr-2 py-1.5 hover:bg-paper transition-colors"
          >
            <span className="w-7 h-7 rounded-full bg-teal text-white grid place-items-center text-xs font-semibold shrink-0">
              {initials || "?"}
            </span>
            <span className="hidden sm:block text-left leading-tight">
              <span className="block text-sm font-medium">{displayName}</span>
              <span className="block eyebrow">{roleLabel}</span>
            </span>
            <ChevronDownIcon className="w-4 h-4 text-ink-faint hidden sm:block" />
          </button>
          {profileOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-lg border border-line bg-surface shadow-lift overflow-hidden py-1">
              <div className="px-3.5 py-2 border-b border-line sm:hidden">
                <p className="text-sm font-medium">{displayName}</p>
                <p className="eyebrow mt-0.5">{roleLabel}</p>
              </div>
              {isAdmin && (
                <Link
                  href="/admin/users"
                  onClick={() => setProfileOpen(false)}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-ink-soft hover:bg-paper hover:text-ink transition-colors"
                >
                  <SettingsIcon className="w-4 h-4" />
                  Settings
                </Link>
              )}
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-ink-soft hover:bg-paper hover:text-ink transition-colors"
                >
                  <LogOutIcon className="w-4 h-4" />
                  Sign out
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
