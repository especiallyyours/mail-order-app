"use client";

import { useState } from "react";
import type { UserRole } from "@/lib/types";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { MobileDrawer } from "./MobileDrawer";

type RefundAlert = {
  id: string;
  form_no: string | null;
  customer_name: string | null;
  refund_reaching_on: string | null;
};

export function AppShell({
  role,
  displayName,
  roleLabel,
  isAdmin,
  refundAlerts,
  children,
}: {
  role: UserRole;
  displayName: string;
  roleLabel: string;
  isAdmin: boolean;
  refundAlerts: RefundAlert[];
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="min-h-screen flex">
      <Sidebar role={role} />
      <MobileDrawer role={role} open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          displayName={displayName}
          roleLabel={roleLabel}
          isAdmin={isAdmin}
          refundAlerts={refundAlerts}
          onMobileMenu={() => setDrawerOpen(true)}
        />
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
