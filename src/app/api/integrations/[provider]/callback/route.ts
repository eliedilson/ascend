import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { fitbitExchange } from "@/lib/integrations/fitbit";
import { isOAuthProvider, providerReady } from "@/lib/integrations/providers";
import { stravaExchange } from "@/lib/integrations/strava";
import { syncProvider } from "@/lib/integrations/sync";
import { requestOrigin } from "@/lib/origin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Strava or Fitbit sends the person back here with a one-time code. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const origin = requestOrigin(request);
  if (!isOAuthProvider(provider)) return NextResponse.json({ error: "Unknown app." }, { status: 404 });
  const cookieName = `ascend_oauth_${provider}`;
  const back = (query: string) => {
    const response = NextResponse.redirect(`${origin}/profile/integrations?${query}&app=${provider}`, { status: 303 });
    response.cookies.set(cookieName, "", { maxAge: 0, path: `/api/integrations/${provider}` });
    return response;
  };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login?next=/profile/integrations`, { status: 303 });

  const q = request.nextUrl.searchParams;
  const expected = request.cookies.get(cookieName)?.value ?? "";
  const state = q.get("state") ?? "";
  if (!expected || !state || !same(expected, state)) return back("error=state");
  if (q.get("error")) return back("error=denied");
  const code = q.get("code");
  if (!code || code.length > 500) return back("error=failed");
  // Strava lets people untick permissions; without activities there is nothing to import.
  if (provider === "strava" && !(q.get("scope") ?? "").split(",").includes("activity:read")) return back("error=scope");

  const admin = createAdminClient();
  if (!admin || !providerReady(provider)) return back("error=not_configured");

  try {
    const redirectUri = `${origin}/api/integrations/${provider}/callback`;
    let result: { tokens: { access_token: string; refresh_token: string | null; expires_at: string | null }; externalId: string; name: string };
    if (provider === "strava") {
      result = await stravaExchange(code);
    } else {
      const fitbit = await fitbitExchange(code, redirectUri);
      if (!fitbit.scopes.includes("activity") && !fitbit.scopes.includes("sleep")) return back("error=scope");
      result = fitbit;
    }
    const { error } = await admin.rpc("save_integration", {
      p_user: user.id,
      p_provider: provider,
      p_external_id: result.externalId,
      p_name: result.name,
      p_access: result.tokens.access_token,
      p_refresh: result.tokens.refresh_token,
      p_expires: result.tokens.expires_at,
    });
    if (error) return back(error.code === "P0001" ? "error=taken" : "error=failed");
  } catch {
    return back("error=failed");
  }

  // First import straight away, so the page they land on already shows something.
  await syncProvider(admin, user.id, provider).catch(() => undefined);
  return back("connected=1");
}
