import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_GATE_COOKIE, hashDemoPassword } from "@/lib/demoGate";

const PUBLIC_PATHS = ["/login", "/auth", "/demo-gate", "/api/demo-gate"];

// Refreshes the Supabase session on every request and redirects unauthenticated
// users to /login. If env vars aren't set yet (fresh clone), it passes through
// so the app still renders the setup notice instead of crashing.
export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Optional shared-password gate in front of the whole app — only active
  // when DEMO_GATE_PASSWORD is set (temporary public demo deploys).
  const gatePassword = process.env.DEMO_GATE_PASSWORD;
  const path = request.nextUrl.pathname;
  if (gatePassword && path !== "/demo-gate" && path !== "/api/demo-gate") {
    const cookieVal = request.cookies.get(DEMO_GATE_COOKIE)?.value;
    const expected = await hashDemoPassword(gatePassword);
    if (cookieVal !== expected) {
      const gateUrl = request.nextUrl.clone();
      gateUrl.pathname = "/demo-gate";
      gateUrl.search = "";
      return NextResponse.redirect(gateUrl);
    }
  }

  let response = NextResponse.next({ request });

  if (!url || !anon) return response;

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const AUTH_CHECK_TIMEOUT_MS = 5000;
  const timeout = new Promise<"timeout">((resolve) =>
    setTimeout(() => resolve("timeout"), AUTH_CHECK_TIMEOUT_MS),
  );

  const result = await Promise.race([supabase.auth.getUser(), timeout]);

  if (result === "timeout") {
    console.error(
      `Supabase auth.getUser() timed out after ${AUTH_CHECK_TIMEOUT_MS}ms`,
    );
    return response;
  }

  const {
    data: { user },
  } = result;

  const isPublic = PUBLIC_PATHS.some((p) => path.startsWith(p));

  if (!user && !isPublic) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    return NextResponse.redirect(redirectUrl);
  }

  if (user && path === "/login") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/";
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}
