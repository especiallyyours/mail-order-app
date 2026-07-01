import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: orderId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data, error } = await supabase
    .from("remarks")
    .select("*")
    .eq("mail_order_id", orderId)
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ remarks: data ?? [] });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: orderId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles").select("full_name, role").eq("id", user.id).single();

  const body = await request.json() as { content: string };
  if (!body.content?.trim()) {
    return NextResponse.json({ error: "Remark cannot be empty." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.from("remarks").insert({
    mail_order_id: orderId,
    user_id: user.id,
    user_name: profile?.full_name ?? user.email ?? "Unknown",
    role: (profile?.role ?? ["uploader"]).join(", "),
    content: body.content.trim(),
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ remark: data });
}
