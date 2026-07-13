-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- Tracks the first time an uploader saves an order's form data. The order
-- page uses this to decide whether to open straight into the editable form
-- (never saved yet — e.g. a freshly uploaded scan awaiting review) or into
-- a read-only view with an "Edit" button (already saved at least once).

alter table public.mail_orders
  add column form_saved_at timestamptz;
