import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

const PUBLIC = new Set(["/today", "/resources", "/login", "/signup", "/forgot", "/terms", "/privacy", "/disclaimer"]);
const SIGNED_OUT_ONLY = new Set(["/login", "/signup", "/forgot"]);

// Refreshes the Supabase session on every request and sends signed-out visitors to /signup first.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;
  const path = request.nextUrl.pathname;

  // Public pages: the daily page, the resource guide, the legal pages, and the pages for signing
  // in, signing up and resetting a password. Everything else needs an account, and a visitor's
  // first stop is the sign-up page, which links to sign-in for returning members.
  const isPublic = PUBLIC.has(path) || path === "/auth/confirm";
  if (path === "/") return NextResponse.redirect(new URL(signedIn ? "/today" : "/signup", request.url));
  if (!signedIn && !isPublic) {
    return NextResponse.redirect(new URL("/signup", request.url));
  }
  if (signedIn && SIGNED_OUT_ONLY.has(path)) {
    return NextResponse.redirect(new URL("/journal", request.url));
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp)$).*)"],
};
