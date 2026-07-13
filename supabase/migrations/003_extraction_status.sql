-- Run this ONCE in the Supabase SQL Editor against the live project.
--
-- Adds extraction_status to mail_orders so AI reading can happen in the
-- background after a scan is saved (instead of blocking the upload),
-- without losing the ability to tell "still reading" apart from "failed to
-- read, please fill in manually" — previously both looked identical (blank
-- fields, no signal either way).

create type public.extraction_status as enum ('pending', 'done', 'failed');

alter table public.mail_orders
  add column extraction_status public.extraction_status not null default 'pending';

-- Existing rows already have their fields filled (or intentionally blank
-- from a prior extraction failure) — there's nothing left to read in the
-- background for them, so backfill them all to "done" rather than leaving
-- every historical order stuck showing "Reading…".
update public.mail_orders set extraction_status = 'done';
