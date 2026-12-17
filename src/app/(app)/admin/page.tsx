import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { getBooksCount, getOverview, getPremiumOverview, type Overview } from "@/lib/admin-data";
import { PILLARS, PILLAR_META } from "@/lib/pillars";

function Stat({ label, value, hint, href, tone }: { label: string; value: number | string; hint?: string; href?: string; tone?: "warn" }) {
  const body = (
    <div className="h-full rounded-[14px] border border-line bg-surface p-4 transition-colors hover:border-line-strong">
      <p className="text-xs font-medium text-ink-faint">{label}</p>
      <p className={`mt-2 text-2xl font-semibold tabular-nums tracking-tight ${tone === "warn" && Number(value) > 0 ? "text-warning" : "text-ink"}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Thirty daily bars. The figures are also in a table for screen readers. */
function DailyBars({ title, days, pick, color }: { title: string; days: Overview["daily"]; pick: (d: Overview["daily"][number]) => number; color: string }) {
  const max = Math.max(1, ...days.map(pick));
  const total = days.reduce((sum, d) => sum + pick(d), 0);
  return (
    <Card>
      <CardHeader eyebrow="Last 30 days" title={title} action={<span className="text-sm tabular-nums text-ink-muted">{total} total</span>} />
      <div className="flex h-28 items-end gap-[3px]" aria-hidden>
        {days.map((d) => (
          <div key={d.day} className="flex h-full flex-1 items-end" title={`${d.day}: ${pick(d)}`}>
            <div className="w-full rounded-t-[3px]" style={{ height: `${Math.max(pick(d) ? 6 : 2, (pick(d) / max) * 100)}%`, background: pick(d) ? color : "var(--border)" }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-ink-faint" aria-hidden>
        <span>{days[0]?.day}</span>
        <span>today</span>
      </div>
      <table className="sr-only">
        <caption>{title} per day</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{pick(d)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Bars({ rows }: { rows: { label: string; value: number; color?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 text-sm">
          <span className="truncate text-ink-muted">{r.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-surface-2">
            <span className="block h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? "var(--primary)" }} />
          </span>
          <span className="text-right tabular-nums text-ink">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

const AI_LABELS: Record<string, string> = {
  starter_plan: "Starter plans",
  replace: "Plan replacements",
  suggestions: "Next-step suggestions",
  mission: "Goal to mission",
  smaller: "Smaller versions",
  dream: "Dream roadmaps",
  coach: "Coach messages",
  report: "Reports",
  quiz: "Book quizzes",
};

export default async function AdminOverviewPage() {
  const [o, books, premium] = await Promise.all([getOverview(), getBooksCount(), getPremiumOverview()]);
  const c = (k: string) => o.challenges[k] ?? 0;
  const finished = c("completed") + c("failed");
  const aiTotal = Object.values(o.ai_7d).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Overview</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">Counts only. Money amounts, proofs, chat and coach conversations are never shown to admins.</p>
      </div>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="People" value={o.users} hint={`${o.onboarded} finished onboarding`} href="/admin/users" />
        <Stat label="New this week" value={o.new_7d} hint={`${o.new_30d} in 30 days`} />
        <Stat label="Active this week" value={o.active_7d} hint="Signed in or did something" />
        <Stat label="Open reports" value={o.reports_open} hint={o.reports_stale ? `${o.reports_stale} older than 3 days` : "None waiting long"} href="/admin/reports" tone="warn" />
        {premium ? (
          <Stat label="Receipts to review" value={premium.pending} hint={`${premium.members} with premium · ${premium.ending_14d} ending within 14 days`} href="/admin/payments" tone="warn" />
        ) : null}
        <Stat label="Squads" value={o.squads} hint={`${o.in_squads} people in a squad`} href="/admin/squads" />
        <Stat label="Challenges running" value={c("active")} hint={`${c("draft")} drafts`} />
        <Stat label="Completed" value={c("completed")} hint={finished ? `${Math.round((c("completed") / finished) * 100)}% of those finished` : "None finished yet"} />
        {books ? <Stat label="Books people added" value={books.books} hint={`${books.people} ${books.people === 1 ? "person" : "people"} · ${books.new_7d} this week · titles are never shown`} /> : null}
        <Stat label="Suspended" value={o.suspended} hint={`${o.admins} admin${o.admins === 1 ? "" : "s"}`} href="/admin/users?filter=suspended" />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <DailyBars title="New accounts" days={o.daily} pick={(d) => d.signups} color="var(--primary)" />
        <DailyBars title="Challenges completed" days={o.daily} pick={(d) => d.completed} color="var(--success)" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader eyebrow="Running and completed challenges" title="Where people are working" />
          <Bars rows={PILLARS.map((p) => ({ label: PILLAR_META[p].label, value: o.pillars[p] ?? 0 }))} />
        </Card>
        <Card>
          <CardHeader eyebrow="People who finished onboarding" title="Levels" />
          <Bars rows={Array.from({ length: 10 }, (_, i) => ({ label: `Level ${i + 1}`, value: o.levels[String(i + 1)] ?? 0 })).filter((r, i) => r.value > 0 || i === 0)} />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader eyebrow="Last 7 days" title="ASCEND AI requests" action={<span className="text-sm tabular-nums text-ink-muted">{aiTotal}</span>} />
          {aiTotal ? (
            <Bars rows={Object.entries(o.ai_7d).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: AI_LABELS[k] ?? k, value: v }))} />
          ) : (
            <p className="text-sm text-ink-muted">No AI requests this week.</p>
          )}
          <p className="mt-4 text-xs text-ink-faint">Requests people made, whether the AI answered or the built-in fallback did.</p>
        </Card>
        <Card>
          <CardHeader eyebrow="Last 7 days" title="Email notifications" />
          <Bars
            rows={[
              { label: "Sent", value: o.emails.sent ?? 0, color: "var(--success)" },
              { label: "Waiting", value: o.emails.pending ?? 0, color: "var(--warning)" },
              { label: "Failed", value: o.emails.failed ?? 0, color: "var(--danger)" },
            ]}
          />
          <p className="mt-4 text-xs text-ink-faint">
            Emails wait until the scheduled job runs with an email key. See <Link href="/admin/system" className="text-primary hover:underline">System</Link>.
          </p>
        </Card>
        <Card>
          <CardHeader eyebrow="Right now" title="Also on the platform" />
          <dl className="space-y-2.5 text-sm">
            {[
              ["ASCEND templates", o.templates_official],
              ["Retired templates", o.templates_retired],
              ["Templates by members", o.templates_community],
              ["Dreams", o.dreams],
              ["Duels running", o.duels_active],
              ["Proofs in 30 days", o.proofs_30d],
              ["Completed in 30 days", o.completed_30d],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="tabular-nums text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}
