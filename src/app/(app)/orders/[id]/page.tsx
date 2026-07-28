import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { OrderClient } from "@/components/review/OrderClient";
import { computeOrderProgress } from "@/lib/orderProgress";
import type { UserRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;

  const supabase = await createClient();

  // order/items/instruments/teammates depend only on the route param, and
  // getUser() doesn't depend on any of them — all five fire together instead
  // of one round trip after another. The order itself comes from
  // mail_orders_view so its encashment_status/amount_received/etc. already
  // reflect the payment_instruments aggregate, not the frozen legacy columns.
  const [{ data: { user } }, { data: order }, { data: items }, { data: instruments }, { data: teammates }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("mail_orders_view").select("*").eq("id", id).single(),
    supabase.from("order_items").select("*").eq("mail_order_id", id).order("position"),
    supabase.from("payment_instruments").select("*").eq("mail_order_id", id).order("position"),
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
  ]);
  if (!order) notFound();

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const role = (profile?.role ?? ["uploader"]) as UserRole[];

  // Computed from the just-fetched (saved) order/items, not any in-flight
  // edit — so it only moves once the form is actually saved, same as the
  // Orders list.
  const progress = computeOrderProgress(order, (items ?? []).length > 0);

  // Signed URL for the scan
  let scanUrl: string | null = null;
  if (order.file_path) {
    const admin = createAdminClient();
    const { data: signed } = await admin.storage.from("scans").createSignedUrl(order.file_path, 3600);
    scanUrl = signed?.signedUrl ?? null;
  }

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-5">
      <div className="sticky top-0 z-10 -mx-6 px-6 h-12 mb-5 bg-paper border-b border-line flex items-center gap-3">
        <Link href="/orders" className="eyebrow hover:text-ink transition-colors">← Orders</Link>
        <span className="text-line-strong">/</span>
        <span className="text-sm text-ink-soft truncate">
          {order.form_no || order.customer_name || "New Order"}
        </span>
      </div>

      <OrderClient
        order={order}
        orderItems={items ?? []}
        paymentInstruments={instruments ?? []}
        scanUrl={scanUrl}
        role={role}
        userId={user!.id}
        teammates={teammates ?? []}
        progress={progress}
      />
    </div>
  );
}
