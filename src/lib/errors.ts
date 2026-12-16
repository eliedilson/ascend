import "server-only";

import { sendAlertEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export type ErrorReport = {
  source: "server" | "client";
  message: string;
  stack?: string | null;
  path?: string | null;
  digest?: string | null;
  userId?: string | null;
  agent?: string | null;
};

/** Monitoring writes with the service role, so it needs the same key as the daily job. */
export function monitoringConfigured(): boolean {
  return (
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

// Query strings can carry sign-in codes and tokens; only the path is kept.
const pathOnly = (path: string | null | undefined) =>
  path ? path.split(/[?#]/)[0].slice(0, 300) : null;

/**
 * Records one error for the admin dashboard, and emails the admins the first time a
 * problem appears (or returns after being resolved). Never throws: a failure to record
 * an error must not become a second error.
 */
export async function reportError(report: ErrorReport): Promise<void> {
  try {
    const message = report.message.trim().slice(0, 500);
    if (!message) return;
    const admin = createAdminClient();
    if (!admin) {
      console.error(
        `[ascend] ${report.source} error (not recorded: SUPABASE_SERVICE_ROLE_KEY is not set):`,
        message,
      );
      return;
    }
    const path = pathOnly(report.path);
    const { data: alert, error } = await admin.rpc("record_error", {
      p_source: report.source,
      p_message: message,
      p_stack: report.stack?.slice(0, 4000) ?? null,
      p_path: path,
      p_digest: report.digest?.slice(0, 100) ?? null,
      p_user: report.userId ?? null,
      p_agent: report.agent?.slice(0, 300) ?? null,
    });
    if (error || alert !== true) return;

    const { data: emails } = await admin.rpc("admin_alert_emails");
    const to = ((emails ?? []) as string[]).slice(0, 10);
    if (!to.length) return;
    const origin = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
    await sendAlertEmail(
      to,
      `ASCEND: new ${report.source === "client" ? "browser" : "server"} error`,
      `A problem appeared that has not been seen before (or has returned after being resolved).\n\n${message}\n\nWhere: ${path ?? "unknown"}\n\n${origin ? `Open the error list: ${origin}/admin/errors\n\n` : ""}You get one email per distinct problem, not one per occurrence.`,
    );
  } catch {
    // Deliberately silent.
  }
}
