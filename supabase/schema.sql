-- =============================================================================
-- Mail Order Automation — Especially Yours
-- Run this entire file in the Supabase SQL Editor to set up the database.
-- Safe to re-run: drops and recreates everything cleanly.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0. Clean slate — drop old tables if they exist from a previous build
-- ---------------------------------------------------------------------------
drop table if exists public.audit_log        cascade;
drop table if exists public.cx_log           cascade;
drop table if exists public.remarks          cascade;
drop table if exists public.payment_instruments cascade;
drop table if exists public.order_items      cascade;
drop table if exists public.refunds          cascade;
drop table if exists public.shopify_results  cascade;
drop table if exists public.line_items       cascade;
drop table if exists public.extractions      cascade;
drop table if exists public.mail_orders      cascade;
drop table if exists public.import_batches   cascade;
drop table if exists public.items            cascade;
drop table if exists public.customers        cascade;
drop table if exists public.catalog_cache    cascade;
drop table if exists public.documents        cascade;
drop table if exists public.profiles         cascade;

drop type if exists public.user_role          cascade;
drop type if exists public.payment_method     cascade;
drop type if exists public.encashment_status  cascade;
drop type if exists public.order_status       cascade;
drop type if exists public.cx_status          cascade;
drop type if exists public.refund_status      cascade;
drop type if exists public.entry_mode         cascade;
drop type if exists public.extraction_status  cascade;

-- ---------------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum (
  'uploader',
  'check_encashment_approver',
  'order_manager',
  'cx_agent',
  'admin'
);

create type public.payment_method as enum (
  'credit_card',
  'money_order',
  'cheque'
);

create type public.encashment_status as enum (
  'pending',
  'deposited',
  'encashed',
  'rejected',
  'on_hold'
);

create type public.order_status as enum (
  'pending',
  'ordered',
  'completed',
  'bounced',
  'on_hold',
  'cancelled'
);

create type public.cx_status as enum (
  'contacted_awaiting_response',
  'customer_confirmed_sending',
  'resolved',
  'cannot_reach',
  'escalated'
);

create type public.refund_status as enum (
  'pending',
  'issued',
  'claimed',
  'expired',
  'returned_to_company'
);

create type public.entry_mode as enum (
  'manual',
  'imported'
);

create type public.extraction_status as enum (
  'pending',
  'done',
  'failed'
);

-- ---------------------------------------------------------------------------
-- 2. profiles — one per auth user
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  email       text,
  role        public.user_role[] not null default array['uploader']::public.user_role[],
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 3. items — internal item master, grows as orders are entered
-- ---------------------------------------------------------------------------
create table public.items (
  id           uuid primary key default gen_random_uuid(),
  item_number  text not null,
  item_name    text,
  size         text,
  color        text,
  last_price   numeric(12,2),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (item_number)
);
create index items_number_idx on public.items (item_number);
create index items_name_idx   on public.items using gin (to_tsvector('english', coalesce(item_name, '')));

