-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- Adds a lightweight "current owner" field to mail_orders — whoever it's on
-- the desk of right now, so a teammate can hand an order off to someone
-- else and it's clear whose job it is to move it forward next. This is
-- NOT a permissions gate — any signed-in teammate may assign or reassign
-- any order regardless of role, same as before. Role-based editing rights
-- are unaffected.

alter table public.mail_orders
  add column assignee_id uuid references auth.users (id) on delete set null;

create index mail_orders_assignee_idx on public.mail_orders (assignee_id);
