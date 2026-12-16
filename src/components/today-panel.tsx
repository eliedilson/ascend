import { ArrowRight, Check, Circle, Flag, Hourglass } from "lucide-react";
import Link from "next/link";
import { PillarChip } from "@/components/pillar";
import { EndBreakButton, PauseToggle, WelcomeBackActions } from "@/components/rhythm-controls";
import { TodayLog } from "@/components/today-log";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { countdownLabel, formatDate } from "@/lib/dates";
import type { LevelState, PillarScores } from "@/lib/levels";
import { PILLAR_META, type Pillar } from "@/lib/pillars";
import { MOMENT_TEXT } from "@/lib/moment-text";
import type { TodayData, TodayItem } from "@/lib/today";

const amount = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 2 }));
const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function reason(item: TodayItem): string {
  const c = item.row.challenge;
  const left = `${amount(item.remaining)} ${c.unit} to go`;
  const when = item.row.deadline ? ` · ${countdownLabel(item.row.deadline).toLowerCase()}` : "";
  switch (item.kind) {
    case "complete":
      return "Target reached. It is ready to complete.";
    case "log_today":
      return `Daily · not logged yet today · ${left}`;
    case "catch_up":
      return `${left}${when} · a little behind your own pace`;
    case "on_pace":
      return `On pace · ${left}${when}`;
    case "done_today":
      return `Logged ${amount(item.loggedToday)} ${c.unit} today · ${left}`;
    case "waiting":
      return "With your squad for verification";
  }
}

function headline(today: TodayData, hasActive: boolean): string {
  if (today.onBreak) return "You are on a break.";
  if (today.awayDays) return "Welcome back.";
  if (!hasActive) return "Nothing is running yet.";
  if (!today.next) return today.doneCount ? "Done for today. The rest of the day is yours." : "Nothing needs you today.";
  if (today.openCount === 0) return "Nothing is due today. One step keeps you on pace.";
  return today.openCount === 1 ? "One thing to do today" : `${today.openCount} things to do today`;
}

/** Why this action matters beyond today: the dream it is linked to, or the pillar it builds. */
function Contribution({ item, scores, state }: { item: TodayItem; scores: PillarScores; state: LevelState }) {
  if (item.dream) {
    return (
      <p className="text-sm text-ink-muted" data-today-toward="dream">
        Builds toward{" "}
        <Link href={`/dreams/${item.dream.id}`} className="font-medium text-ink underline-offset-2 hover:underline">
          {item.dream.title}
        </Link>{" "}
        · the {item.dream.percent}% milestone
      </p>
    );
  }
  const pillars = item.row.challenge.pillars;
  const holding = pillars.find((p) => state.blockingPillars.includes(p));
  const pillar: Pillar = holding ?? pillars.reduce((low, p) => (scores[p] < scores[low] ? p : low), pillars[0]);
  return (
    <p className="text-sm text-ink-muted" data-today-toward="pillar">
      Builds your <span className="font-medium text-ink">{PILLAR_META[pillar].label}</span> pillar, now at <span className="font-mono text-ink">{scores[pillar]}</span>
      {holding && state.next ? `. It is what ${state.next.title} is waiting on.` : "."}
    </p>
  );
}

