import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { emailConfigured, sendNotificationEmail } from "@/lib/email";
import { recipientLocales } from "@/lib/i18n/recipients";
import type { Provider } from "@/lib/integrations/providers";
import { syncProvider } from "@/lib/integrations/sync";
import { dispatchPushes } from "@/lib/push";

export type JobSummary = { people?: number; imported?: number; pushed?: number | "not configured"; emails?: "not configured"; sent?: number; failed?: number; error?: string };
type Pending = { id: string; email: string; title: string; body: string; link: string | null };

/** Deletes the recordings whose time is up. Before the voice database file is run there is nothing to do. */
export async function removeOldVoiceNotes(admin: SupabaseClient): Promise<number> {
  const { data, error } = await admin.rpc("expired_voice_proofs", { p_limit: 200 });
  if (error || !Array.isArray(data) || !data.length) return 0;
  const rows = data as { id: string; file_path: string }[];
  const { error: removeError } = await admin.storage.from("proofs").remove(rows.map((r) => r.file_path));
  if (removeError) throw new Error(removeError.message);
  const { data: marked } = await admin.rpc("mark_voice_proofs_removed", { p_ids: rows.map((r) => r.id) });
  return Number(marked ?? 0);
}

/**
 * The daily job: creates everyone's due reminders, imports from connected apps, and sends the
 * pushes and emails people opted into. Every run is recorded so an admin can see it happened.
 */
export async function runDailyJob(admin: SupabaseClient, origin: string, trigger: "schedule" | "admin"): Promise<{ ok: boolean; summary: JobSummary }> {
  const finish = async (ok: boolean, summary: JobSummary) => {
    await admin.rpc("record_job_run", { p_job: "daily", p_trigger: trigger, p_ok: ok, p_summary: summary });
    return { ok, summary };
  };
  try {
    const { data: people, error } = await admin.rpc("run_scheduled_notifications");
    if (error) {
      console.error("[job/daily]", error.message);
      return finish(false, { error: "The reminders could not be generated." });
    }
    // Premium: the reminders before it ends and the note when it has. Before the premium
    // database file is run this function does not exist; that is not a failure of the job.
    await admin.rpc("premium_reminders").then(
      ({ error: premiumError }) => {
        if (premiumError && !["PGRST202", "42883"].includes(premiumError.code ?? "")) console.error("[job/daily] premium reminders:", premiumError.message);
      },
      () => undefined,
    );
    // The money log: in the first week of a month, "your report is ready" for those who kept a record.
    // Before its database file is run this function does not exist either.
    await admin.rpc("money_report_notices").then(
      ({ error: moneyError }) => {
        if (moneyError && !["PGRST202", "42883"].includes(moneyError.code ?? "")) console.error("[job/daily] money report notices:", moneyError.message);
      },
      () => undefined,
    );
    // Your week in ASCEND: once, on Sunday evening in Luanda (or Monday morning if that run was missed).
    // Before its database file is run this function does not exist either.
    await admin.rpc("recap_notices").then(
      ({ error: recapError }) => {
        if (recapError && !["PGRST202", "42883"].includes(recapError.code ?? "")) console.error("[job/daily] recap notices:", recapError.message);
      },
      () => undefined,
    );
    // The first week: one short note on days 2 to 7, only to someone who has not logged yet that day.
    // Before its database file is run this function does not exist either.
    await admin.rpc("first_week_notices").then(
      ({ error: firstError }) => {
        if (firstError && !["PGRST202", "42883"].includes(firstError.code ?? "")) console.error("[job/daily] first-week notes:", firstError.message);
      },
      () => undefined,
    );
    // Voice notes given as proof are deleted 30 days after their challenge is closed, as people were told.
    // The file goes first; only then does the proof forget where it was.
    await removeOldVoiceNotes(admin).catch((e) => console.error("[job/daily] voice notes:", e instanceof Error ? e.message : e));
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
    const summary: JobSummary = { people: Number(people ?? 0), imported, pushed };
    if (!emailConfigured()) return finish(true, { ...summary, emails: "not configured" });

    const { data: pending } = await admin.rpc("pending_notification_emails", { p_limit: 100 });
    const sent: string[] = [];
    const failed: string[] = [];
    const rows = (pending ?? []) as Pending[];
    const locales = await recipientLocales(admin, rows.map((n) => n.id));
    for (const n of rows) {
      ((await sendNotificationEmail(n.email, n, origin, locales.get(n.id) ?? "en")) ? sent : failed).push(n.id);
    }
    if (sent.length) await admin.rpc("mark_notification_emails", { p_ids: sent, p_status: "sent" });
    if (failed.length) await admin.rpc("mark_notification_emails", { p_ids: failed, p_status: "failed" });
    return finish(true, { ...summary, sent: sent.length, failed: failed.length });
  } catch (e) {
    console.error("[job/daily]", e instanceof Error ? e.message : e);
    return finish(false, { error: "The job stopped unexpectedly." }).catch(() => ({ ok: false, summary: { error: "The job stopped unexpectedly." } }));
  }
}
