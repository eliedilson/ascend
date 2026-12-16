import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { fitbitActivities, fitbitRefresh } from "./fitbit";
import { finishedBooks, ShelfError } from "./openlibrary";
import { ProviderError, providerReady, ReconnectError, type Activity, type Provider, type Tokens } from "./providers";
import { stravaActivities, stravaRefresh } from "./strava";

type Claim = { id: string; external_id: string; last_synced_at: string | null; access_token: string | null; refresh_token: string | null; expires_at: string | null };
export type SyncOutcome = { provider: Provider; status: "synced" | "busy" | "not_connected" | "not_configured" | "needs_reconnect" | "failed"; logged?: number; error?: string };

const DAY = 86_400_000;

/**
 * Brings one connection up to date. `admin` is the service-role client: tokens are read and
 * activities are written only here, never with a person's own session.
 */
export async function syncProvider(admin: SupabaseClient, userId: string, provider: Provider): Promise<SyncOutcome> {
  if (!providerReady(provider)) return { provider, status: "not_configured" };
  const { data: claim, error } = await admin.rpc("claim_integration_sync", { p_user: userId, p_provider: provider });
  if (error) return { provider, status: "failed", error: "The connection could not be read." };
  if (!claim) {
    const { data: row } = await admin.from("integrations").select("status").eq("user_id", userId).eq("provider", provider).maybeSingle();
    return { provider, status: !row ? "not_connected" : row.status === "needs_reconnect" ? "needs_reconnect" : "busy" };
  }
  const c = claim as Claim;
  // Look back a little past the last sync so late uploads are caught; never more than 45 days.
  const since = new Date(Math.max(Date.now() - 45 * DAY, c.last_synced_at ? new Date(c.last_synced_at).getTime() - 3 * DAY : 0));

  const finish = async (items: Activity[] | null, message: string | null, reconnect = false) => {
    const { data } = await admin.rpc("finish_integration_sync", { p_user: userId, p_provider: provider, p_items: items ?? [], p_error: message, p_needs_reconnect: reconnect });
    return Number(data ?? 0);
  };

  try {
    let items: Activity[];
    if (provider === "openlibrary") {
      items = await finishedBooks(c.external_id, since);
    } else {
      let access = c.access_token;
      if (!access) throw new ReconnectError("The saved sign-in is missing.");
      const expiresSoon = !c.expires_at || new Date(c.expires_at).getTime() < Date.now() + 120_000;
      if (expiresSoon) {
        if (!c.refresh_token) throw new ReconnectError("The saved sign-in has expired.");
        const fresh: Tokens = provider === "strava" ? await stravaRefresh(c.refresh_token) : await fitbitRefresh(c.refresh_token);
        const { error: saveError } = await admin.from("integration_tokens").update(fresh).eq("integration_id", c.id);
        if (saveError) throw new ProviderError("The refreshed sign-in could not be saved.");
        access = fresh.access_token;
      }
      items = provider === "strava" ? await stravaActivities(access, since) : await fitbitActivities(access, since);
    }
    return { provider, status: "synced", logged: await finish(items, null) };
  } catch (e) {
    if (e instanceof ReconnectError) {
      await finish(null, "Connect it again to keep importing.", true);
      return { provider, status: "needs_reconnect", error: "Connect it again to keep importing." };
    }
    const message = e instanceof ShelfError || e instanceof ProviderError ? e.message : "Something went wrong while importing.";
    if (!(e instanceof ShelfError || e instanceof ProviderError)) console.error("[integrations/sync]", provider, e);
    await finish(null, message);
    return { provider, status: "failed", error: message };
  }
}

export async function syncUser(admin: SupabaseClient, userId: string): Promise<SyncOutcome[]> {
  const { data } = await admin.from("integrations").select("provider").eq("user_id", userId).eq("status", "connected");
  const out: SyncOutcome[] = [];
  for (const row of (data ?? []) as { provider: Provider }[]) out.push(await syncProvider(admin, userId, row.provider));
  return out;
}
