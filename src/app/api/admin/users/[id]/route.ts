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

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: targetId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (user.id === targetId) return NextResponse.json({ error: "You can't remove your own account." }, { status: 400 });

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "admin")) return NextResponse.json({ error: "Admin only." }, { status: 403 });

  const admin = createAdminClient();

  // audit_log.user_id is nullable and purely informational (who did the
  // action), so it's cleared rather than left to block the delete — the
  // log rows themselves stay intact. Rows the user authored with meaning
  // of their own (uploaded orders, remarks, cx_log entries, import
  // batches) are NOT NULL and have no cascade, so those still hard-block
  // the delete below rather than being silently orphaned.
  await admin.from("audit_log").update({ user_id: null }).eq("user_id", targetId);

  const { error } = await admin.auth.admin.deleteUser(targetId);
  if (error) {
    // The admin API's error body for the underlying Postgres foreign-key
    // violation (uploads/remarks/cx_log referencing this user, none of
    // which cascade or null out) doesn't surface readable text through
    // this client — status 500 here is that case in practice, so it gets
    // a message an admin can act on instead of an empty one.
    const message = error.status === 500
      ? "Can't remove this user — they have order history (uploads, remarks, or CX log entries) tied to their account. Remove their roles instead of deleting the account."
      : error.message;
    return NextResponse.json({ error: message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
