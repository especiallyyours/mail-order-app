import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABELS, daysUntil } from "@/lib/format";
import type { UserRole } from "@/lib/types";
import { AppShell } from "@/components/shell/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return <SetupNotice />;
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles").select("full_name, role").eq("id", user.id).single();

  const displayName = profile?.full_name ?? user.email ?? "Staff";
  const role = (profile?.role ?? "uploader") as UserRole;
  const isAdmin = role === "admin";

  const { data: refundRows } = await supabase
    .from("mail_orders")
    .select("id, form_no, customer_name, refund_reaching_on")
    .not("refund_reaching_on", "is", null)
    .order("refund_reaching_on");

  const refundAlerts = (refundRows ?? []).filter((r) => {
    const d = daysUntil(r.refund_reaching_on);
    return d !== null && d <= 30 && d >= 0;
  }).slice(0, 8);

  return (
    <AppShell
      role={role}
      displayName={displayName}
      roleLabel={ROLE_LABELS[role]}
      isAdmin={isAdmin}
      refundAlerts={refundAlerts}
    >
      {children}
    </AppShell>
  );
}

function SetupNotice() {
  return (
    <div className="min-h-screen grid place-items-center p-8">
      <div className="max-w-md text-center">
        <p className="eyebrow">Setup Required</p>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-2">
          Add your Supabase keys
        </h1>
        <p className="text-ink-soft mt-3 leading-relaxed">
          Open <code className="font-mono text-ink">.env.local</code> and add your{" "}
          <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then restart.
        </p>
      </div>
    </div>
  );
}
