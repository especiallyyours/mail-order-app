import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";
import type { UserRole } from "@/lib/types";

export const runtime = "nodejs";

const VALID_ROLES: UserRole[] = ["uploader", "check_encashment_approver", "order_manager", "cx_agent", "admin"];

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: targetId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "admin")) return NextResponse.json({ error: "Admin only." }, { status: 403 });

  const body = await request.json() as { roles: string[] };
  const roles = (body.roles ?? []).filter((r): r is UserRole => VALID_ROLES.includes(r as UserRole));
  if (roles.length === 0) {
    return NextResponse.json({ error: "At least one valid role is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from("profiles").update({ role: roles }).eq("id", targetId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
