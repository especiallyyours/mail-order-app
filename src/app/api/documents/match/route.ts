import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasRole } from "@/lib/format";

export const runtime = "nodejs";

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

function ext(name: string, mime: string) {
  if (name.includes(".")) return name.split(".").pop()!.toLowerCase();
  if (mime === "application/pdf") return "pdf";
  return mime.split("/")[1] ?? "bin";
}

// Matches one scan file to an order by filename (minus extension) = Form No.
// Called once per file from the client — many small requests instead of one
// giant bulk upload, so a folder of hundreds of scans never hits a single
// request's size/time limits.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();
  if (!hasRole(profile?.role, "uploader")) {
    return NextResponse.json({ error: "Only uploaders can attach scans." }, { status: 403 });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return NextResponse.json({ status: "error", filename: file.name, error: "Not a PDF or image." });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ status: "error", filename: file.name, error: "File must be under 25 MB." });
  }

  // When a whole folder is selected (webkitdirectory), file.name comes
  // through as the relative path (e.g. "06_17_26/1514.pdf") rather than just
  // the basename — strip any directory component before deriving the Form
  // No, or every file in a subfolder fails to match.
  const basename = file.name.split(/[\\/]/).pop()!;
  const formNo = basename.replace(/\.[^./]+$/, "").trim();

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("mail_orders")
    .select("id, form_no, file_path")
    .eq("form_no", formNo)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ status: "unmatched", filename: file.name, formNo });
  }
  if (order.file_path) {
    return NextResponse.json({ status: "already_attached", filename: file.name, formNo, orderId: order.id });
  }

  const filePath = `${order.id}/scan.${ext(file.name, file.type)}`;
  const bytes = Buffer.from(await file.arrayBuffer());
  const { error: uploadErr } = await admin.storage
    .from("scans")
    .upload(filePath, bytes, { contentType: file.type, upsert: false });
  if (uploadErr) {
    return NextResponse.json({ status: "error", filename: file.name, formNo, error: uploadErr.message });
  }

  await admin.from("mail_orders").update({
    file_path: filePath,
    original_filename: file.name,
    mime_type: file.type,
  }).eq("id", order.id);

  await admin.from("audit_log").insert({
    mail_order_id: order.id,
    user_id: user.id,
    action: "scan_attached",
    new_value: file.name,
  });

  return NextResponse.json({ status: "matched", filename: file.name, formNo, orderId: order.id });
}
