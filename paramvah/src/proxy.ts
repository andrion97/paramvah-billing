import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Pages that need a signed-in user: /app/*, /onboarding and /admin.
 * Workspace membership and roles are checked by the database (Row Level Security), not here.
 * /demo, /login, /signup, /invite/* and the landing page stay public.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const toLogin = (reason?: string) => {
    const u = request.nextUrl.clone();
    const next = request.nextUrl.pathname + request.nextUrl.search;
    u.pathname = "/login";
    u.search = "";
    if (reason) u.searchParams.set("reason", reason);
    u.searchParams.set("next", next);
    return NextResponse.redirect(u);
  };
  if (!url || !key) return toLogin("not-configured");

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return toLogin();
  return response;
}

export const config = {
  matcher: ["/app/:path*", "/onboarding", "/admin"],
};
