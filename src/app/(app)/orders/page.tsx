import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ImportButton } from "@/components/ImportButton";
import { OrdersTable } from "@/components/OrdersTable";
import { FilterBar } from "@/components/FilterBar";
import { Pagination } from "@/components/Pagination";
import { ORDER_META, ENCASHMENT_META, ITEM_FULFILLMENT_META, PAGE_SIZE, hasRole } from "@/lib/format";
import { computeOrderProgress } from "@/lib/orderProgress";
import type { OrderStatus, EncashmentStatus, ItemFulfillmentStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string; status?: string; encashment?: string; payment?: string; assignee?: string;
    fulfillment?: string; placed_from?: string; placed_to?: string;
    page?: string; sort?: string; dir?: string;
  }>;
}) {
  const {
    q, status, encashment, payment, assignee, fulfillment, placed_from, placed_to,
    page: pageParam, sort, dir,
  } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Wider select than the table needs — the extra fields (address, card/
  // cheque/money-order numbers, form_saved_at) feed computeOrderProgress
  // below and are stripped back out before rows reach the client component.
  let query = supabase
    .from("mail_orders_view")
    .select("id, form_no, date_received, customer_name, email, customer_id, phone, address, city, state, zip, payment_method, amount_received, mail_order_amount, credit_card_number, credit_card_cvv, money_order_number, cheque_number, encashment_status, order_status, extraction_status, assignee_id, refund_reaching_on, created_at, form_saved_at, placed_date", { count: "exact" });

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
  if (assignee) query = query.eq("assignee_id", assignee === "me" ? user!.id : assignee);
  if (placed_from) query = query.gte("placed_date", placed_from);
  if (placed_to) query = query.lte("placed_date", placed_to);

  // Item-level fulfillment filter — two-step, since it's a property of
  // order_items, not mail_orders_view itself: find which orders have at
  // least one item at that status, then filter down to those ids. Guard the
  // empty-match case explicitly — an unfiltered `.in("id", [])` would match
  // nothing as intended in PostgREST, but a sentinel makes that intent
  // explicit rather than relying on that behavior.
  if (fulfillment) {
    const { data: matches } = await supabase
      .from("order_items")
      .select("mail_order_id")
      .eq("fulfillment_status", fulfillment);
    const ids = [...new Set((matches ?? []).map(m => m.mail_order_id))];
    query = query.in("id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }

  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  // Independent reads — fire together instead of one round trip after another.
  const [{ data: profile }, { data: teammates }, { data: orders, count }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user!.id).single(),
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
    query,
  ]);
  const roles = profile?.role ?? ["uploader"];
  const orderRows = orders ?? [];
  const total = count ?? 0;
  const canUpload = hasRole(roles, "uploader");

  // Which of this page's orders have at least one line item — a single
  // batched lookup (not one query per row) feeds the "Items Requested" check
  // in computeOrderProgress below. Run alongside the duplicate-form_no check
  // below since both only need this page's already-fetched rows.
  const orderIds = orderRows.map(o => o.id);
  const formNos = [...new Set(orderRows.map(o => o.form_no).filter((f): f is string => !!f))];
  const [{ data: itemRows }, { data: formNoRows }] = await Promise.all([
    orderIds.length > 0
      ? supabase.from("order_items").select("mail_order_id").in("mail_order_id", orderIds)
      : Promise.resolve({ data: [] as { mail_order_id: string }[] }),
    // form_no has no DB uniqueness constraint, so two orders can end up with
    // the same value (re-scanned form, filename collision, manual typo).
    // Count occurrences across ALL orders sharing a form_no on this page —
    // not just this page — so the flag is correct even if the duplicate
    // lives elsewhere in the list.
    formNos.length > 0
      ? supabase.from("mail_orders").select("form_no").in("form_no", formNos)
      : Promise.resolve({ data: [] as { form_no: string }[] }),
  ]);
  const hasItemsSet = new Set((itemRows ?? []).map(i => i.mail_order_id));
  const formNoCounts = new Map<string, number>();
  for (const r of formNoRows ?? []) {
    formNoCounts.set(r.form_no, (formNoCounts.get(r.form_no) ?? 0) + 1);
  }
  const duplicateFormNos = new Set(
    [...formNoCounts.entries()].filter(([, count]) => count > 1).map(([formNo]) => formNo)
  );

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
    placed_date: o.placed_date,
    progress: computeOrderProgress(o, hasItemsSet.has(o.id)),
    isDuplicateFormNo: !!o.form_no && duplicateFormNos.has(o.form_no),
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
        params={{ q, status, encashment, payment, assignee, fulfillment, placed_from, placed_to, sort, dir }}
        searchPlaceholder="Search form no, customer, phone, email…"
        filters={[
          { key: "status", label: "Order Status", options: (Object.keys(ORDER_META) as OrderStatus[]).map(k => ({ value: k, label: ORDER_META[k].label })) },
          {
            key: "encashment", label: "Cheque Deposit",
            // "encashed" is a legacy alias for "deposited" (same label, same
            // meaning) kept only so old rows still render correctly — it's
            // deliberately excluded here so the filter doesn't offer two
            // identical "Deposited" options.
            options: (Object.keys(ENCASHMENT_META) as EncashmentStatus[])
              .filter(k => k !== "encashed")
              .map(k => ({ value: k, label: ENCASHMENT_META[k].label })),
          },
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
          {
            key: "fulfillment", label: "Item Fulfillment",
            options: (Object.keys(ITEM_FULFILLMENT_META) as ItemFulfillmentStatus[])
              .map(k => ({ value: k, label: ITEM_FULFILLMENT_META[k].label })),
          },
        ]}
        dateFilters={[{ key: "placed", label: "Placed" }]}
      />

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-12 text-center">
          <p className="font-[family-name:var(--font-display)] text-lg font-semibold">
            {q || status || encashment || payment || assignee || fulfillment || placed_from || placed_to ? "No matching orders" : "No orders yet"}
          </p>
          <p className="text-sm text-ink-soft mt-1">
            {q || status || encashment || payment || assignee || fulfillment || placed_from || placed_to ? "Try different filters." : "Upload a scan or import an Excel file to get started."}
          </p>
        </div>
      ) : (
        <>
          <OrdersTable rows={rows} canDelete={canUpload} teammates={teammates ?? []} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} params={{ q, status, encashment, payment, assignee, fulfillment, placed_from, placed_to, sort, dir }} />
        </>
      )}
    </div>
  );
}
