import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "./server";
import type { UserRole } from "@/lib/types";

export interface SessionProfile {
  full_name: string | null;
  role: UserRole[];
}

export interface Session {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: User;
  profile: SessionProfile;
}

// Memoized per render pass via React's cache(): the layout and the page both
// need the current user + role, and without this each one hits Supabase Auth
// and the profiles table separately. cache() collapses those into one call
// per request (a fresh cache is created for every request, so there's no
// cross-user leakage).
export const getSession = cache(async (): Promise<Session> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .single();

  return {
    supabase,
    user,
    profile: {
      full_name: profile?.full_name ?? null,
      role: (profile?.role ?? ["uploader"]) as UserRole[],
    },
  };
});
