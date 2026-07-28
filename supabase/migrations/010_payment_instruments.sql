-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- Adds per-instrument cheque/money-order tracking so one order can have
-- multiple cheques/money orders, each with its own encashment status and
-- dates, instead of the single scalar cheque_number/money_order_number/
-- amount_received/encashment_status/date_deposited/date_encashed on
-- mail_orders. Those columns stay in place (not dropped) but the app stops
-- writing to them after this migration — mail_orders_view recomputes their
-- equivalents live from payment_instruments for every existing read call site.

create table if not exists public.payment_instruments (
  id                uuid primary key default gen_random_uuid(),
  mail_order_id     uuid not null references public.mail_orders (id) on delete cascade,
  position          int not null default 0,
  instrument_type   public.payment_method not null check (instrument_type in ('money_order', 'cheque')),
  instrument_number text,
  amount            numeric(12,2),
  encashment_status public.encashment_status not null default 'pending',
  date_deposited    date,
  date_encashed     date,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists payment_instruments_order_idx  on public.payment_instruments (mail_order_id, position);
create index if not exists payment_instruments_status_idx on public.payment_instruments (encashment_status);

drop trigger if exists payment_instruments_touch on public.payment_instruments;
create trigger payment_instruments_touch before update on public.payment_instruments
  for each row execute function public.touch_updated_at();

alter table public.payment_instruments enable row level security;
drop policy if exists payment_instruments_select on public.payment_instruments;
drop policy if exists payment_instruments_insert on public.payment_instruments;
drop policy if exists payment_instruments_update on public.payment_instruments;
create policy payment_instruments_select on public.payment_instruments for select to authenticated using (true);
create policy payment_instruments_insert on public.payment_instruments for insert to authenticated with check (true);
create policy payment_instruments_update on public.payment_instruments for update to authenticated using (true);

-- Backfill: each existing order with a cheque or money order becomes
-- instrument #1. Guarded by a not-exists check so re-running finds nothing
-- to do the second time (same idempotency pattern as 001_import_batches.sql).
insert into public.payment_instruments
  (mail_order_id, position, instrument_type, instrument_number, amount,
   encashment_status, date_deposited, date_encashed, created_at)
select
  mo.id, 0, mo.payment_method,
  case mo.payment_method when 'cheque' then mo.cheque_number else mo.money_order_number end,
  mo.amount_received, mo.encashment_status, mo.date_deposited, mo.date_encashed, mo.created_at
from public.mail_orders mo
where mo.payment_method in ('cheque', 'money_order')
  and (
    (mo.payment_method = 'cheque' and mo.cheque_number is not null)
    or (mo.payment_method = 'money_order' and mo.money_order_number is not null)
  )
  and not exists (
    select 1 from public.payment_instruments pi where pi.mail_order_id = mo.id
  );

-- mail_orders_view — recomputes encashment_status/amount_received/dates/
-- cheque_number/money_order_number from payment_instruments, falling back to
-- the legacy scalar columns only when an order has zero instrument rows
-- (credit_card orders never get instruments). Keep this CASE expression in
-- lockstep with aggregateEncashmentStatus() in src/lib/paymentInstruments.ts.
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
  coalesce(pi.instrument_count, 0) as instrument_count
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
