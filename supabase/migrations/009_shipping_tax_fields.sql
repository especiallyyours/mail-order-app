-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- Backs the new "Shipping" and "Tax" fields on the order review page's
-- Payment Summary — both are manually entered by the uploader and counted
-- into the order total alongside the existing discount.

alter table public.mail_orders
  add column shipping_fee numeric(12,2),
  add column tax_amount numeric(12,2);