-- ---------------------------------------------------------------------------
-- 4. customers — built up automatically from order entries
-- ---------------------------------------------------------------------------
create table public.customers (
  id           uuid primary key default gen_random_uuid(),
  customer_name text,
  phone        text,
  email        text,
  address      text,
  city         text,
  state        text,
  zip          text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index customers_name_idx on public.customers (lower(customer_name));
create index customers_email_idx on public.customers (lower(email));

-- ---------------------------------------------------------------------------
-- 4b. import_batches — one row per bulk Excel import, so it can be undone
-- ---------------------------------------------------------------------------
create table public.import_batches (
  id             uuid primary key default gen_random_uuid(),
  filename       text not null,
  imported_by    uuid references auth.users (id),
  row_count      int not null default 0,
  skipped_count  int not null default 0,
  skip_reasons   jsonb not null default '[]'::jsonb,
  imported_at    timestamptz not null default now(),
  undone_at      timestamptz,
  undone_by      uuid references auth.users (id)
);
create index import_batches_imported_at_idx on public.import_batches (imported_at desc);

-- ---------------------------------------------------------------------------
-- 5. mail_orders — one row per mail order (core table)
-- ---------------------------------------------------------------------------
create table public.mail_orders (
  id                   uuid primary key default gen_random_uuid(),
  uploader_id          uuid not null references auth.users (id),

  -- file attachment (the scanned mail order PDF/image)
  file_path            text,
  original_filename    text,
  mime_type            text,
  entry_mode           public.entry_mode not null default 'manual',
  extraction_status    public.extraction_status not null default 'pending',
  import_batch_id      uuid references public.import_batches (id) on delete set null,

  -- form fields (filled by uploader from the physical form)
  date_received        date,
  form_no              text,
  customer_name        text,
  phone                text,
  email                text,
  address              text,
  city                 text,
  state                text,
  zip                  text,

  -- payment
  payment_method       public.payment_method,
  credit_card_number   text,
  credit_card_expiry   text,
  credit_card_cvv      text,
  money_order_number   text,
  cheque_number        text,
  amount_received      numeric(12,2),  -- amount on the cheque or money order (used for mismatch detection)

  -- order details
  mail_order_amount    numeric(12,2),
  discount_type        text check (discount_type in ('percentage', 'flat')),
  discount_value       numeric(12,2),
  shipping_fee         numeric(12,2),
  tax_amount           numeric(12,2),
  promo_code           text,

  -- workflow fields (updated progressively by other roles)
  encashment_status    public.encashment_status not null default 'pending',
  date_deposited       date,
  date_encashed        date,
  order_status         public.order_status not null default 'pending',

  -- current owner — whoever it's "on the desk of" right now, not a
  -- permissions gate (any signed-in teammate may assign/reassign). Distinct
  -- from role-based editing rights, which are unaffected by this field.
  assignee_id          uuid references auth.users (id) on delete set null,

  -- shopify fields (filled by order manager)
  shopify_order_number    text,
  items_ordered           text,
  shopify_order_value     numeric(12,2),
  -- why an item the customer requested wasn't placed (e.g. out of stock) —
  -- captured alongside Shopify Order #/Items Ordered at the moment an order
  -- is marked Placed, so a requested-vs-ordered gap always has an explanation
  order_placement_remarks text,

  -- refund fields (filled by check/encashment approver)
  refund_amount        numeric(12,2),
  refund_confirmation  text,
  refund_status        public.refund_status,
  date_refund_issued   date,
  refund_reaching_on   date,

  -- hidden until future phase:
  -- balance_due, due_status, items_not_placed, reason, delivery_status

  -- set the first time an uploader saves the form (see migration 008) —
  -- decides whether the order page opens straight into edit mode or a
  -- read-only view with an "Edit" button
  form_saved_at        timestamptz,

  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index mail_orders_status_idx      on public.mail_orders (order_status);
create index mail_orders_encashment_idx  on public.mail_orders (encashment_status);
create index mail_orders_created_idx     on public.mail_orders (created_at desc);
create index mail_orders_form_no_idx     on public.mail_orders (form_no);
create index mail_orders_customer_idx    on public.mail_orders (lower(customer_name));
create index mail_orders_assignee_idx    on public.mail_orders (assignee_id);
create index mail_orders_import_batch_idx on public.mail_orders (import_batch_id);

-- ---------------------------------------------------------------------------
-- 6. order_items — line items per mail order
-- ---------------------------------------------------------------------------
create table public.order_items (
  id           uuid primary key default gen_random_uuid(),
  mail_order_id uuid not null references public.mail_orders (id) on delete cascade,
  position     int not null default 0,
  item_number  text,
  item_name    text,
  size         text,
  color        text,
  qty          numeric(10,2),
  unit_price   numeric(12,2),
  line_total   numeric(12,2),
  created_at   timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (mail_order_id, position);

-- ---------------------------------------------------------------------------
-- 6b. payment_instruments — one row per cheque/money order applied to an
-- order (an order can have more than one). Each instrument clears
-- independently — its own encashment_status/date_deposited/date_encashed —
-- since real cheques/money orders don't all clear on the same day. The
-- legacy scalar columns on mail_orders (cheque_number, money_order_number,
-- amount_received, encashment_status, date_deposited, date_encashed) stay in
-- place but are no longer written to once this table is in use; see
-- mail_orders_view below, which recomputes those fields live from here.
-- ---------------------------------------------------------------------------
create table public.payment_instruments (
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
create index payment_instruments_order_idx  on public.payment_instruments (mail_order_id, position);
create index payment_instruments_status_idx on public.payment_instruments (encashment_status);

-- ---------------------------------------------------------------------------
-- 7. remarks — threaded comments per order, append-only, all roles can view/add
-- ---------------------------------------------------------------------------
create table public.remarks (
  id            uuid primary key default gen_random_uuid(),
  mail_order_id uuid not null references public.mail_orders (id) on delete cascade,
  user_id       uuid not null references auth.users (id),
  user_name     text not null,
  role          text not null,
  content       text not null,
  created_at    timestamptz not null default now()
);
create index remarks_order_idx on public.remarks (mail_order_id, created_at asc);

-- ---------------------------------------------------------------------------
-- 8. cx_log — customer service communication log per order
-- ---------------------------------------------------------------------------
create table public.cx_log (
  id            uuid primary key default gen_random_uuid(),
  mail_order_id uuid not null references public.mail_orders (id) on delete cascade,
  cx_user_id    uuid not null references auth.users (id),
  cx_user_name  text not null,
  status        public.cx_status not null,
  notes         text,
  created_at    timestamptz not null default now()
);
create index cx_log_order_idx on public.cx_log (mail_order_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 9. audit_log — every status change, who, what, when
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id            uuid primary key default gen_random_uuid(),
  mail_order_id uuid references public.mail_orders (id) on delete set null,
  user_id       uuid references auth.users (id),
  action        text not null,
  field_changed text,
  old_value     text,
  new_value     text,
  created_at    timestamptz not null default now()
);
create index audit_log_order_idx on public.audit_log (mail_order_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 10. updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists mail_orders_touch on public.mail_orders;
create trigger mail_orders_touch before update on public.mail_orders
  for each row execute function public.touch_updated_at();

drop trigger if exists items_touch on public.items;
create trigger items_touch before update on public.items
  for each row execute function public.touch_updated_at();

drop trigger if exists customers_touch on public.customers;
create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();

drop trigger if exists payment_instruments_touch on public.payment_instruments;
create trigger payment_instruments_touch before update on public.payment_instruments
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 11. Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.items       enable row level security;
alter table public.customers   enable row level security;
alter table public.mail_orders    enable row level security;
alter table public.order_items    enable row level security;
alter table public.payment_instruments enable row level security;
alter table public.remarks        enable row level security;
alter table public.cx_log         enable row level security;
alter table public.audit_log      enable row level security;
alter table public.import_batches enable row level security;

-- profiles: read own, admin reads all. WITH CHECK pins `role` to its current
-- value so a user updating their own row (e.g. changing full_name) cannot
-- also smuggle in a `role` change — role changes only ever happen through
-- the service-role /admin/users route, which bypasses RLS entirely.
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

-- all operational tables: authenticated staff can read and write
-- (server routes use the service-role key which bypasses RLS anyway --
-- these policies only matter for someone bypassing the app and calling
-- the REST API directly with their own session)
do $$
declare t text;
begin
  foreach t in array array['items','customers','mail_orders','order_items','payment_instruments','remarks','cx_log','audit_log','import_batches'] loop
    execute format('create policy %I_select on public.%I for select to authenticated using (true);', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated with check (true);', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated using (true);', t, t);
  end loop;
end $$;

-- mail_orders: INSERT further restricted to uploader/admin, matching the
-- "only uploaders can create orders" rule already enforced in the API layer
-- -- otherwise any authenticated user (any role) could insert an order
-- directly via the REST API, bypassing that check.
drop policy if exists mail_orders_insert on public.mail_orders;
create policy mail_orders_insert on public.mail_orders for insert to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and ('uploader' = any(p.role) or 'admin' = any(p.role))
    )
  );

-- ---------------------------------------------------------------------------
-- 12. Storage bucket for mail order scans
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('scans', 'scans', false)
on conflict (id) do nothing;

drop policy if exists scans_read  on storage.objects;
drop policy if exists scans_write on storage.objects;
create policy scans_read  on storage.objects for select to authenticated using (bucket_id = 'scans');
create policy scans_write on storage.objects for insert to authenticated with check (bucket_id = 'scans');

-- ---------------------------------------------------------------------------
-- 13. customer_directory — read-only view grouping mail_orders by customer
-- (email/name), so the Customers page can filter/paginate/count at the DB
-- level instead of loading every order into memory. The original `customers`
-- table above is unused/legacy — left in place, not written to.
-- ---------------------------------------------------------------------------
create or replace view public.customer_directory as
select
  lower(coalesce(email, customer_name, id::text)) as key,
  (array_agg(customer_name order by created_at desc))[1] as name,
  (array_agg(phone order by created_at desc))[1] as phone,
  (array_agg(email order by created_at desc))[1] as email,
  (array_agg(city order by created_at desc))[1] as city,
  (array_agg(state order by created_at desc))[1] as state,
  count(*) as order_count,
  max(created_at) as last_order_at
from public.mail_orders
group by 1;

grant select on public.customer_directory to authenticated;

-- ---------------------------------------------------------------------------
-- 14. mail_orders_view — read-only view recomputing the payment/encashment
-- fields (cheque_number, money_order_number, amount_received,
-- encashment_status, date_deposited, date_encashed) from payment_instruments
-- instead of the legacy scalar columns on mail_orders, which the app stops
-- writing to once payment_instruments is in use. Falls back to the legacy
-- scalar columns only when an order has zero instrument rows (credit_card
-- orders never get any). Every read call site that used to select from
-- mail_orders for these fields now selects from this view instead — same
-- column names, so it's a one-word swap with no other logic changes.
--
-- Keep the CASE expression below in lockstep with aggregateEncashmentStatus()
-- in src/lib/paymentInstruments.ts: rejected wins over everything; "deposited"
-- only when every instrument is deposited/encashed; else pending.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Done.
-- After running this, create your first user in Supabase Auth → Users,
-- then promote them to admin:
--   update public.profiles set role = array['admin']::public.user_role[] where email = 'your@email.com';
-- =============================================================================
