-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- The AI extraction and manual entry now capture the full credit card
-- number instead of just the last 4 digits, plus a CVV — so the column is
-- renamed to reflect what it actually holds, and a new column is added for
-- the CVV. Both are sensitive; access is limited the same way the rest of
-- mail_orders already is (RLS unchanged), and neither is exposed by the
-- customer-facing side of the app.

alter table public.mail_orders
  rename column credit_card_last4 to credit_card_number;

alter table public.mail_orders
  add column credit_card_cvv text;
