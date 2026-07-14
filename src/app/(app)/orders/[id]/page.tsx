import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/supabase/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { OrderClient } from "@/components/review/OrderClient";

export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;

  const { supabase, user, profile } = await getSession();
  const role = profile.role;

  // order/items/teammates depend only on the route param — fire together
  // instead of one round trip after another.
  const [{ data: order }, { data: items }, { data: teammates }] = await Promise.all([
    supabase.from("mail_orders").select("*").eq("id", id).single(),
    supabase.from("order_items").select("*").eq("mail_order_id", id).order("position"),
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
  ]);
  if (!order) notFound();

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

      <OrderClient
        order={order}
        orderItems={items ?? []}
        scanUrl={scanUrl}
        role={role}
        userId={user.id}
        teammates={teammates ?? []}
      />
    </div>
  );
}
