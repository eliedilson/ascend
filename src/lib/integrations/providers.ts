import "server-only";

export const PROVIDERS = ["strava", "fitbit", "openlibrary"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const OAUTH_PROVIDERS = ["strava", "fitbit"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const isProvider = (v: unknown): v is Provider => (PROVIDERS as readonly unknown[]).includes(v);
export const isOAuthProvider = (v: unknown): v is OAuthProvider => (OAUTH_PROVIDERS as readonly unknown[]).includes(v);

/** One imported item, in the shape the database stores. */
export type Activity = {
  external_id: string;
  kind: "workout" | "sleep" | "book";
  title: string;
  /** The person's local calendar date, YYYY-MM-DD. */
  occurred_on: string;
  minutes?: number;
  distance_km?: number;
  steps?: number;
};

export type Tokens = { access_token: string; refresh_token: string | null; expires_at: string | null };

/** The provider says the person has to authorise ASCEND again. */
export class ReconnectError extends Error {}
/** The provider could not be reached or answered with an error; try again later. */
export class ProviderError extends Error {}

const env = (name: string) => process.env[name]?.trim() || "";
const base = (name: string, fallback: string) => (env(name) || fallback).replace(/\/$/, "");

export function oauthConfig(provider: OAuthProvider) {
  if (provider === "strava") {
    return {
      clientId: env("STRAVA_CLIENT_ID"),
      clientSecret: env("STRAVA_CLIENT_SECRET"),
      web: base("STRAVA_WEB_URL", "https://www.strava.com"),
      api: base("STRAVA_API_URL", "https://www.strava.com/api/v3"),
    };
  }
  return {
    clientId: env("FITBIT_CLIENT_ID"),
    clientSecret: env("FITBIT_CLIENT_SECRET"),
    web: base("FITBIT_WEB_URL", "https://www.fitbit.com"),
    api: base("FITBIT_API_URL", "https://api.fitbit.com"),
  };
}

export const openLibraryBase = () => base("OPENLIBRARY_URL", "https://openlibrary.org");

/** Whether the server has what it needs for this provider. Imports always need the service role key. */
export function providerReady(provider: Provider): boolean {
  if (!env("SUPABASE_SERVICE_ROLE_KEY")) return false;
  if (provider === "openlibrary") return true;
  const c = oauthConfig(provider);
  return Boolean(c.clientId && c.clientSecret);
}

export async function fetchJson<T>(url: string, init: RequestInit, what: string): Promise<{ status: number; data: T | null }> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  } catch {
    throw new ProviderError(`${what} could not be reached.`);
  }
  const data = (await response.json().catch(() => null)) as T | null;
  return { status: response.status, data };
}

/** YYYY-MM-DD from a provider's local timestamp such as 2026-12-16T07:30:00Z or …+01:00 (the local clock time is kept). */
export const localDate = (stamp: string) => (/^\d{4}-\d{2}-\d{2}/.test(stamp) ? stamp.slice(0, 10) : new Date(stamp).toISOString().slice(0, 10));
