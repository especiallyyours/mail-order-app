import Link from "next/link";
import { getSession } from "@/lib/supabase/session";
import { ImportButton } from "@/components/ImportButton";
import { OrdersTable } from "@/components/OrdersTable";
import { FilterBar } from "@/components/FilterBar";
import { Pagination } from "@/components/Pagination";
import { ORDER_META, ENCASHMENT_META, REFUND_META, PAGE_SIZE, hasRole } from "@/lib/format";
import { computeOrderProgress } from "@/lib/orderProgress";
import type { OrderStatus, EncashmentStatus, RefundStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

// Only the values actually offered anywhere else in the app's status
// dropdowns (see format.ts) — bounced/on_hold/cancelled (order) and
// encashed/on_hold (encashment) have never been set on a single real order,
// so offering them as filter choices just adds noise with nothing to find.
const ORDER_STATUS_FILTER_VALUES: OrderStatus[] = ["pending", "ordered", "completed"];
const ENCASHMENT_FILTER_VALUES: EncashmentStatus[] = ["pending", "deposited", "rejected"];

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string; status?: string; encashment?: string; payment?: string; assignee?: string;
    refund?: string; amount?: string; from?: string; to?: string;
    page?: string; sort?: string; dir?: string;
  }>;
}) {
  const { q, status, encashment, payment, assignee, refund, amount, from, to, page: pageParam, sort, dir } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const { supabase, user, profile } = await getSession();

  // Wider select than the table needs — the extra fields (address, card/
  // cheque/money-order numbers, form_saved_at) feed computeOrderProgress
  // below and are stripped back out before rows reach the client component.
  let query = supabase
    .from("mail_orders_view")
    .select("id, form_no, date_received, customer_name, email, customer_id, phone, address, city, state, zip, payment_method, amount_received, mail_order_amount, credit_card_number, credit_card_cvv, money_order_number, cheque_number, encashment_status, order_status, extraction_status, assignee_id, refund_status, refund_reaching_on, created_at, form_saved_at", { count: "exact" });

  // Default (no explicit sort) is form_no descending — the same order the
  // "Form No" column header toggle produces.
  query = query.order("form_no", { ascending: dir === "asc", nullsFirst: false });

  if (q && q.trim()) {
    const term = q.trim();
    query = query.or(
      `form_no.ilike.%${term}%,customer_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`
    );
  }
  if (status) query = query.eq("order_status", status);
  if (encashment) query = query.eq("encashment_status", encashment);
  if (payment) query = query.eq("payment_method", payment);
  if (assignee === "unassigned") query = query.is("assignee_id", null);
  else if (assignee) query = query.eq("assignee_id", assignee === "me" ? user!.id : assignee);
  if (refund) query = query.eq("refund_status", refund);
  if (amount === "missing") query = query.is("mail_order_amount", null);
  if (from) query = query.gte("date_received", from);
  if (to) query = query.lte("date_received", to);

  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  // Independent reads — fire together instead of one round trip after another.
  const [{ data: teammates }, { data: orders, count }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
    query,
  ]);
  const roles = profile?.role ?? ["uploader"];
  const orderRows = orders ?? [];
  const total = count ?? 0;
  const canUpload = hasRole(roles, "uploader");

  // Which of this page's orders have at least one line item — a single
  // batched lookup (not one query per row) feeds the "Items Requested" check
  // in computeOrderProgress below.
  const orderIds = orderRows.map(o => o.id);
  const { data: itemRows } = orderIds.length > 0
    ? await supabase.from("order_items").select("mail_order_id").in("mail_order_id", orderIds)
    : { data: [] as { mail_order_id: string }[] };
  const hasItemsSet = new Set((itemRows ?? []).map(i => i.mail_order_id));

  // Only the fields the table actually renders (plus the computed progress)
  // reach the client component — card/cheque/money-order numbers and address
  // fields feed computeOrderProgress above but never need to leave the server.
  const rows = orderRows.map(o => ({
    id: o.id,
    form_no: o.form_no,
    date_received: o.date_received,
    customer_name: o.customer_name,
    email: o.email,
    customer_id: o.customer_id,
    payment_method: o.payment_method,
    mail_order_amount: o.mail_order_amount,
    encashment_status: o.encashment_status,
    order_status: o.order_status,
    extraction_status: o.extraction_status,
    assignee_id: o.assignee_id,
    refund_reaching_on: o.refund_reaching_on,
    progress: computeOrderProgress(o, hasItemsSet.has(o.id)),
  }));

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
        params={{ q, status, encashment, payment, assignee, refund, amount, from, to, sort, dir }}
        searchPlaceholder="Search form no, customer, phone, email…"
        dateRange={{ fromKey: "from", toKey: "to", label: "Received" }}
        filters={[
          { key: "status", label: "Order Status", options: ORDER_STATUS_FILTER_VALUES.map(k => ({ value: k, label: ORDER_META[k].label })) },
          { key: "encashment", label: "Cheque Deposit", options: ENCASHMENT_FILTER_VALUES.map(k => ({ value: k, label: ENCASHMENT_META[k].label })) },
          { key: "payment", label: "Payment", options: [
            { value: "credit_card", label: "Card" },
            { value: "money_order", label: "Money Order" },
            { value: "cheque", label: "Cheque" },
          ] },
          { key: "assignee", label: "Assigned To", options: [
            { value: "me", label: "Me" },
            { value: "unassigned", label: "Unassigned" },
            ...(teammates ?? [])
              .filter(t => t.id !== user!.id)
              .map(t => ({ value: t.id, label: t.full_name || t.email || "Someone" })),
          ] },
          { key: "refund", label: "Refund", options: (Object.keys(REFUND_META) as RefundStatus[]).map(k => ({ value: k, label: REFUND_META[k].label })) },
          { key: "amount", label: "Amount", options: [{ value: "missing", label: "Missing Amount" }] },
        ]}
      />

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-12 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-semibold">
            {q || status || encashment || payment || assignee || refund || amount || from || to ? "No matching orders" : "No orders yet"}
          </p>
          <p className="text-sm text-ink-soft mt-1">
            {q || status || encashment || payment || assignee || refund || amount || from || to ? "Try different filters." : "Upload a scan or import an Excel file to get started."}
          </p>
        </div>
      ) : (
        <>
          <OrdersTable rows={rows} canDelete={canUpload} teammates={teammates ?? []} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={{ q, status, encashment, payment, assignee, refund, amount, from, to, sort, dir }} />
        </>
      )}
    </div>
  );
}
