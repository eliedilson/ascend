import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { INVITE_COOKIE, invitePath } from "@/lib/invite-link";

// The last three are the installable app's own files: the browser fetches them without a session.
const PUBLIC_PATHS = ["/", "/login", "/signup", "/sw.js", "/offline.html", "/manifest.webmanifest", "/robots.txt", "/api/health", "/api/errors", "/privacy", "/terms", "/contact", "/reminders/stop"];

/**
 * With two addresses on one site (the hosting one and your own), sign-in must begin on a
 * single one: the sign-in cookie belongs to a host, and Supabase returns people only to
 * addresses on its list. So the sign-in pages always open on the configured site address.
 */
function signInHome(request: NextRequest): URL | null {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!site || process.env.VERCEL_ENV === "preview") return null;
  if (request.method !== "GET" || !["/login", "/signup"].includes(request.nextUrl.pathname)) return null;
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase();
  let home: URL;
  try {
    home = new URL(site);
  } catch {
    return null;
  }
  if (!host || host === home.host.toLowerCase() || home.protocol !== "https:") return null;
  if (/^(localhost|127\.|\[::1\])/.test(host)) return null;
  const target = new URL(request.nextUrl.pathname + request.nextUrl.search, home);
  return target;
}

export async function proxy(request: NextRequest) {
  const home = signInHome(request);
  if (home) return NextResponse.redirect(home);

  // If the app's /auth/callback URL is not in Supabase's redirect allow-list, Supabase
  // sends the browser to the Site URL instead, with the sign-in code (or an error) on
  // the home page. Hand those to the callback route so the sign-in still completes.
  if (request.nextUrl.pathname === "/") {
    const params = request.nextUrl.searchParams;
    if (params.has("code") || (params.has("token_hash") && params.has("type"))) {
      const target = request.nextUrl.clone();
      target.pathname = "/auth/callback";
      return NextResponse.redirect(target);
    }
    if (params.has("error") && params.has("error_description")) {
      const target = request.nextUrl.clone();
      target.pathname = "/login";
      target.search = "?error=link";
      return NextResponse.redirect(target);
    }
  }

  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Refreshes the session if needed and verifies it with the auth server.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  // The scheduled job has no session; it authenticates itself with CRON_SECRET.
  // An invite link can be read by anyone; it is also remembered, so it survives sign-up.
  const isInvite = pathname.startsWith("/join/");
  const isPublic = PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/auth/") || pathname.startsWith("/api/cron/") || isInvite;
  if (isInvite && request.method === "GET") {
    const by = request.nextUrl.searchParams.get("by");
    const invite = invitePath(pathname + (by ? `?by=${by}` : ""));
    if (invite) response.cookies.set(INVITE_COOKIE, invite, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", maxAge: 60 * 60 * 24 * 7, path: "/" });
  }

  const redirectTo = (path: string, next?: string) => {
    const target = request.nextUrl.clone();
    target.pathname = path;
    target.search = next ? `?next=${encodeURIComponent(next)}` : "";
    const redirect = NextResponse.redirect(target);
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    return redirect;
  };

  if (!user && !isPublic) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
    }
    return redirectTo("/login", pathname);
  }
  if (user && (pathname === "/" || pathname === "/login" || pathname === "/signup")) {
    return redirectTo("/dashboard");
  }

  return response;
}

export const config = {
  // pdfjs/ holds the PDF reader's own files (public/pdfjs: its two scripts, character tables and fonts): plain files, the same for everyone.
  matcher: ["/((?!_next/static|_next/image|pdfjs/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
