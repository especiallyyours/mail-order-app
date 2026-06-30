import { createClient } from "@supabase/supabase-js";

// Privileged server-only client using the service-role key. Bypasses RLS.
// NEVER import this into a Client Component. Used by route handlers for
// uploads, extraction writes, and audit logging.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
