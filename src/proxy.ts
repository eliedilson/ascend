import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// The last three are the installable app's own files: the browser fetches them without a session.
const PUBLIC_PATHS = ["/", "/login", "/signup", "/sw.js", "/offline.html", "/manifest.webmanifest", "/robots.txt", "/api/health", "/api/errors", "/privacy", "/terms"];

export async function proxy(request: NextRequest) {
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
  const isPublic = PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/auth/") || pathname.startsWith("/api/cron/");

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
