import { createClient } from "@/lib/supabase/server";
import { hasRole } from "@/lib/format";
import { DefaultDashboard } from "@/components/dashboard/DefaultDashboard";
import { ApproverDashboard } from "@/components/dashboard/ApproverDashboard";
import type { UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from("profiles").select("role, full_name").eq("id", user!.id).single();
  const roles = (profile?.role ?? ["uploader"]) as UserRole[];
  const displayName = profile?.full_name ?? null;
  const canUpload = hasRole(roles, "uploader");

  // UI-ROUTING decision (which dashboard layout to render) — deliberately NOT
  // using hasRole() here, since hasRole() treats "admin" as holding every role
  // for PERMISSION checks. An admin who doesn't literally hold the approver
  // role should still see the generic dashboard, not be redirected into a
  // specialized one they don't work day-to-day.
  //
  // Precedence: if the user literally holds check_encashment_approver, they
  // see the approver dashboard first, regardless of any other roles they also
  // hold (only one specialized dashboard exists so far). Revisit this rule
  // when a second specialized dashboard (order_manager, cx_agent, uploader)
  // is added.
  const isApprover = roles.includes("check_encashment_approver");

  if (isApprover) {
    return (
      <ApproverDashboard
        supabase={supabase}
        displayName={displayName}
        canUpload={canUpload}
      />
    );
  }

  return (
    <DefaultDashboard
      supabase={supabase}
      displayName={displayName}
      canUpload={canUpload}
    />
  );
}
