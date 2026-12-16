import "server-only";

import { fetchJson, localDate, oauthConfig, ProviderError, ReconnectError, type Activity, type Tokens } from "./providers";

type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: number; user_id?: string; scope?: string };

export function fitbitAuthorizeUrl(redirectUri: string, state: string): string {
  const c = oauthConfig("fitbit");
  const q = new URLSearchParams({ client_id: c.clientId, redirect_uri: redirectUri, response_type: "code", scope: "activity sleep", state });
  return `${c.web}/oauth2/authorize?${q}`;
}

const basic = () => {
  const c = oauthConfig("fitbit");
  return `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64")}`;
};

async function token(body: Record<string, string>): Promise<TokenResponse> {
  const c = oauthConfig("fitbit");
  const { status, data } = await fetchJson<TokenResponse>(
    `${c.api}/oauth2/token`,
    { method: "POST", headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: c.clientId, ...body }).toString() },
    "Fitbit",
  );
  if (status === 400 || status === 401) throw new ReconnectError("Fitbit no longer accepts this connection.");
  if (status !== 200 || !data?.access_token) throw new ProviderError("Fitbit did not complete the sign-in.");
  return data;
}

const toTokens = (t: TokenResponse): Tokens => ({
  access_token: t.access_token!,
  refresh_token: t.refresh_token ?? null,
  expires_at: t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : null,
});

export async function fitbitExchange(code: string, redirectUri: string): Promise<{ tokens: Tokens; externalId: string; name: string; scopes: string[] }> {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: redirectUri });
  if (!t.user_id) throw new ProviderError("Fitbit did not say which account this is.");
  return { tokens: toTokens(t), externalId: t.user_id, name: `Fitbit ${t.user_id}`, scopes: (t.scope ?? "").split(/\s+/).filter(Boolean) };
}

/** Fitbit refresh tokens work once: the new pair must be saved before anything else happens. */
export async function fitbitRefresh(refreshToken: string): Promise<Tokens> {
  return toTokens(await token({ refresh_token: refreshToken, grant_type: "refresh_token" }));
}

async function get<T>(path: string, accessToken: string): Promise<T | null> {
  const c = oauthConfig("fitbit");
  const { status, data } = await fetchJson<T>(`${c.api}${path}`, { headers: { Authorization: `Bearer ${accessToken}`, "Accept-Language": "en_GB" } }, "Fitbit");
  if (status === 401) throw new ReconnectError("Fitbit no longer accepts this connection.");
  // The person did not grant this kind of data; skip it without failing the rest.
  if (status === 403) return null;
  if (status === 429) throw new ProviderError("Fitbit is limiting requests right now. It will be tried again later.");
  if (status !== 200 || !data) throw new ProviderError("Fitbit did not return your data.");
  return data;
}

type FitbitActivity = { logId: number; activityName?: string; startTime?: string; activeDuration?: number; duration?: number; distance?: number; distanceUnit?: string; steps?: number };
type FitbitSleep = { logId: number; dateOfSleep?: string; minutesAsleep?: number; isMainSleep?: boolean };

export async function fitbitActivities(accessToken: string, since: Date): Promise<Activity[]> {
  const from = since.toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const out: Activity[] = [];

  const q = new URLSearchParams({ afterDate: from, sort: "asc", offset: "0", limit: "100" });
  const list = await get<{ activities?: FitbitActivity[] }>(`/1/user/-/activities/list.json?${q}`, accessToken);
  for (const a of list?.activities ?? []) {
    if (!a.logId || !a.startTime) continue;
    const miles = /mile/i.test(a.distanceUnit ?? "");
    out.push({
      external_id: `activity-${a.logId}`,
      kind: "workout",
      title: (a.activityName?.trim() || "Workout").slice(0, 200),
      occurred_on: localDate(a.startTime),
      minutes: Math.round(((a.activeDuration ?? a.duration ?? 0) / 60000) * 100) / 100,
      distance_km: Math.round((a.distance ?? 0) * (miles ? 1.609344 : 1) * 1000) / 1000,
      steps: Math.round(a.steps ?? 0),
    });
  }

  const sleep = await get<{ sleep?: FitbitSleep[] }>(`/1.2/user/-/sleep/date/${from}/${today}.json`, accessToken);
  for (const s of sleep?.sleep ?? []) {
    // Naps are left out: a sleep challenge is about the night.
    if (!s.logId || !s.dateOfSleep || s.isMainSleep === false) continue;
    const minutes = Math.round(s.minutesAsleep ?? 0);
    out.push({
      external_id: `sleep-${s.logId}`,
      kind: "sleep",
      title: `Slept ${Math.floor(minutes / 60)} h ${minutes % 60} min`,
      occurred_on: s.dateOfSleep.slice(0, 10),
      minutes,
    });
  }
  return out;
}

export async function fitbitRevoke(accessToken: string): Promise<void> {
  const c = oauthConfig("fitbit");
  await fetchJson(`${c.api}/oauth2/revoke`, { method: "POST", headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: accessToken }).toString() }, "Fitbit").catch(() => undefined);
}
