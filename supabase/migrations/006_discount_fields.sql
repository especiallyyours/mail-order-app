-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- Backs the new "Payment Summary" discount field on the order review page —
-- an uploader can knock a percentage or a flat amount off the items
-- subtotal when computing the Mail Order Amount.

alter table public.mail_orders
  add column discount_type text check (discount_type in ('percentage', 'flat')),
  add column discount_value numeric(12,2);
