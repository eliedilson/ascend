import type { Metadata } from "next";
import { Card, CardHeader } from "@/components/ui/card";
import { getAnalytics, getFirstWeek, type Analytics } from "@/lib/admin-data";

export const metadata: Metadata = { title: "Analytics · Admin" };

const weekLabel = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

function duration(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} h`;
  return `${Math.round(hours / 24)} days`;
}

function Stat({ label, value, hint, id }: { label: string; value: string | number; hint: string; id: string }) {
  return (
    <div className="h-full rounded-[14px] border border-line bg-surface p-4" data-stat={id}>
      <p className="text-xs font-medium text-ink-faint">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-ink">{value}</p>
      <p className="mt-1 text-xs text-ink-muted">{hint}</p>
    </div>
  );
}

/** Twelve weekly bars with the figure above each. The same numbers are in a table for screen readers. */
function WeeklyBars({ id, eyebrow, title, weeks, pick, note }: { id: string; eyebrow: string; title: string; weeks: Analytics["weekly"]; pick: (w: Analytics["weekly"][number]) => number; note?: string }) {
  const max = Math.max(1, ...weeks.map(pick));
  return (
    <Card data-chart={id}>
      <CardHeader eyebrow={eyebrow} title={title} />
      <div className="flex h-36 items-end gap-1.5" aria-hidden>
        {weeks.map((w, i) => {
          const n = pick(w);
          return (
            <div key={w.week} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`Week of ${weekLabel(w.week)}: ${n}`}>
              <span className="text-[11px] tabular-nums text-ink-muted">{n || ""}</span>
              <div
                className="w-full rounded-t-[4px]"
                style={{ height: `${n ? Math.max(4, (n / max) * 100) : 1.5}%`, background: !n ? "var(--border)" : i === weeks.length - 1 ? "var(--primary)" : "color-mix(in srgb, var(--primary) 55%, transparent)" }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-xs text-ink-faint" aria-hidden>
        <span>{weekLabel(weeks[0].week)}</span>
        <span>this week so far</span>
      </div>
      {note ? <p className="mt-3 text-xs text-ink-faint">{note}</p> : null}
      <table className="sr-only">
        <caption>{title}, by week</caption>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.week}>
              <th scope="row">Week of {weekLabel(w.week)}</th>
              <td>{pick(w)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export default async function AdminAnalyticsPage() {
  const [a, first] = await Promise.all([getAnalytics(), getFirstWeek()]);

  if (!a) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Analytics</h1>
        <Card data-analytics="missing">
          <p className="text-sm text-ink">Analytics are not set up in the database yet.</p>
          <p className="mt-1 text-sm text-ink-muted">
            Run <code className="font-mono text-ink">20261231000001_analytics.sql</code> in the Supabase SQL Editor, then reload this page.
          </p>
        </Card>
      </div>
    );
  }

  const change = a.active_7d - a.active_prev_7d;
  const steps: { key: keyof Analytics["funnel"]; label: string }[] = [
    { key: "signed_up", label: "Signed up" },
    { key: "onboarded", label: "Finished onboarding" },
    { key: "started", label: "Started a challenge" },
    { key: "logged", label: "Logged progress" },
    { key: "verified", label: "Verified a challenge" },
  ];
  const span = Math.max(1, ...a.cohorts.map((c) => c.kept.length));
  const anyone = a.funnel.signed_up > 0;

  return (
    <div className="space-y-6" data-analytics="ready">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Analytics</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          Active means someone did something real: logged progress, submitted proof, started or completed a challenge, checked in or added a dream. Opening the
          app does not count. Weeks run Monday to Sunday, UTC.
        </p>
      </div>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          id="active_7d"
          label="Active, last 7 days"
          value={a.active_7d}
          hint={change === 0 ? "Same as the 7 days before" : `${change > 0 ? "+" : "−"}${Math.abs(change)} on the 7 days before`}
        />
        <Stat id="active_28d" label="Active, last 28 days" value={a.active_28d} hint={`${pct(a.active_28d, a.funnel.signed_up)}% of everyone signed up`} />
        <Stat id="return" label="Weekly return" value={`${pct(a.active_7d, a.active_28d)}%`} hint="Of the month’s active people, the share active this week" />
        <Stat id="quiet" label="Gone quiet" value={a.quiet} hint="Have a running challenge, nothing done in 14 days" />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <WeeklyBars id="active" eyebrow="Last 12 weeks" title="Active people" weeks={a.weekly} pick={(w) => w.active} />
        <WeeklyBars id="signups" eyebrow="Last 12 weeks" title="New accounts" weeks={a.weekly} pick={(w) => w.signups} />
        <WeeklyBars id="verified" eyebrow="Last 12 weeks" title="Challenges verified" weeks={a.weekly} pick={(w) => w.verified} />
      </div>

      <Card data-chart="retention">
        <CardHeader eyebrow="By sign-up week" title="Retention" />
        <p className="-mt-2 mb-4 max-w-2xl text-sm text-ink-muted">
          Each row is the people who signed up in one week. Each column is the share of them who were active that many weeks later. Week 0 is the week they joined.
        </p>
        {anyone ? (
          <div className="tabs-scroll overflow-x-auto">
            <table className="w-full min-w-[34rem] border-separate border-spacing-1 text-sm">
              <thead>
                <tr className="text-xs text-ink-faint">
                  <th scope="col" className="px-2 py-1 text-left font-medium">
                    Signed up
                  </th>
                  <th scope="col" className="px-2 py-1 text-right font-medium">
                    People
                  </th>
                  {Array.from({ length: span }, (_, k) => (
                    <th key={k} scope="col" className="px-2 py-1 text-center font-medium">
                      Week {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {a.cohorts.map((c) => (
                  <tr key={c.week} data-cohort={c.week}>
                    <th scope="row" className="whitespace-nowrap px-2 py-1.5 text-left font-normal text-ink-muted">
                      {weekLabel(c.week)}
                    </th>
                    <td className="px-2 py-1.5 text-right tabular-nums text-ink">{c.size}</td>
                    {Array.from({ length: span }, (_, k) => {
                      if (k >= c.kept.length) return <td key={k} />;
                      if (!c.size) return <td key={k} className="rounded-[6px] bg-surface-2/40 px-2 py-1.5 text-center text-ink-faint">—</td>;
                      const share = pct(c.kept[k], c.size);
                      return (
                        <td
                          key={k}
                          data-kept={k}
                          title={`${c.kept[k]} of ${c.size}`}
                          className="rounded-[6px] px-2 py-1.5 text-center tabular-nums text-ink"
                          style={{ background: `color-mix(in srgb, var(--primary) ${Math.round(share * 0.45)}%, var(--surface-2))` }}
                        >
                          {share}%
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">Nobody has signed up yet.</p>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" data-chart="funnel">
          <CardHeader eyebrow="Everyone who signed up" title="From sign-up to a verified challenge" />
          <ol className="space-y-3">
            {steps.map((s, i) => {
              const n = a.funnel[s.key];
              const before = i ? a.funnel[steps[i - 1].key] : n;
              return (
                <li key={s.key} data-funnel={s.key} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate text-ink-muted">{s.label}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${pct(n, a.funnel.signed_up)}%` }} />
                  </span>
                  <span className="whitespace-nowrap text-right tabular-nums text-ink">
                    {n}
                    {i ? <span className="ml-2 text-xs text-ink-faint">{pct(n, before)}% of the step before</span> : null}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-xs text-ink-faint">
            {a.funnel.squad} {a.funnel.squad === 1 ? "person is" : "people are"} in a squad ({pct(a.funnel.squad, a.funnel.signed_up)}% of everyone).
          </p>
        </Card>

        <Card data-chart="speed">
          <CardHeader eyebrow="Typical person" title="How fast people get going" />
          <dl className="space-y-4 text-sm">
            <div>
              <dt className="text-ink-muted">Sign-up to finished onboarding</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-ink" data-speed="onboard">
                {duration(a.hours_to_onboard)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Sign-up to first logged progress</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-ink" data-speed="log">
                {duration(a.hours_to_first_log)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Active days per active person, this week</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-ink">{a.weekly[a.weekly.length - 1]?.days_each ?? 0}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-ink-faint">The two times are medians: half of people were faster, half slower.</p>
        </Card>
      </div>

      {first ? (
        <Card data-chart="first-week">
          <CardHeader eyebrow={`People who started since ${first.since}`} title="The first week" />
          {first.started ? (
            <>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-5 text-sm lg:grid-cols-4">
                {[
                  { id: "day1", label: "Logged on their first day", n: first.day1, of: first.started },
                  { id: "day2", label: "Came back on day 2", n: first.day2.n, of: first.day2.of },
                  { id: "three_days", label: "Logged on 3+ days of week 1", n: first.three_days.n, of: first.three_days.of },
                  { id: "week2", label: "Still logging in week 2", n: first.week2.n, of: first.week2.of },
                ].map((step) => (
                  <div key={step.id} data-first-week={step.id}>
                    <dt className="text-ink-muted">{step.label}</dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums text-ink">{step.of ? `${pct(step.n, step.of)}%` : "—"}</dd>
                    <dd className="text-xs tabular-nums text-ink-faint">
                      {step.of ? `${step.n} of ${step.of}` : "Nobody has been here long enough yet"}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 text-xs text-ink-faint" data-first-week="notes">
                {first.notes.sent
                  ? `${first.notes.sent} first-week ${first.notes.sent === 1 ? "note" : "notes"} sent; ${first.notes.followed} (${pct(first.notes.followed, first.notes.sent)}%) were followed by a log the same day.`
                  : "No first-week notes have gone out yet. They are sent by the morning job on days 2 to 7, only to people who have not logged that day."}{" "}
                Each step counts only the people who have been here long enough for it.
              </p>
            </>
          ) : (
            <p className="text-sm text-ink-muted">Nobody has started in the last eight weeks.</p>
          )}
        </Card>
      ) : null}

      <p className="text-xs text-ink-faint">Counts only. Money amounts, proofs, chat and coach conversations are never shown to admins.</p>
    </div>
  );
}
