import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Protects /app/*: you must be signed in to Supabase, and (if OWNER_EMAIL is set)
 * be the owner. /demo and the landing page stay public.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const toLogin = (reason?: string) => {
    const u = request.nextUrl.clone();
    u.pathname = "/login";
    u.search = reason ? `?reason=${reason}` : "";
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
  const claims = data?.claims;
  if (!claims) return toLogin();
  const owner = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (owner && String(claims.email ?? "").toLowerCase() !== owner) {
    await supabase.auth.signOut();
    return toLogin("not-owner");
  }
  return response;
}

export const config = {
  matcher: ["/app/:path*"],
};
