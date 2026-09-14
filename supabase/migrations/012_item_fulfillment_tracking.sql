-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- Adds per-item fulfillment tracking (order_items.fulfillment_status,
-- order_items.qty_placed) and an order-level placed_date (mail_orders), for
-- orders that opt into the new item-level Order Placement flow. Purely
-- additive — every new column is nullable with no default, so all existing
-- order_items/mail_orders rows get NULL automatically. NO BACKFILL — do not
-- run any UPDATE against existing rows as part of or after this migration.
--
-- "Opted in" = at least one order_items row on the order has a non-null
-- fulfillment_status. See hasItemLevelTracking() in src/lib/format.ts —
-- every piece of app logic branches on it to decide old manual flow vs new
-- computed flow. order_status/refund_status enums are untouched by this
-- migration; order_status keeps writing 'pending'/'ordered'/'completed' as
-- before for legacy orders, and 'pending'/'completed' only for opted-in ones.

create type public.item_fulfillment_status as enum (
  'pending',
  'wro_created',
  'placed',
  'refund'
);

alter table public.order_items
  add column if not exists fulfillment_status public.item_fulfillment_status,
  add column if not exists qty_placed numeric(10,2);

alter table public.mail_orders
  add column if not exists placed_date date;

-- Partial index — stays tiny since only opted-in orders' items ever get a
-- non-null value here, regardless of how large order_items grows.
create index if not exists order_items_fulfillment_idx
  on public.order_items (mail_order_id, fulfillment_status)
  where fulfillment_status is not null;

create index if not exists mail_orders_placed_date_idx
  on public.mail_orders (placed_date);

-- mail_orders_view — same recompute logic as 011_customer_identity.sql's
-- version, with placed_date appended at the end (append-only; create or
-- replace view cannot reorder or insert among existing columns).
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
  mo.customer_id,
  mo.placed_date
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
