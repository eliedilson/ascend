import "server-only";

import { challengeText } from "./challenge-text";
import { getSession } from "./data";
import { getT } from "./i18n/server";
import { APP_IDS, appsForTag, type AppId } from "./integration-meta";
import { providerReady } from "./integrations/providers";

export type Connection = { provider: AppId; external_name: string | null; status: "connected" | "needs_reconnect"; last_synced_at: string | null; last_error: string | null; created_at: string };
export type Imported = { id: string; provider: AppId; kind: "workout" | "sleep" | "book"; title: string; occurred_on: string; minutes: number | null; distance_km: number | null };
export type AutoChallenge = { id: string; title: string; unit: string; tag: string; auto_import: boolean; apps: AppId[] };

/** The person's connections, as their own session is allowed to see them. Tokens are never part of this. */
export async function getConnections(): Promise<Connection[]> {
  const { supabase } = await getSession();
  const { data } = await supabase.from("integrations").select("provider, external_name, status, last_synced_at, last_error, created_at");
  return (data ?? []) as Connection[];
}

export async function getIntegrationsPage() {
  const [{ supabase, user }, t] = await Promise.all([getSession(), getT()]);
  const [connections, activities, challenges, stored] = await Promise.all([
    getConnections(),
    supabase.from("external_activities").select("id, provider, kind, title, occurred_on, minutes, distance_km").order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).limit(12),
    supabase.from("user_challenges").select("id, auto_import, challenge:challenges!inner(title, unit, tag, source)").eq("user_id", user.id).eq("status", "active").in("challenge.tag", ["workout", "sleep", "book"]),
    supabase.from("external_activities").select("provider"),
  ]);
  const counts: Record<string, number> = {};
  for (const r of (stored.data ?? []) as { provider: string }[]) counts[r.provider] = (counts[r.provider] ?? 0) + 1;
  return {
    connections,
    ready: Object.fromEntries(APP_IDS.map((id) => [id, providerReady(id)])) as Record<AppId, boolean>,
    stored: counts,
    recent: ((activities.data ?? []) as Imported[]).map((a) => ({ ...a, minutes: a.minutes === null ? null : Number(a.minutes), distance_km: a.distance_km === null ? null : Number(a.distance_km) })),
    challenges: ((challenges.data ?? []) as unknown as { id: string; auto_import: boolean; challenge: { title: string; unit: string; tag: string; source: string } }[]).map(
      (r): AutoChallenge => ({ id: r.id, title: challengeText(r.challenge, r.challenge.title, t), unit: challengeText(r.challenge, r.challenge.unit, t), tag: r.challenge.tag, auto_import: r.auto_import, apps: appsForTag(r.challenge.tag) }),
    ),
  };
}

/** Whether any connection is due a refresh, so the app shell can ask for one quietly. */
export async function syncIsDue(): Promise<boolean> {
  const connections = await getConnections();
  return connections.some((c) => c.status === "connected" && providerReady(c.provider) && (!c.last_synced_at || Date.now() - new Date(c.last_synced_at).getTime() > 3 * 3_600_000));
}
