-- Run this ONCE in the Supabase SQL Editor against the live project, then
-- run `npx tsx scripts/backfill-customers.ts --apply` immediately after —
-- until the backfill runs, customer_directory has nothing to show (every
-- order's customer_id starts null).
--
-- Turns "customer" into a real row instead of a per-order guess. Until now
-- a customer was inferred per mail_order as
-- lower(coalesce(email, customer_name, id)) (see the old customer_directory
-- view below) — the same real person split into two "customers" the moment
-- they had an email on one order and not another, or their name was typed
-- slightly differently. This reuses the existing (previously unused)
-- `customers` table as the real identity, and adds mail_orders.customer_id
-- pointing every order at one.

alter table public.mail_orders
  add column if not exists customer_id uuid references public.customers (id) on delete cascade;
create index if not exists mail_orders_customer_id_idx on public.mail_orders (customer_id);

-- mail_orders_view — same recompute logic as 010_payment_instruments.sql,
-- with customer_id appended to the selected columns (appended, not
-- inserted alongside the other customer fields, since `create or replace
-- view` cannot reorder or insert among a view's existing columns — only
-- add new ones at the end) so customer-scoped reads can filter by it and
-- pick up correct multi-instrument encashment status via this view instead
-- of raw mail_orders.
create or replace view public.mail_orders_view as
select
  mo.id, mo.uploader_id, mo.file_path, mo.original_filename, mo.mime_type,
  mo.entry_mode, mo.extraction_status, mo.import_batch_id,
  mo.date_received, mo.form_no, mo.customer_name, mo.phone, mo.email,
  mo.address, mo.city, mo.state, mo.zip,
  mo.payment_method, mo.credit_card_number, mo.credit_card_expiry, mo.credit_card_cvv,
  coalesce(pi.cheque_numbers, mo.cheque_number)           as cheque_number,
  coalesce(pi.money_order_numbers, mo.money_order_number) as money_order_number,
  coalesce(pi.amount_total, mo.amount_received)           as amount_received,
  mo.mail_order_amount, mo.discount_type, mo.discount_value,
  mo.shipping_fee, mo.tax_amount, mo.promo_code,
  case
    when pi.instrument_count is null or pi.instrument_count = 0 then mo.encashment_status
    when pi.any_rejected then 'rejected'::public.encashment_status
    when pi.all_cleared  then 'deposited'::public.encashment_status
    else 'pending'::public.encashment_status
  end as encashment_status,
  coalesce(pi.date_deposited_max, mo.date_deposited) as date_deposited,
  coalesce(pi.date_encashed_max,  mo.date_encashed)  as date_encashed,
  mo.order_status, mo.assignee_id,
  mo.shopify_order_number, mo.items_ordered, mo.shopify_order_value, mo.order_placement_remarks,
  mo.refund_amount, mo.refund_confirmation, mo.refund_status, mo.date_refund_issued, mo.refund_reaching_on,
  mo.form_saved_at, mo.created_at, mo.updated_at,
  coalesce(pi.instrument_count, 0) as instrument_count,
  mo.customer_id
from public.mail_orders mo
left join lateral (
  select
    count(*)                                                             as instrument_count,
    bool_or(p.encashment_status = 'rejected')                            as any_rejected,
    bool_and(p.encashment_status in ('deposited', 'encashed'))           as all_cleared,
    sum(p.amount)                                                        as amount_total,
    max(p.date_deposited)                                                as date_deposited_max,
    max(p.date_encashed)                                                 as date_encashed_max,
    string_agg(p.instrument_number, ', ') filter (where p.instrument_type = 'cheque')      as cheque_numbers,
    string_agg(p.instrument_number, ', ') filter (where p.instrument_type = 'money_order') as money_order_numbers
  from public.payment_instruments p
  where p.mail_order_id = mo.id
) pi on true;

grant select on public.mail_orders_view to authenticated;

-- customer_directory — now keyed by the real customers.id instead of a
-- derived string, so it's stable regardless of which fields any one order
-- happened to have filled in. Only customers with at least one linked
-- order are listed — never-saved bare scan-upload rows have no
-- customer_id yet and are naturally excluded, instead of cluttering the
-- directory as blank "—" rows the way the old per-row grouping did.
-- Dropped and recreated rather than `create or replace` — the old `key`
-- column was text (a derived string), the new one is uuid, and Postgres
-- refuses to change an existing view column's type in place.
drop view if exists public.customer_directory;
create view public.customer_directory as
select
  c.id as key,
  c.customer_name as name,
  c.phone,
  c.email,
  c.city,
  c.state,
  coalesce(stats.order_count, 0) as order_count,
  stats.last_order_at,
  stats.total_ordered
from public.customers c
join lateral (
  select
    count(*)                  as order_count,
    max(mo.created_at)        as last_order_at,
    sum(mo.mail_order_amount) as total_ordered
  from public.mail_orders mo
  where mo.customer_id = c.id
) stats on true
where stats.order_count > 0;

grant select on public.customer_directory to authenticated;
