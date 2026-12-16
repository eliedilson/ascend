import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { fitbitAuthorizeUrl } from "@/lib/integrations/fitbit";
import { isOAuthProvider, providerReady } from "@/lib/integrations/providers";
import { stravaAuthorizeUrl } from "@/lib/integrations/strava";
import { requestOrigin } from "@/lib/origin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Starts the sign-in with Strava or Fitbit. The state cookie ties the answer to this browser. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const origin = requestOrigin(request);
  const back = (query: string) => NextResponse.redirect(`${origin}/profile/integrations?${query}`, { status: 303 });
  if (!isOAuthProvider(provider)) return NextResponse.json({ error: "Unknown app." }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login?next=/profile/integrations`, { status: 303 });
  if (!providerReady(provider)) return back(`error=not_configured&app=${provider}`);

  const state = randomBytes(24).toString("base64url");
  const redirectUri = `${origin}/api/integrations/${provider}/callback`;
  const url = provider === "strava" ? stravaAuthorizeUrl(redirectUri, state) : fitbitAuthorizeUrl(redirectUri, state);
  const response = NextResponse.redirect(url, { status: 303 });
  response.cookies.set(`ascend_oauth_${provider}`, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    maxAge: 600,
    path: `/api/integrations/${provider}`,
  });
  return response;
}
