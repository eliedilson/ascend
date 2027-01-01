import { AlertTriangle, Check, Minus, X } from "lucide-react";
import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { getLaunchCheck, requireAdmin } from "@/lib/admin-data";
import { emailConfigured } from "@/lib/email";
import { monitoringConfigured } from "@/lib/errors";
import { MIN_AGE, legalInfo } from "@/lib/legal";
import { siteOrigin } from "@/lib/origin";
import { withExpected } from "@/lib/migration-list";
import { AiTest } from "../system/ai-test";
import { CopyField, RunJobButton, TestEmailButton } from "./launch-tools";

type State = "ok" | "fail" | "warn" | "optional";
type Item = { state: State; label: string; note: string };

const ICON = { ok: Check, fail: X, warn: AlertTriangle, optional: Minus } as const;
const TONE: Record<State, string> = { ok: "bg-success/15 text-success", fail: "bg-danger-soft text-danger", warn: "bg-warning/15 text-warning", optional: "bg-surface-3 text-ink-faint" };
const WORD: Record<State, string> = { ok: "Ready", fail: "Needs fixing", warn: "Check this", optional: "Optional, not set up" };

function Checklist({ items }: { items: Item[] }) {
  return (
    <ul className="space-y-3">
      {items.map((c) => {
        const Icon = ICON[c.state];
        return (
          <li key={c.label} className="flex gap-3 text-sm" data-state={c.state}>
            <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${TONE[c.state]}`}>
              <Icon size={12} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-ink">
                {c.label} <span className="sr-only">— {WORD[c.state]}</span>
              </span>
              <span className="block break-words text-ink-muted">{c.note}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ago(iso: string): string {
  const hours = (Date.now() - new Date(iso).getTime()) / 3_600_000;
  if (hours < 1) return "less than an hour ago";
  if (hours < 48) return `${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"} ago`;
  return `${Math.round(hours / 24)} days ago`;
}

export default async function AdminLaunchPage() {
  await requireAdmin();
  const [check, origin] = await Promise.all([getLaunchCheck(), siteOrigin()]);
  const has = (...names: string[]) => names.every((n) => Boolean(process.env[n]));
  const supabaseRef = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1] ?? null;

  if (!check) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Launch check</h1>
        <Card>
          <CardHeader title="One database file still has to be run" />
          <p className="-mt-2 text-sm text-ink-muted">
            Run <span className="font-mono text-ink">supabase/migrations/20261224000001_launch.sql</span> in the Supabase SQL Editor, then reload this page. If any earlier file was skipped, run those first, in date order.
          </p>
        </Card>
      </div>
    );
  }

  // ── Database
  const migrations = withExpected(check.migrations);
  const missing = migrations.filter((m) => !m.ok);
  const database: Item[] = [
    missing.length
      ? { state: "fail", label: `${missing.length} database file${missing.length === 1 ? " has" : "s have"} not been run`, note: `Run in the Supabase SQL Editor, in this order: ${missing.map((m) => m.file).join(", ")}.` }
      : { state: "ok", label: `All ${migrations.length} database files have been run`, note: migrations.map((m) => m.label).join(" · ") },
    check.seed.levels === 10 && check.seed.badges > 0 && check.seed.templates > 0
      ? { state: "ok", label: "Starting content is loaded", note: `${check.seed.levels} levels, ${check.seed.badges} badges, ${check.seed.templates} ASCEND templates.` }
      : { state: "fail", label: "Starting content is incomplete", note: `Found ${check.seed.levels} levels (expected 10), ${check.seed.badges} badges and ${check.seed.templates} templates. Run supabase/seed.sql.` },
    check.buckets.every((b) => b.ok)
      ? { state: "ok", label: "File storage is ready", note: "Profile photos, proof files and dream images each have their bucket." }
      : { state: "fail", label: "A storage bucket is missing", note: `Missing: ${check.buckets.filter((b) => !b.ok).map((b) => b.id).join(", ")}. Re-run the database file that creates it.` },
    check.tables_without_rls.length === 0 && check.visitor_table_access.length === 0
      ? { state: "ok", label: "Every table is protected", note: "Row-level security is on everywhere, and signed-out visitors hold no table permissions." }
      : { state: "fail", label: "Some tables are less protected than they should be", note: [...check.tables_without_rls.map((t) => `${t} has no row-level security`), ...check.visitor_table_access.map((t) => `visitors hold permissions on ${t}`)].join("; ") + ". Re-run the launch database file." },
    check.request_check
      ? { state: "ok", label: "Suspended accounts are locked out of every request", note: "The request check is installed." }
      : { state: "warn", label: "The request check is not installed", note: "Suspended accounts are still blocked by the security rules, but not at the door. In the SQL Editor run: alter role authenticator set pgrst.db_pre_request = 'public.check_request'; notify pgrst, 'reload config';" },
    check.admins > 0 ? { state: "ok", label: `${check.admins} admin account${check.admins === 1 ? "" : "s"}`, note: "Give access to others from Users." } : { state: "fail", label: "No admin account", note: "Add one in the SQL Editor." },
  ];

  // ── Site and sign-in
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const site: Item[] = [
    !siteUrl
      ? { state: "warn", label: "NEXT_PUBLIC_SITE_URL is not set", note: `Set it to your public address (it looks like ${origin}) in Vercel. Emails and sign-in links use it.` }
      : !siteUrl.startsWith("https://")
        ? { state: "fail", label: "The site address does not use https", note: `NEXT_PUBLIC_SITE_URL is ${siteUrl}. Sign-in cookies, installing the app and push all need https.` }
        : /localhost|127\.0\.0\.1/.test(siteUrl)
          ? { state: "fail", label: "The site address points at a developer machine", note: `NEXT_PUBLIC_SITE_URL is ${siteUrl}. Change it to your public address in Vercel.` }
          : { state: "ok", label: "Site address", note: siteUrl },
    supabaseRef ? { state: "ok", label: "Connected to a hosted Supabase project", note: `Project ${supabaseRef}.` } : { state: "warn", label: "Not connected to a hosted Supabase project", note: "NEXT_PUBLIC_SUPABASE_URL does not look like https://<project>.supabase.co." },
  ];

  // ── Scheduled job
  const jobReady = has("SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET");
  const last = check.job.last;
  const lateHours = check.job.last_scheduled ? (Date.now() - new Date(check.job.last_scheduled).getTime()) / 3_600_000 : null;
  const job: Item[] = [
    jobReady
      ? { state: "ok", label: "The job’s two server settings are present", note: "SUPABASE_SERVICE_ROLE_KEY and CRON_SECRET." }
      : { state: "fail", label: "The daily job cannot run yet", note: `Set ${[!has("SUPABASE_SERVICE_ROLE_KEY") && "SUPABASE_SERVICE_ROLE_KEY", !has("CRON_SECRET") && "CRON_SECRET (any long random text)"].filter(Boolean).join(" and ")} in Vercel, then redeploy.` },
    lateHours === null
      ? { state: "warn", label: "The schedule has not run yet", note: "Vercel runs it once a day at 06:00 UTC. If this still says so a day after deploying, check Vercel → Settings → Cron Jobs. You can run it by hand below." }
      : lateHours > 36
        ? { state: "fail", label: `The schedule last ran ${ago(check.job.last_scheduled!)}`, note: "It should run every day. Check Vercel → Settings → Cron Jobs, and that CRON_SECRET has not changed." }
        : { state: "ok", label: `The schedule last ran ${ago(check.job.last_scheduled!)}`, note: `${check.job.runs_7d} run${check.job.runs_7d === 1 ? "" : "s"} in the last 7 days.` },
    ...(last && !last.ok ? [{ state: "fail" as const, label: "The most recent run failed", note: String(last.summary.error ?? "No detail was recorded.") }] : []),
    ...(check.job.failed_7d > 0 && last?.ok ? [{ state: "warn" as const, label: `${check.job.failed_7d} failed run${check.job.failed_7d === 1 ? "" : "s"} in the last 7 days`, note: "The latest run succeeded." }] : []),
  ];

  // ── Email, push, AI, apps
  const emailOn = has("RESEND_API_KEY", "EMAIL_FROM");
  const email: Item[] = [
    emailOn
      ? check.email.failed_7d > 0
        ? { state: "warn", label: `${check.email.failed_7d} email${check.email.failed_7d === 1 ? "" : "s"} failed in the last 7 days`, note: `${check.email.sent_7d} sent, ${check.email.pending} waiting. Send a test below to see the provider’s reason.` }
        : { state: "ok", label: "Email is set up", note: `${check.email.sent_7d} sent in the last 7 days, ${check.email.pending} waiting for the next run.` }
      : { state: "optional", label: "Email is not set up", note: "Notifications stay inside the app. To send emails, create a Resend account, verify your domain, and set RESEND_API_KEY and EMAIL_FROM in Vercel." },
  ];
  const pushOn = has("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  const push: Item[] = [
    pushOn
      ? { state: "ok", label: "Push is set up", note: `${check.push.devices} device${check.push.devices === 1 ? "" : "s"} enabled, ${check.push.sent_7d} pushed in the last 7 days${check.push.pending ? `, ${check.push.pending} waiting` : ""}.` }
      : { state: "optional", label: "Push is not set up", note: "Create a key pair with “npx web-push generate-vapid-keys” and set NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel." },
  ];
  const aiOn = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  const ai: Item[] = [aiOn ? { state: "ok", label: "An AI provider key is present", note: "Use the button to confirm the provider accepts it and the account has credit." } : { state: "optional", label: "No AI provider key", note: "Every AI feature uses its built-in fallback." }];
  const apps: Item[] = [
    has("STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "SUPABASE_SERVICE_ROLE_KEY") ? { state: "ok", label: "Strava keys are present", note: "Connect your own Strava from Profile → Connected apps to confirm the address below is registered." } : { state: "optional", label: "Strava is not set up", note: "Follow the steps below." },
    has("FITBIT_CLIENT_ID", "FITBIT_CLIENT_SECRET", "SUPABASE_SERVICE_ROLE_KEY") ? { state: "ok", label: "Fitbit keys are present", note: "Connect your own Fitbit from Profile → Connected apps to confirm the address below is registered." } : { state: "optional", label: "Fitbit is not set up", note: "Follow the steps below." },
    { state: "ok", label: "Open Library needs no keys", note: "Book search and finished-book import work as soon as the daily job’s key is set." },
  ];

  // ── Errors, backups, legal (present once the comments-and-monitoring database file has run)
  const errors: Item[] = !monitoringConfigured()
    ? [
        {
          state: "fail",
          label: "Errors are not being recorded",
          note: "Set SUPABASE_SERVICE_ROLE_KEY in Vercel and redeploy. Until then problems only show in Vercel’s logs.",
        },
      ]
    : !check.errors
      ? [
          {
            state: "fail",
            label: "Error monitoring needs its database file",
            note: "Run supabase/migrations/20261225000001_comments_monitoring.sql in the Supabase SQL Editor.",
          },
        ]
      : [
          check.errors.open > 0
            ? {
                state: "warn",
                label: `${check.errors.open} open error${check.errors.open === 1 ? "" : "s"}`,
                note: `${check.errors.new_24h} first seen in the last 24 hours. Look at them under Errors and mark each resolved once fixed.`,
              }
            : {
                state: "ok",
                label: "No open errors",
                note: "Server and browser errors are recorded and grouped under Errors.",
              },
          emailConfigured()
            ? {
                state: "ok",
                label: "Admins are emailed about new errors",
                note: "One email per distinct problem.",
              }
            : {
                state: "optional",
                label: "No email alerts for errors",
                note: "Errors are still recorded. Set up email to be told about new ones.",
              },
        ];
  const backupAge = check.backup?.last_ok ? (Date.now() - new Date(check.backup.last_ok).getTime()) / 3_600_000 : null;
  const backup: Item[] = [
    !check.backup
      ? {
          state: "fail",
          label: "Backups need their database file",
          note: "Run supabase/migrations/20261225000001_comments_monitoring.sql in the Supabase SQL Editor.",
        }
      : backupAge === null
        ? {
            state: "fail",
            label: "No backup has been taken yet",
            note: "Follow the three steps below, then start the “Database backup” workflow by hand once in GitHub → Actions.",
          }
        : backupAge > 60
          ? {
              state: "fail",
              label: `The last good backup was ${ago(check.backup.last_ok!)}`,
              note: "It should run every day. Open GitHub → Actions → Database backup to see why it stopped.",
            }
          : {
              state: "ok",
              label: `Last backup ${ago(check.backup.last_ok!)}`,
              note: "Taken every day at 03:00 UTC, encrypted, and kept for 30 days.",
            },
    ...(check.backup?.last && !check.backup.last.ok
      ? [
          {
            state: "fail" as const,
            label: "The most recent backup failed",
            note: "Open GitHub → Actions → Database backup for the reason.",
          },
        ]
      : []),
  ];
  const legalSet = legalInfo();
  const legal: Item[] = [
    legalSet.complete
      ? {
          state: "ok",
          label: "The privacy policy and terms name who runs ASCEND",
          note: `${legalSet.operator}, ${legalSet.country}; contact ${legalSet.email}.`,
        }
      : {
          state: "fail",
          label: "The privacy policy and terms do not yet say who runs ASCEND",
          note: `Set ${[!legalSet.operator && "LEGAL_OPERATOR_NAME (your name or company)", !legalSet.email && "LEGAL_CONTACT_EMAIL", !legalSet.country && "LEGAL_COUNTRY (whose law applies)"].filter(Boolean).join(", ")} in Vercel, then redeploy.`,
        },
    has("SUPABASE_SERVICE_ROLE_KEY")
      ? {
          state: "ok",
          label: "People can delete their own account",
          note: "From Profile → Delete account.",
        }
      : {
          state: "fail",
          label: "People cannot delete their own account yet",
          note: "The privacy policy promises this. Set SUPABASE_SERVICE_ROLE_KEY in Vercel and redeploy.",
        },
    {
      state: "warn",
      label: "Have a lawyer read both pages before you open to the public",
      note: `They were written to match what ASCEND does, but they are not legal advice. Also confirm the minimum age (${MIN_AGE}) suits the countries you launch in.`,
    },
  ];

  const all = [...database, ...site, ...job, ...errors, ...backup, ...legal, ...email, ...push, ...ai, ...apps];
  const count = (s: State) => all.filter((i) => i.state === s).length;
  const fails = count("fail");
  const warns = count("warn");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Launch check</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">Checked live against this deployment and its database each time you open the page. Only whether a setting is present is shown, never its value.</p>
      </div>

      <div
        data-verdict={fails ? "blocked" : warns ? "check" : "ready"}
        className={`rounded-[14px] border p-5 ${fails ? "border-danger/40 bg-danger-soft" : warns ? "border-line-strong bg-surface-2" : "border-success/40 bg-success/10"}`}
      >
        <p className="text-lg font-semibold text-ink">{fails ? `${fails} thing${fails === 1 ? "" : "s"} to fix before launch` : warns ? `Nothing blocking; ${warns} thing${warns === 1 ? "" : "s"} to check` : "Ready to launch"}</p>
        <p className="mt-1 text-sm text-ink-muted">
          {count("ok")} ready · {warns} to check · {fails} to fix · {count("optional")} optional feature{count("optional") === 1 ? "" : "s"} not set up
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card id="database">
          <CardHeader eyebrow="Supabase" title="Database" />
          <Checklist items={database} />
        </Card>

        <Card id="site">
          <CardHeader eyebrow="Vercel and Supabase Auth" title="Site address and sign-in" />
          <Checklist items={site} />
          <p className="mt-5 text-sm text-ink-muted">
            In Supabase → Authentication → URL Configuration, the Site URL and one Redirect URL must match these exactly. A mismatch is why sign-in sometimes returns to the home page.
          </p>
          <div className="mt-3 space-y-2">
            <CopyField label="Site URL" value={origin} />
            <CopyField label="Redirect URL" value={`${origin}/auth/callback`} />
            {supabaseRef ? <CopyField label="Google sign-in: authorised redirect URI (Google Cloud console)" value={`https://${supabaseRef}.supabase.co/auth/v1/callback`} /> : null}
          </div>
        </Card>

        <Card id="job">
          <CardHeader eyebrow="Every day at 06:00 UTC" title="Daily job" />
          <Checklist items={job} />
          <p className="mt-4 text-sm text-ink-muted">It creates deadline and streak reminders, imports from connected apps, and sends pushes and emails.</p>
          {last ? (
            <p className="mt-2 text-xs text-ink-faint">
              Last run {ago(last.ran_at)}, started by {last.trigger === "admin" ? "an admin" : "the schedule"}: {last.ok ? "succeeded" : "failed"}.
            </p>
          ) : null}
          <div className="mt-4">
            <RunJobButton />
          </div>
        </Card>

        <Card id="errors">
          <CardHeader eyebrow="Monitoring" title="Errors" />
          <Checklist items={errors} />
          <p className="mt-4 text-sm text-ink-muted">
            <Link href="/admin/errors" className="text-primary hover:underline">
              Open the error list
            </Link>
          </p>
        </Card>

        <Card id="backup">
          <CardHeader eyebrow="GitHub Actions, every day at 03:00 UTC" title="Database backups" />
          <Checklist items={backup} />
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-ink-muted">
            <li>In Supabase, choose Connect and copy the “Session pooler” connection string, with your database password filled in.</li>
            <li>In GitHub → your repository → Settings → Secrets and variables → Actions, add it as a secret named SUPABASE_DB_URL.</li>
            <li>Add a second secret named BACKUP_PASSPHRASE: a long random phrase. Keep a copy somewhere safe; a backup cannot be opened without it.</li>
          </ol>
          <p className="mt-3 text-sm text-ink-muted">How to restore a backup is in the README under “Backups”.</p>
        </Card>

        <Card id="legal">
          <CardHeader eyebrow="Before real users join" title="Privacy policy and terms" />
          <Checklist items={legal} />
          <p className="mt-4 text-sm text-ink-muted">
            <Link href="/privacy" className="text-primary hover:underline">
              Privacy policy
            </Link>{" "}
            ·{" "}
            <Link href="/terms" className="text-primary hover:underline">
              Terms of use
            </Link>
          </p>
        </Card>

        <Card id="email">
          <CardHeader eyebrow="Resend" title="Email" />
          <Checklist items={email} />
          {emailOn ? (
            <div className="mt-4">
              <TestEmailButton />
            </div>
          ) : null}
        </Card>

        <Card id="push">
          <CardHeader eyebrow="Installed app" title="Push notifications" />
          <Checklist items={push} />
          {pushOn ? (
            <p className="mt-4 text-sm text-ink-muted">
              To test on your own phone, open{" "}
              <Link href="/profile#app" className="text-primary hover:underline">
                Profile → App
              </Link>
              , turn push on and choose “Send a test”.
            </p>
          ) : null}
        </Card>

        <Card id="ai">
          <CardHeader eyebrow="ASCEND AI" title="AI provider" />
          <Checklist items={ai} />
          <div className="mt-4">
            <AiTest />
          </div>
        </Card>
      </div>

      <Card id="apps">
        <CardHeader eyebrow="Connected apps" title="Strava and Fitbit" />
        <Checklist items={apps} />
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <h3 className="font-medium text-ink">Strava</h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-ink-muted">
              <li>Sign in at strava.com, open Settings → My API Application and create an application.</li>
              <li>Set “Authorization Callback Domain” to the domain below (no https, no path).</li>
              <li>In Vercel, add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET from that page, then redeploy.</li>
              <li>A new Strava application can connect one athlete (you) until Strava approves it for more.</li>
            </ol>
            <div className="mt-3">
              <CopyField label="Authorization Callback Domain" value={origin.replace(/^https?:\/\//, "")} />
            </div>
          </div>
          <div>
            <h3 className="font-medium text-ink">Fitbit</h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-ink-muted">
              <li>Sign in at dev.fitbit.com and choose Manage → Register an App.</li>
              <li>Choose application type “Server” and default access “Read-Only”.</li>
              <li>Set “Redirect URL” to the address below, exactly.</li>
              <li>In Vercel, add FITBIT_CLIENT_ID and FITBIT_CLIENT_SECRET from the app’s page, then redeploy.</li>
            </ol>
            <div className="mt-3">
              <CopyField label="Redirect URL" value={`${origin}/api/integrations/fitbit/callback`} />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
