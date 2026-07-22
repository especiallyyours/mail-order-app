"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import type { ActionItem } from "./Header";
import { MobileDrawer } from "./MobileDrawer";

export function AppShell({
  displayName,
  roleLabel,
  isAdmin,
  actionItems,
  children,
}: {
  displayName: string;
  roleLabel: string;
  isAdmin: boolean;
  actionItems: ActionItem[];
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="h-screen flex overflow-hidden">
      <Sidebar />
      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <Header
          displayName={displayName}
          roleLabel={roleLabel}
          isAdmin={isAdmin}
          actionItems={actionItems}
          onMobileMenu={() => setDrawerOpen(true)}
        />
        <main id="app-main" className="flex-1 min-w-0 min-h-0 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
