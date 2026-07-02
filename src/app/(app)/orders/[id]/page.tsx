import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { OrderClient } from "@/components/review/OrderClient";
import type { UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ extracted?: string }>;
}) {
  const { id } = await params;
  const { extracted } = await searchParams;

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: order } = await supabase.from("mail_orders").select("*").eq("id", id).single();
  if (!order) notFound();

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const role = (profile?.role ?? ["uploader"]) as UserRole[];

  const { data: items } = await supabase
    .from("order_items").select("*").eq("mail_order_id", id).order("position");

  // Signed URL for the scan
  let scanUrl: string | null = null;
  if (order.file_path) {
    const admin = createAdminClient();
    const { data: signed } = await admin.storage.from("scans").createSignedUrl(order.file_path, 3600);
    scanUrl = signed?.signedUrl ?? null;
  }

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-5">
      <div className="flex items-center gap-3 mb-5">
        <Link href="/orders" className="eyebrow hover:text-ink transition-colors">← Orders</Link>
        <span className="text-line-strong">/</span>
        <span className="text-sm text-ink-soft truncate">
          {order.form_no || order.customer_name || "New Order"}
        </span>
      </div>

      {extracted === "1" && (
        <div className="mb-5 rounded-lg border border-teal/30 bg-teal-tint px-4 py-3 text-sm text-ink">
          Auto-filled from the scan by AI — please review the fields below before saving.
        </div>
      )}

      <OrderClient
        order={order}
        orderItems={items ?? []}
        scanUrl={scanUrl}
        role={role}
        userId={user!.id}
      />
    </div>
  );
}
