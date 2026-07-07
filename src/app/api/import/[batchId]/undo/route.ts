import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ batchId: string }> }
) {
  const { batchId } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "uploader")) {
    return NextResponse.json({ error: "Only uploaders can undo an import." }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: batch } = await admin
    .from("import_batches").select("*").eq("id", batchId).single();
  if (!batch) return NextResponse.json({ error: "Import batch not found." }, { status: 404 });
  if (batch.undone_at) {
    return NextResponse.json({ error: "This import was already undone." }, { status: 409 });
  }

  const { error: deleteErr, count } = await admin
    .from("mail_orders")
    .delete({ count: "exact" })
    .eq("import_batch_id", batchId);
  if (deleteErr) return NextResponse.json({ error: deleteErr.message }, { status: 500 });

  await admin.from("import_batches")
    .update({ undone_at: new Date().toISOString(), undone_by: user.id })
    .eq("id", batchId);

  await admin.from("audit_log").insert({
    mail_order_id: null,
    user_id: user.id,
    action: "import_undone",
    old_value: batch.filename,
    new_value: `${count ?? batch.row_count} orders removed`,
  });

  return NextResponse.json({ ok: true, deleted: count ?? batch.row_count });
}
