import "server-only";

import webpush from "web-push";
import { translateNotification } from "@/lib/i18n/notifications";
import { recipientLocales } from "@/lib/i18n/recipients";
import { tFor } from "@/lib/i18n/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Push needs the two VAPID keys and the service-role key (to read device subscriptions). */
export function pushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// The server posts to the address a browser hands us, so only the real push services are accepted.
const PUSH_HOSTS = [/(^|\.)fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export function allowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  // A stand-in push service for local tests; ignored in production.
  if (process.env.NODE_ENV !== "production" && process.env.PUSH_TEST_HOST && url.host === process.env.PUSH_TEST_HOST) return true;
  return (url.port === "" || url.port === "443") && PUSH_HOSTS.some((h) => h.test(url.hostname));
}

type Row = { id: string; title: string; body: string; link: string | null; endpoint: string; p256dh: string; auth: string };

/**
 * Sends every notification that is waiting to be pushed. Safe to call often and from several
 * places at once: the database hands each notification to one caller only. Never throws.
 */
export async function dispatchPushes(limit = 50): Promise<{ sent: number; gone: number; failed: number } | null> {
  if (!pushConfigured()) return null;
  try {
    const admin = createAdminClient();
    if (!admin) return null;
    const { data, error } = await admin.rpc("claim_pending_pushes", { p_limit: limit });
    if (error) {
      console.error("[push] claim failed", error.message);
      return null;
    }
    const rows = (data ?? []) as Row[];
    if (!rows.length) return { sent: 0, gone: 0, failed: 0 };

    const subject = process.env.VAPID_SUBJECT || process.env.NEXT_PUBLIC_SITE_URL || "https://ascend.app";
    const vapid = { subject: /^(mailto:|https:)/.test(subject) ? subject : "https://ascend.app", publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, privateKey: process.env.VAPID_PRIVATE_KEY! };
    const locales = await recipientLocales(admin, [...new Set(rows.map((r) => r.id))]);
    const ok: string[] = [];
    const gone: string[] = [];
    let failed = 0;
    await Promise.all(
      rows.map(async (r) => {
        if (!allowedPushEndpoint(r.endpoint)) return void gone.push(r.endpoint);
        try {
          const said = translateNotification(tFor(locales.get(r.id) ?? "en"), r.title, r.body);
          await webpush.sendNotification(
            { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
            JSON.stringify({ title: said.title, body: said.body ?? "", link: r.link ?? "/notifications", tag: r.id }),
            { vapidDetails: vapid, TTL: 60 * 60 * 12, urgency: "normal", timeout: 8000 },
          );
          ok.push(r.endpoint);
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // 404 and 410 mean the device unsubscribed or the app was removed.
          if (status === 404 || status === 410) gone.push(r.endpoint);
          else failed++;
        }
      }),
    );
    if (ok.length || gone.length) await admin.rpc("record_push_results", { p_ok: ok, p_gone: gone });
    return { sent: ok.length, gone: gone.length, failed };
  } catch (e) {
    console.error("[push] dispatch failed", e instanceof Error ? e.message : e);
    return null;
  }
}
