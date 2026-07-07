-- Run this ONCE in the Supabase SQL Editor against the live project.
-- (supabase/schema.sql is a fresh-install script — it drops and recreates
-- everything, so it can't be re-run against a database with real data.
-- This is the incremental version of the same change.)
--
-- Adds import-batch tracking so bulk Excel imports can be undone, then
-- backfills the one real import that already happened (2026-07-02,
-- "Mail Orders Data 2026 07-02.xlsx", 1074 orders) into a retroactive batch
-- so it shows up in Import History and can be undone/tested like any other.

create table if not exists public.import_batches (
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
create index if not exists import_batches_imported_at_idx on public.import_batches (imported_at desc);

alter table public.import_batches enable row level security;
drop policy if exists import_batches_select on public.import_batches;
drop policy if exists import_batches_insert on public.import_batches;
drop policy if exists import_batches_update on public.import_batches;
create policy import_batches_select on public.import_batches for select to authenticated using (true);
create policy import_batches_insert on public.import_batches for insert to authenticated with check (true);
create policy import_batches_update on public.import_batches for update to authenticated using (true);

alter table public.mail_orders
  add column if not exists import_batch_id uuid references public.import_batches (id) on delete set null;
create index if not exists mail_orders_import_batch_idx on public.mail_orders (import_batch_id);

-- Backfill: group the already-imported orders (imported before this feature
-- existed) into one retroactive batch. Safe to run even if it's already been
-- run once — the WHERE clause only matches rows not yet assigned to a batch,
-- so re-running finds nothing to do the second time.
with new_batch as (
  insert into public.import_batches (filename, imported_by, row_count, imported_at)
  select
    'Mail Orders Data 2026 07-02.xlsx',
    '8ce61f16-8860-4ff2-bd53-1a3ccd24687f'::uuid,
    count(*),
    min(created_at)
  from public.mail_orders
  where entry_mode = 'imported' and import_batch_id is null
  having count(*) > 0
  returning id
)
update public.mail_orders
set import_batch_id = new_batch.id
from new_batch
where entry_mode = 'imported' and import_batch_id is null;
