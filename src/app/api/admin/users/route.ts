import { NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import type { UserRole } from "@/lib/types";

export const runtime = "nodejs";

const VALID_ROLES: UserRole[] = ["uploader", "check_encashment_approver", "order_manager", "cx_agent", "admin"];

function generateTempPassword(): string {
  // 12 chars, URL-safe — readable enough to relay verbally or paste into chat.
  return crypto.randomBytes(9).toString("base64url");
}

// Creates a new teammate's account directly with a generated temporary
// password (shown once to the admin to share out-of-band), rather than
// emailing an invite link — this app has no invite-acceptance or
// password-reset page yet, so a magic-link flow would dead-end. The new
// account is immediately usable via the existing login page.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "admin")) return NextResponse.json({ error: "Admin only." }, { status: 403 });

  const body = await request.json() as { email?: string; fullName?: string; roles?: string[] };
  const email = body.email?.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
  }
  const roles = (body.roles ?? []).filter((r): r is UserRole => VALID_ROLES.includes(r as UserRole));
  if (roles.length === 0) {
    return NextResponse.json({ error: "At least one role is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const tempPassword = generateTempPassword();

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: body.fullName ? { full_name: body.fullName } : undefined,
  });
  if (createErr || !created.user) {
    return NextResponse.json({ error: createErr?.message ?? "Failed to create account." }, { status: 400 });
  }

  const { error: roleErr } = await admin.from("profiles").update({ role: roles }).eq("id", created.user.id);
  if (roleErr) return NextResponse.json({ error: roleErr.message }, { status: 500 });

  return NextResponse.json({ ok: true, email, tempPassword });
}
