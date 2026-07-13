import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ImportButton } from "@/components/ImportButton";
import { OrdersTable } from "@/components/OrdersTable";
import { FilterBar } from "@/components/FilterBar";
import { Pagination } from "@/components/Pagination";
import { ORDER_META, ENCASHMENT_META, PAGE_SIZE, hasRole } from "@/lib/format";
import type { OrderStatus, EncashmentStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; encashment?: string; payment?: string; assignee?: string; page?: string }>;
}) {
  const { q, status, encashment, payment, assignee, page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let query = supabase
    .from("mail_orders")
    .select("id, form_no, date_received, customer_name, email, phone, payment_method, mail_order_amount, encashment_status, order_status, extraction_status, assignee_id, refund_reaching_on, created_at", { count: "exact" })
    .order("created_at", { ascending: false });

  if (q && q.trim()) {
    const term = q.trim();
    query = query.or(
      `form_no.ilike.%${term}%,customer_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`
    );
  }
  if (status) query = query.eq("order_status", status);
  if (encashment) query = query.eq("encashment_status", encashment);
  if (payment) query = query.eq("payment_method", payment);
  if (assignee) query = query.eq("assignee_id", assignee === "me" ? user!.id : assignee);

  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  // Independent reads — fire together instead of one round trip after another.
  const [{ data: profile }, { data: teammates }, { data: orders, count }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user!.id).single(),
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
    query,
  ]);
  const roles = profile?.role ?? ["uploader"];
  const rows = orders ?? [];
  const total = count ?? 0;
  const canUpload = hasRole(roles, "uploader");

  return (
    <div className="w-full max-w-[1800px] mx-auto px-6 py-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <p className="eyebrow">Mail Orders</p>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold mt-0.5">Orders</h1>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canUpload && (
            <>
              <Link
                href="/orders/new"
                className="rounded-md bg-teal text-white px-4 py-2 text-sm font-medium hover:bg-teal-hover transition-colors"
              >
                + New Order
              </Link>
              <ImportButton />
            </>
          )}
          <a
            href="/api/export"
            className="rounded-md border border-line-strong px-4 py-2 text-sm font-medium hover:bg-paper transition-colors"
          >
            Export CSV
          </a>
        </div>
      </div>

      <FilterBar
        params={{ q, status, encashment, payment, assignee }}
        searchPlaceholder="Search form no, customer, phone, email…"
        filters={[
          { key: "status", label: "Order Status", options: (Object.keys(ORDER_META) as OrderStatus[]).map(k => ({ value: k, label: ORDER_META[k].label })) },
          { key: "encashment", label: "Cheque Deposit", options: (Object.keys(ENCASHMENT_META) as EncashmentStatus[]).map(k => ({ value: k, label: ENCASHMENT_META[k].label })) },
          { key: "payment", label: "Payment", options: [
            { value: "credit_card", label: "Card" },
            { value: "money_order", label: "Money Order" },
            { value: "cheque", label: "Cheque" },
          ] },
          { key: "assignee", label: "Assigned To", options: [
            { value: "me", label: "Me" },
            ...(teammates ?? [])
              .filter(t => t.id !== user!.id)
              .map(t => ({ value: t.id, label: t.full_name || t.email || "Someone" })),
          ] },
        ]}
      />

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-12 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-semibold">
            {q || status || encashment || payment || assignee ? "No matching orders" : "No orders yet"}
          </p>
          <p className="text-sm text-ink-soft mt-1">
            {q || status || encashment || payment || assignee ? "Try different filters." : "Upload a scan or import an Excel file to get started."}
          </p>
        </div>
      ) : (
        <>
          <OrdersTable rows={rows} canDelete={canUpload} teammates={teammates ?? []} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={{ q, status, encashment, payment, assignee }} />
        </>
      )}
    </div>
  );
}
