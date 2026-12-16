import { Check, X } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { ACTION_LABELS, getAdminIntegrations, getAdminLog, requireAdmin } from "@/lib/admin-data";
import { aiChoice } from "@/lib/ai/choice";
import { aiKeys, aiProvider } from "@/lib/ai/client";
import { AiProviderPicker } from "./ai-provider";
import { AiTest } from "./ai-test";
import { AnnounceForm } from "./announce-form";

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
}

export default async function AdminSystemPage() {
  await requireAdmin();
  const [log, apps] = await Promise.all([getAdminLog(50), getAdminIntegrations()]);
  // Only whether each setting is present is shown; values never leave the server.
  const has = (...names: string[]) => names.some((n) => Boolean(process.env[n]));
  const keys = aiKeys();
  const choice = await aiChoice();
  let using: string | null = null;
  try {
    using = aiProvider(choice) === "openai" ? "OpenAI" : "Anthropic";
  } catch {
    using = null; // no key at all
  }
  const provider = using;
  const checks = [
    { label: "AI provider key", ok: provider !== null, note: provider ? `Using ${provider}.` : "Not set. ASCEND uses its built-in fallbacks for every AI feature." },
    { label: "Scheduled job key (SUPABASE_SERVICE_ROLE_KEY)", ok: has("SUPABASE_SERVICE_ROLE_KEY"), note: "Needed for daily reminders and emails to run without anyone signed in." },
    { label: "Scheduled job secret (CRON_SECRET)", ok: has("CRON_SECRET"), note: "Stops anyone else from triggering the scheduled job." },
    { label: "Email sending (RESEND_API_KEY)", ok: has("RESEND_API_KEY"), note: "Without it, notifications stay in the app and no email is sent." },
    { label: "Push notifications (NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY)", ok: has("NEXT_PUBLIC_VAPID_PUBLIC_KEY") && has("VAPID_PRIVATE_KEY"), note: "Lets people turn on push for their phone. Also needs the scheduled job key above." },
    { label: "Strava (STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET)", ok: has("STRAVA_CLIENT_ID") && has("STRAVA_CLIENT_SECRET"), note: "Lets people connect Strava. Also needs the scheduled job key above." },
    { label: "Fitbit (FITBIT_CLIENT_ID and FITBIT_CLIENT_SECRET)", ok: has("FITBIT_CLIENT_ID") && has("FITBIT_CLIENT_SECRET"), note: "Lets people connect Fitbit. Also needs the scheduled job key above." },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">System</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">Server settings, announcements and a record of what admins have done.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader eyebrow="This deployment" title="Server settings" />
          <ul className="space-y-3">
            {checks.map((c) => (
              <li key={c.label} className="flex gap-3 text-sm">
                <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${c.ok ? "bg-success/15 text-success" : "bg-surface-3 text-ink-faint"}`}>
                  {c.ok ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}
                </span>
                <span>
                  <span className="block text-ink">
                    {c.label}: <span className="font-medium">{c.ok ? "set" : "not set"}</span>
                  </span>
                  <span className="block text-ink-muted">{c.note}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 space-y-4 border-t border-line pt-4">
            <AiProviderPicker choice={choice} keys={keys} using={using} />
            <AiTest />
          </div>
        </Card>

        <Card>
          <CardHeader eyebrow="To everyone" title="Send an announcement" />
          <AnnounceForm />
        </Card>
      </div>

      <Card>
        <CardHeader eyebrow="Connected apps" title="Integrations in use" />
        <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-2">
          {[
            ["Strava connections", apps.connections.strava ?? 0],
            ["Fitbit connections", apps.connections.fitbit ?? 0],
            ["Open Library connections", apps.connections.openlibrary ?? 0],
            ["Need reconnecting", apps.needs_reconnect],
            ["Activities imported, 7 days", apps.imported_7d],
            ["Progress entries logged from apps, 7 days", apps.logged_7d],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 border-b border-line pb-2">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="tabular-nums text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card>
        <CardHeader eyebrow="Last 50" title="Admin activity" />
        {log.length === 0 ? (
          <p className="text-sm text-ink-muted">Nothing yet. Suspensions, removed content, library changes and announcements are recorded here.</p>
        ) : (
          <ul className="divide-y divide-line">
            {log.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="text-ink">{ACTION_LABELS[a.action] ?? a.action}</span>
                  {a.target_name ? <span className="text-ink-muted"> · {a.target_name}</span> : null}
                  {a.detail ? <span className="block truncate text-ink-muted">{a.detail}</span> : null}
                </span>
                <span className="shrink-0 text-xs text-ink-faint">
                  {a.admin ?? "A former admin"} · {when(a.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
