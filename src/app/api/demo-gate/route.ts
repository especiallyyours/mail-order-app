import { NextResponse } from "next/server";
import { DEMO_GATE_COOKIE, hashDemoPassword } from "@/lib/demoGate";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const form = await request.formData();
  const password = String(form.get("password") ?? "");
  const expected = process.env.DEMO_GATE_PASSWORD;

  const redirectUrl = new URL("/", request.url);
  const gateUrl = new URL("/demo-gate", request.url);

  if (!expected || password !== expected) {
    gateUrl.searchParams.set("error", "1");
    return NextResponse.redirect(gateUrl);
  }

  const res = NextResponse.redirect(redirectUrl);
  res.cookies.set(DEMO_GATE_COOKIE, await hashDemoPassword(expected), {
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    path: "/",
    maxAge: 60 * 60 * 24 * 14, // 14 days
  });
  return res;
}
