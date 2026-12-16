import "server-only";

import { fetchJson, localDate, oauthConfig, ProviderError, ReconnectError, type Activity, type Tokens } from "./providers";

type TokenResponse = { access_token?: string; refresh_token?: string; expires_at?: number; athlete?: { id?: number; firstname?: string; lastname?: string } };

export function stravaAuthorizeUrl(redirectUri: string, state: string): string {
  const c = oauthConfig("strava");
  const q = new URLSearchParams({ client_id: c.clientId, redirect_uri: redirectUri, response_type: "code", approval_prompt: "auto", scope: "activity:read", state });
  return `${c.web}/oauth/authorize?${q}`;
}

async function token(body: Record<string, string>): Promise<TokenResponse> {
  const c = oauthConfig("strava");
  const { status, data } = await fetchJson<TokenResponse>(
    `${c.web}/oauth/token`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_id: c.clientId, client_secret: c.clientSecret, ...body }) },
    "Strava",
  );
  if (status === 400 || status === 401) throw new ReconnectError("Strava no longer accepts this connection.");
  if (status !== 200 || !data?.access_token) throw new ProviderError("Strava did not complete the sign-in.");
  return data;
}

const toTokens = (t: TokenResponse): Tokens => ({
  access_token: t.access_token!,
  refresh_token: t.refresh_token ?? null,
  expires_at: t.expires_at ? new Date(t.expires_at * 1000).toISOString() : null,
});

export async function stravaExchange(code: string): Promise<{ tokens: Tokens; externalId: string; name: string }> {
  const t = await token({ code, grant_type: "authorization_code" });
  if (!t.athlete?.id) throw new ProviderError("Strava did not say which account this is.");
  return { tokens: toTokens(t), externalId: String(t.athlete.id), name: [t.athlete.firstname, t.athlete.lastname].filter(Boolean).join(" ") };
}

export async function stravaRefresh(refreshToken: string): Promise<Tokens> {
  return toTokens(await token({ refresh_token: refreshToken, grant_type: "refresh_token" }));
}

type StravaActivity = { id: number; name?: string; sport_type?: string; type?: string; start_date_local?: string; start_date?: string; moving_time?: number; distance?: number };

export async function stravaActivities(accessToken: string, since: Date): Promise<Activity[]> {
  const c = oauthConfig("strava");
  const out: Activity[] = [];
  for (let page = 1; page <= 5; page++) {
    const q = new URLSearchParams({ after: String(Math.floor(since.getTime() / 1000)), per_page: "100", page: String(page) });
    const { status, data } = await fetchJson<StravaActivity[]>(`${c.api}/athlete/activities?${q}`, { headers: { Authorization: `Bearer ${accessToken}` } }, "Strava");
    if (status === 401 || status === 403) throw new ReconnectError("Strava no longer accepts this connection.");
    if (status === 429) throw new ProviderError("Strava is limiting requests right now. It will be tried again later.");
    if (status !== 200 || !Array.isArray(data)) throw new ProviderError("Strava did not return your activities.");
    for (const a of data) {
      const when = a.start_date_local ?? a.start_date;
      if (!a.id || !when) continue;
      const sport = (a.sport_type ?? a.type ?? "Workout").replace(/([a-z])([A-Z])/g, "$1 $2");
      out.push({
        external_id: String(a.id),
        kind: "workout",
        title: `${a.name?.trim() || sport} (${sport})`.slice(0, 200),
        occurred_on: localDate(when),
        minutes: Math.round(((a.moving_time ?? 0) / 60) * 100) / 100,
        distance_km: Math.round((a.distance ?? 0)) / 1000,
      });
    }
    if (data.length < 100) break;
  }
  return out;
}

/** Tells Strava to forget ASCEND's access. Best effort: the connection is removed here either way. */
export async function stravaRevoke(accessToken: string): Promise<void> {
  const c = oauthConfig("strava");
  await fetchJson(`${c.web}/oauth/deauthorize`, { method: "POST", headers: { Authorization: `Bearer ${accessToken}` } }, "Strava").catch(() => undefined);
}
