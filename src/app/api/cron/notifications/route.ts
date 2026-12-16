import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { emailConfigured, sendNotificationEmail } from "@/lib/email";
import { dispatchPushes } from "@/lib/push";
import type { Provider } from "@/lib/integrations/providers";
import { syncProvider } from "@/lib/integrations/sync";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

function authorised(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type Pending = { id: string; email: string; title: string; body: string; link: string | null };

/**
 * The scheduled job. It creates everyone's due reminders (deadlines, streak at risk, partner
 * check-ins, reports), imports from connected apps and sends the emails people opted into. Call it once a day or more,
 * with "Authorization: Bearer CRON_SECRET". In-app notifications do not depend on it:
 * they are also created whenever a person opens ASCEND.
 */
export async function GET(request: NextRequest) {
  if (!authorised(request)) return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });

  const { data: people, error } = await admin.rpc("run_scheduled_notifications");
  if (error) {
    console.error("[cron/notifications]", error);
    return NextResponse.json({ error: "The reminders could not be generated." }, { status: 500 });
  }
  // Connected apps: refresh the connections that have not been imported for a while.
  let imported = 0;
  const { data: due } = await admin.rpc("integrations_due", { p_limit: 40 });
  const deadline = Date.now() + 60_000;
  for (const d of (due ?? []) as { user_id: string; provider: Provider }[]) {
    if (Date.now() > deadline) break;
    const outcome = await syncProvider(admin, d.user_id, d.provider).catch(() => null);
    if (outcome?.status === "synced") imported++;
  }

  const pushed = (await dispatchPushes(200))?.sent ?? "not configured";

  if (!emailConfigured()) return NextResponse.json({ ok: true, people, imported, pushed, emails: "not configured" });

  const origin = (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, "");
  const { data: pending } = await admin.rpc("pending_notification_emails", { p_limit: 100 });
  const sent: string[] = [];
  const failed: string[] = [];
  for (const n of (pending ?? []) as Pending[]) {
    ((await sendNotificationEmail(n.email, n, origin)) ? sent : failed).push(n.id);
  }
  if (sent.length) await admin.rpc("mark_notification_emails", { p_ids: sent, p_status: "sent" });
  if (failed.length) await admin.rpc("mark_notification_emails", { p_ids: failed, p_status: "failed" });
  return NextResponse.json({ ok: true, people, imported, pushed, sent: sent.length, failed: failed.length });
}
