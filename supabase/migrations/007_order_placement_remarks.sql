-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- Adds a dedicated note captured alongside Shopify Order #/Items Ordered at
-- the moment an order is marked Placed — for explaining any gap between
-- what the customer requested and what actually got ordered (e.g. an item
-- was out of stock). Distinct from the general Remarks thread, which is an
-- open-ended conversation rather than a single placement-time note.

alter table public.mail_orders
  add column order_placement_remarks text;
