-- Run this ONCE in the Supabase SQL Editor against the live project.
-- Idempotent — safe to run more than once (drops each policy before
-- recreating it).
--
-- Closes two write-side RLS gaps found during a pre-launch security pass.
-- Neither of these affects the app itself: every write the app makes goes
-- through the service-role client, which bypasses RLS entirely. These only
-- matter for someone bypassing the app UI and calling Supabase's REST API
-- directly with their own logged-in session.

-- 1. CRITICAL: profiles_update_self previously had no WITH CHECK, so a user
-- updating their own profile row (e.g. via a raw REST call) could also set
-- their own `role` column to anything, including ["admin"] -- a full
-- privilege escalation with no app-level gate to stop it. This pins `role`
-- to its current value on self-updates; role changes only happen through
-- the service-role /admin/users route from here on.
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

-- 2. mail_orders INSERT was open to any authenticated user regardless of
-- role. Restricted to uploader/admin, matching the app's own
-- "only uploaders can create orders" check.
drop policy if exists mail_orders_insert on public.mail_orders;
create policy mail_orders_insert on public.mail_orders for insert to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and ('uploader' = any(p.role) or 'admin' = any(p.role))
    )
  );
