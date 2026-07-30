import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/types";

// Every page under (app)/ used to call auth.getUser() and re-query profiles
// for the same signed-in user separately from the layout — 2-3 redundant
// round trips to Supabase on every single navigation. React's cache()
// memoizes this per request (server-render pass), so the layout and the
// page it wraps share one result instead of asking twice.
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, profile: null };

  const { data: profile } = await supabase
    .from("profiles").select("full_name, role").eq("id", user.id).single();

  return {
    supabase,
    user,
    profile: profile ? { ...profile, role: (profile.role ?? ["uploader"]) as UserRole[] } : null,
  };
});