export function TodayPanel({
  today,
  scores,
  state,
  focus,
  focusCovered,
  hasActive,
}: {
  today: TodayData;
  scores: PillarScores;
  state: LevelState;
  /** The pillar most worth attention (lowest, or the one holding the next level back). */
  focus: Pillar;
  focusCovered: boolean;
  hasActive: boolean;
}) {
  const { next } = today;
  const rest = today.onBreak ? [] : today.items.filter((i) => i !== next).slice(0, 4);
  const more = today.onBreak ? 0 : today.items.length - (next ? 1 : 0) - rest.length;
  const dateLabel = new Date(`${today.date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <section aria-labelledby="today-title" data-today className="rounded-[16px] border border-line bg-surface p-5 sm:p-6">
      <p className="eyebrow">Today · {dateLabel}</p>
      <h2 id="today-title" className="mt-2 text-xl font-semibold tracking-tight text-ink sm:text-2xl" data-today-headline>
        {headline(today, hasActive)}
      </h2>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          {today.awayDays ? (
            <div className="rounded-[14px] border border-line bg-surface-2/60 p-4 sm:p-5" data-today-welcome>
              <p className="text-sm leading-relaxed text-ink-muted">
                It has been <span className="font-medium text-ink">{today.awayDays} days</span>. Everything you earned is exactly where you left it: your XP, your level and
                every verified challenge. Your dates did not wait, so you can move them all forward by the time you were away and pick up from here.
              </p>
              <div className="mt-4">
                <WelcomeBackActions days={today.awayDays} />
              </div>
            </div>
          ) : null}
          {today.onBreak ? (
            <div className="rounded-[14px] border border-line bg-surface-2/60 p-4 sm:p-5" data-today-break>
              <p className="text-sm leading-relaxed text-ink-muted">
                Until <span className="font-medium text-ink">{formatDate(today.onBreak.untilOn)}</span>. Nothing is due and no reminders go out. Your streak is held, and
                when the break ends every running date moves forward by the days you took.
              </p>
              <div className="mt-4">
                <EndBreakButton />
              </div>
            </div>
          ) : next ? (
            <div className="rounded-[14px] border border-primary/35 bg-primary/[0.06] p-4 sm:p-5" data-today-next={next.kind}>
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary">Your next mission</p>
              <Link href={`/challenges/${next.row.id}`} className="mt-2 block text-lg font-semibold leading-snug tracking-tight text-ink hover:underline">
                {next.row.challenge.title}
              </Link>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {next.row.challenge.pillars.map((p) => (
                  <PillarChip key={p} pillar={p} muted />
                ))}
                <span className="text-sm text-ink-muted">{reason(next)}</span>
              </div>
              <Progress item={next} className="mt-4" />
              <div className="mt-3">
                <Contribution item={next} scores={scores} state={state} />
              </div>
              <div className="mt-4">
                {next.kind === "complete" ? (
                  <Link href={`/challenges/${next.row.id}`} className={buttonClass("primary", "sm")}>
                    Add proof and complete <ArrowRight size={14} aria-hidden />
                  </Link>
                ) : (
                  <TodayLog key={`${next.row.id}-${next.suggested}`} id={next.row.id} unit={next.row.challenge.unit} suggested={next.suggested} date={today.date} title={next.row.challenge.title} />
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-[14px] border border-line bg-surface-2/60 p-4 sm:p-5" data-today-next="none">
              {hasActive ? (
                <p className="text-sm leading-relaxed text-ink-muted">
                  {today.doneCount
                    ? "Everything open today is logged. Progress in ASCEND comes from what you do out there, not from time spent in here."
                    : "Your active challenges are with your squad for verification."}
                </p>
              ) : (
                <>
                  <p className="text-sm leading-relaxed text-ink-muted">
                    {today.drafts
                      ? `You have ${today.drafts} draft${today.drafts === 1 ? "" : "s"} ready to start. Nothing counts until you start one.`
                      : "A mission gives today a shape. Create one yourself, or ask ASCEND AI to propose a few; nothing starts until you approve it."}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href={today.drafts ? "/challenges?tab=drafts" : "/challenges/new"} className={buttonClass("primary", "sm")}>
                      {today.drafts ? "See your drafts" : "Create a challenge"}
                    </Link>
                    <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
                      AI suggestions
                    </Link>
                  </div>
                </>
              )}
            </div>
          )}

          {rest.length ? (
            <div>
              <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">Also on your plate</h3>
              <ul className="mt-2 divide-y divide-line" data-today-list>
                {rest.map((item) => {
                  const Icon = item.kind === "done_today" ? Check : item.kind === "waiting" ? Hourglass : Circle;
                  return (
                    <li key={item.row.id} className="flex items-start gap-3 py-3" data-today-item={item.kind}>
                      <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full", item.kind === "done_today" ? "bg-success/15 text-success" : "text-ink-faint")}>
                        <Icon size={item.kind === "done_today" ? 12 : 15} aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link href={`/challenges/${item.row.id}`} className={cn("block truncate text-sm font-medium hover:underline", item.open ? "text-ink" : "text-ink-muted")}>
                          {item.row.challenge.title}
                        </Link>
                        <p className="mt-0.5 text-xs text-ink-faint">
                          {reason(item)}
                          {item.dream ? ` · toward ${item.dream.title}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">{pct(item)}%</span>
                    </li>
                  );
                })}
              </ul>
              {more > 0 ? (
                <Link href="/challenges" className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
                  {more} more <ArrowRight size={14} aria-hidden />
                </Link>
              ) : null}
            </div>
          ) : null}
          {today.paused.length ? (
            <div data-today-paused>
              <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">Paused</h3>
              <ul className="mt-2 divide-y divide-line">
                {today.paused.map(({ row, since }) => (
                  <li key={row.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <Link href={`/challenges/${row.id}`} className="block truncate text-sm font-medium text-ink-muted hover:underline">
                        {row.challenge.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-ink-faint">Paused since {formatDate(since)}. Its date moves forward when you resume.</p>
                    </div>
                    <PauseToggle id={row.id} paused size="sm" />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="min-w-0 space-y-5">
          <div data-today-week>
            <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">This week so far</h3>
            <ol className="mt-3 flex gap-1.5" aria-label="Days this week with logged or verified work">
              {today.week.days.map((d, i) => (
                <li key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
                  <span
                    className={cn(
                      "flex h-8 w-full max-w-9 items-center justify-center rounded-[9px] border text-[11px] font-medium",
                      d.active ? "border-primary/50 bg-primary/20 text-ink" : d.future ? "border-line/60 text-ink-faint/60" : "border-line text-ink-faint",
                      d.today && "ring-2 ring-primary/50 ring-offset-2 ring-offset-surface",
                    )}
                    data-day={d.active ? "active" : d.future ? "future" : "idle"}
                  >
                    {d.active ? <Check size={13} aria-hidden /> : DAY_LETTERS[i]}
                    <span className="sr-only">
                      {DAY_NAMES[i]}: {d.active ? "work logged" : d.future ? "still to come" : "nothing logged"}
                      {d.today ? " (today)" : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <dl className="mt-4 grid grid-cols-3 gap-2">
              {[
                { label: "Verified", value: today.week.verified, key: "verified" },
                { label: "XP earned", value: today.week.xp.toLocaleString("en-US"), key: "xp" },
                { label: "Sessions", value: today.week.sessions, key: "sessions" },
              ].map((s) => (
                <div key={s.key} className="rounded-[10px] border border-line bg-surface-2/60 px-3 py-2.5">
                  <dd className="text-lg font-semibold tabular-nums tracking-tight text-ink" data-week={s.key}>
                    {s.value}
                  </dd>
                  <dt className="text-[11px] text-ink-faint">{s.label}</dt>
                </div>
              ))}
            </dl>
            {today.week.activeDays === 0 ? <p className="mt-3 text-xs text-ink-faint">A new week. Whatever came before, it starts with one logged step.</p> : null}
            {today.moments.length ? (
              <ul className="mt-3 space-y-1.5" data-today-moments>
                {today.moments.map((m) => (
                  <li key={m.id} className="moment-in flex items-start gap-2 text-sm text-ink">
                    <Flag size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                    <span>
                      <span className="font-medium">{MOMENT_TEXT[m.percent]}</span> on “{m.title}”.
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {today.attention.length ? (
            <div data-today-attention>
              <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">Needs a decision</h3>
              <ul className="mt-2 space-y-2">
                {today.attention.map((a) => (
                  <li key={a.key} className="flex items-start justify-between gap-3 rounded-[10px] border border-line bg-surface-2/60 px-3 py-2.5">
                    <p className="min-w-0 text-sm leading-snug text-ink-muted">{a.text}</p>
                    <Link href={a.href} className="shrink-0 text-sm font-medium text-primary hover:text-primary-hover">
                      {a.action}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div data-today-balance>
            <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">Balance</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">{PILLAR_META[focus].label}</span> is your lowest pillar at <span className="font-mono text-ink">{scores[focus]}</span>.{" "}
              {focusCovered ? (
                "One of your active challenges is building it."
              ) : (
                <>
                  Nothing active builds it yet.{" "}
                  <Link href="/challenges/suggest" className="font-medium text-primary hover:text-primary-hover">
                    Get a suggestion
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function pct(item: TodayItem): number {
  const target = Number(item.row.challenge.target_value);
  return target > 0 ? Math.min(100, Math.round((Number(item.row.progress) / target) * 100)) : 0;
}

function Progress({ item, className }: { item: TodayItem; className?: string }) {
  const c = item.row.challenge;
  const value = pct(item);
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3 text-xs text-ink-muted">
        <span className="font-mono tabular-nums">
          {amount(Number(item.row.progress))} / {amount(Number(c.target_value))} {c.unit}
        </span>
        <span className="font-mono tabular-nums">{value}%</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={`Progress on ${c.title}`}>
        <div className="bar-fill h-full rounded-full bg-primary" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
