import { ArrowRight, Check, Circle, Flag, Hourglass } from "lucide-react";
import Link from "next/link";
import { PillarChip } from "@/components/pillar";
import { EndBreakButton, PauseToggle, WelcomeBackActions } from "@/components/rhythm-controls";
import { QuickDone, TodayComplete, TodayLog } from "@/components/today-log";
import { buttonClass } from "@/components/ui/button";
import { challengeText } from "@/lib/challenge-text";
import { cn } from "@/lib/cn";
import { countdownLabel } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import type { LevelState, PillarScores } from "@/lib/levels";
import { PILLAR_META, type Pillar } from "@/lib/pillars";
import { MOMENT_TEXT } from "@/lib/moment-text";
import type { TodayData, TodayItem } from "@/lib/today";

const amount = (n: number, t: T) => (Number.isInteger(n) ? t.num(n) : t.num(n, { maximumFractionDigits: 2 }));
const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
// A challenge started from the library carries the library's English title and unit.
const titleOf = (row: TodayItem["row"], t: T) => challengeText(row.challenge, row.challenge.title, t);
const unitOf = (row: TodayItem["row"], t: T) => challengeText(row.challenge, row.challenge.unit, t);

function reason(item: TodayItem, t: T): string {
  const unit = unitOf(item.row, t);
  const left = t("{amount} {unit} to go", { amount: amount(item.remaining, t), unit });
  const when = item.row.deadline ? ` · ${countdownLabel(item.row.deadline, t).toLowerCase()}` : "";
  switch (item.kind) {
    case "complete":
      return t("Target reached. It is ready to complete.");
    case "log_today":
      return `${t("Daily · not logged yet today")} · ${left}`;
    case "catch_up":
      return `${left}${when} · ${t("a little behind your own pace")}`;
    case "on_pace":
      return `${t("On pace")} · ${left}${when}`;
    case "done_today":
      return `${t("Logged {amount} {unit} today", { amount: amount(item.loggedToday, t), unit })} · ${left}`;
    case "waiting":
      return t("With your squad for verification");
  }
}

function headline(today: TodayData, hasActive: boolean, t: T): string {
  if (today.onBreak) return t("You are on a break.");
  if (today.awayDays) return t("Welcome back.");
  if (!hasActive) return t("Nothing is running yet.");
  if (!today.next) return today.doneCount ? t("Done for today. The rest of the day is yours.") : t("Nothing needs you today.");
  if (today.openCount === 0) return t("Nothing is due today. One step keeps you on pace.");
  return today.openCount === 1 ? t("One thing to do today") : t("{n} things to do today", { n: today.openCount });
}

/** Why this action matters beyond today: the dream it is linked to, or the pillar it builds. */
function Contribution({ item, scores, state, t }: { item: TodayItem; scores: PillarScores; state: LevelState; t: T }) {
  if (item.dream) {
    return (
      <p className="text-sm text-ink-muted" data-today-toward="dream">
        {t.rich(
          "Builds toward <dream></dream> · the {percent}% milestone",
          {
            dream: () => (
              <Link key="dream" href={`/dreams/${item.dream!.id}`} className="font-medium text-ink underline-offset-2 hover:underline">
                {item.dream!.title}
              </Link>
            ),
          },
          { percent: item.dream.percent },
        )}
      </p>
    );
  }
  const pillars = item.row.challenge.pillars;
  const holding = pillars.find((p) => state.blockingPillars.includes(p));
  const pillar: Pillar = holding ?? pillars.reduce((low, p) => (scores[p] < scores[low] ? p : low), pillars[0]);
  return (
    <p className="text-sm text-ink-muted" data-today-toward="pillar">
      {t.rich(
        "Builds your <b>{pillar}</b> pillar, now at <n>{score}</n>",
        {
          b: (c) => (
            <span key="pillar" className="font-medium text-ink">
              {c}
            </span>
          ),
          n: (c) => (
            <span key="score" className="tabular-nums text-ink">
              {c}
            </span>
          ),
        },
        { pillar: t(PILLAR_META[pillar].label), score: scores[pillar] },
      )}
      {holding && state.next ? t(". It is what {level} is waiting on.", { level: t(state.next.title) }) : "."}
    </p>
  );
}

export async function TodayPanel({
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
  const t = await getT();
  // English keeps its day-before-month form ("Wednesday 16 December").
  const dateLabel = new Date(`${today.date}T00:00:00Z`).toLocaleDateString(t.locale === "en" ? "en-GB" : t.intl, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <section aria-labelledby="today-title" data-today className="rounded-[14px] border border-line bg-surface p-5 sm:p-6">
      <p className="eyebrow">{t("Today · {date}", { date: dateLabel })}</p>
      <h2 id="today-title" className="mt-2 text-xl font-semibold tracking-tight text-ink sm:text-2xl" data-today-headline>
        {headline(today, hasActive, t)}
      </h2>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          {today.awayDays ? (
            <div className="rounded-[14px] bg-surface-2/60 p-4 sm:p-5" data-today-welcome>
              <p className="text-sm leading-relaxed text-ink-muted">
                {t.rich(
                  "It has been <b>{n} days</b>. Everything you earned is exactly where you left it: your XP, your level and every verified challenge. Your dates did not wait, so you can move them all forward by the time you were away and pick up from here.",
                  {
                    b: (c) => (
                      <span key="days" className="font-medium text-ink">
                        {c}
                      </span>
                    ),
                  },
                  { n: today.awayDays },
                )}
              </p>
              <div className="mt-4">
                <WelcomeBackActions days={today.awayDays} />
              </div>
            </div>
          ) : null}
          {today.onBreak ? (
            <div className="rounded-[14px] bg-surface-2/60 p-4 sm:p-5" data-today-break>
              <p className="text-sm leading-relaxed text-ink-muted">
                {t.rich(
                  "Until <b>{date}</b>. Nothing is due and no reminders go out. Your streak is held, and when the break ends every running date moves forward by the days you took.",
                  {
                    b: (c) => (
                      <span key="until" className="font-medium text-ink">
                        {c}
                      </span>
                    ),
                  },
                  { date: t.date(today.onBreak.untilOn) },
                )}
              </p>
              <div className="mt-4">
                <EndBreakButton />
              </div>
            </div>
          ) : next ? (
            <div className="rounded-[14px] bg-surface-2/60 p-4 sm:p-5" data-today-next={next.kind}>
              <p className="text-sm font-medium text-primary">{t("Your next mission")}</p>
              <Link href={`/challenges/${next.row.id}`} className="mt-2 block text-lg font-semibold leading-snug tracking-tight text-ink hover:underline">
                {titleOf(next.row, t)}
              </Link>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {next.row.challenge.pillars.map((p) => (
                  <PillarChip key={p} pillar={p} muted />
                ))}
                <span className="text-sm text-ink-muted">{reason(next, t)}</span>
              </div>
              <Progress item={next} className="mt-4" t={t} />
              <div className="mt-3">
                <Contribution item={next} scores={scores} state={state} t={t} />
              </div>
              <div className="mt-4">
                {next.kind === "complete" && next.row.challenge.verification_level === "self" ? (
                  <TodayComplete id={next.row.id} title={titleOf(next.row, t)} />
                ) : next.kind === "complete" ? (
                  <Link href={`/challenges/${next.row.id}`} className={buttonClass("primary", "sm")}>
                    {t("Add proof and complete")} <ArrowRight size={14} aria-hidden />
                  </Link>
                ) : (
                  <TodayLog key={`${next.row.id}-${next.suggested}`} id={next.row.id} unit={unitOf(next.row, t)} suggested={next.suggested} date={today.date} title={titleOf(next.row, t)} />
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-[14px] bg-surface-2/60 p-4 sm:p-5" data-today-next="none">
              {hasActive ? (
                <p className="text-sm leading-relaxed text-ink-muted">
                  {today.doneCount
                    ? t("Everything open today is logged. Progress in ASCEND comes from what you do out there, not from time spent in here.")
                    : t("Your active challenges are with your squad for verification.")}
                </p>
              ) : (
                <>
                  <p className="text-sm leading-relaxed text-ink-muted">
                    {today.drafts
                      ? t.n(today.drafts, "You have {n} draft ready to start. Nothing counts until you start one.", "You have {n} drafts ready to start. Nothing counts until you start one.", { n: today.drafts })
                      : t("A mission gives today a shape. Create one yourself, or ask ASCEND AI to propose a few; nothing starts until you approve it.")}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href={today.drafts ? "/challenges?tab=drafts" : "/challenges/new"} className={buttonClass("primary", "sm")}>
                      {today.drafts ? t("See your drafts") : t("Create a challenge")}
                    </Link>
                    <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
                      {t("AI suggestions")}
                    </Link>
                  </div>
                </>
              )}
            </div>
          )}

          {rest.length ? (
            <div>
              <h3 className="text-sm font-medium text-ink-muted">{t("Also on your plate")}</h3>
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
                          {titleOf(item.row, t)}
                        </Link>
                        <p className="mt-0.5 text-xs text-ink-faint">
                          {reason(item, t)}
                          {item.dream ? ` · ${t("toward {dream}", { dream: item.dream.title })}` : ""}
                        </p>
                      </div>
                      {item.open && item.kind !== "complete" && item.suggested > 0 ? (
                        <QuickDone id={item.row.id} unit={unitOf(item.row, t)} suggested={item.suggested} date={today.date} title={titleOf(item.row, t)} />
                      ) : (
                        <span className="shrink-0 text-xs tabular-nums text-ink-muted">{pct(item)}%</span>
                      )}
                    </li>
                  );
                })}
              </ul>
              {more > 0 ? (
                <Link href="/challenges" className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
                  {t("{n} more", { n: more })} <ArrowRight size={14} aria-hidden />
                </Link>
              ) : null}
            </div>
          ) : null}
          {today.paused.length ? (
            <div data-today-paused>
              <h3 className="text-sm font-medium text-ink-muted">{t("Paused")}</h3>
              <ul className="mt-2 divide-y divide-line">
                {today.paused.map(({ row, since }) => (
                  <li key={row.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <Link href={`/challenges/${row.id}`} className="block truncate text-sm font-medium text-ink-muted hover:underline">
                        {titleOf(row, t)}
                      </Link>
                      <p className="mt-0.5 text-xs text-ink-faint">{t("Paused since {date}. Its date moves forward when you resume.", { date: t.date(since) })}</p>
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
            <h3 className="text-sm font-medium text-ink-muted">{t("This week so far")}</h3>
            <ol className="mt-3 flex gap-1.5" aria-label={t("Days this week with logged or verified work")}>
              {today.week.days.map((d, i) => (
                <li key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
                  <span
                    className={cn(
                      "flex h-8 w-full max-w-9 items-center justify-center rounded-[10px] border text-xs font-medium",
                      d.active ? "border-primary/50 bg-primary/20 text-ink" : d.future ? "border-line/60 text-ink-faint/60" : "border-line text-ink-faint",
                      d.today && "ring-2 ring-primary/50 ring-offset-2 ring-offset-surface",
                    )}
                    data-day={d.active ? "active" : d.future ? "future" : "idle"}
                  >
                    {d.active ? <Check size={13} aria-hidden /> : t.locale === "en" ? DAY_LETTERS[i] : t(DAY_NAMES[i]).charAt(0).toUpperCase()}
                    <span className="sr-only">
                      {t(DAY_NAMES[i])}: {d.active ? t("work logged") : d.future ? t("still to come") : t("nothing logged")}
                      {d.today ? t(" (today)") : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <dl className="mt-4 grid grid-cols-3 gap-2">
              {[
                { label: t("Verified"), value: today.week.verified, key: "verified" },
                { label: t("XP earned"), value: t.num(today.week.xp), key: "xp" },
                { label: t("Sessions"), value: today.week.sessions, key: "sessions" },
              ].map((s) => (
                <div key={s.key} className="rounded-[10px] bg-surface-2/60 px-3 py-2.5">
                  <dd className="text-lg font-semibold tabular-nums tracking-tight text-ink" data-week={s.key}>
                    {s.value}
                  </dd>
                  <dt className="text-xs text-ink-faint">{s.label}</dt>
                </div>
              ))}
            </dl>
            {today.week.activeDays === 0 ? <p className="mt-3 text-xs text-ink-faint">{t("A new week. Whatever came before, it starts with one logged step.")}</p> : null}
            {today.moments.length ? (
              <ul className="mt-3 space-y-1.5" data-today-moments>
                {today.moments.map((m) => (
                  <li key={m.id} className="moment-in flex items-start gap-2 text-sm text-ink">
                    <Flag size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                    <span>
                      {t.rich(
                        "<b>{moment}</b> on “{title}”.",
                        {
                          b: (c) => (
                            <span key="moment" className="font-medium">
                              {c}
                            </span>
                          ),
                        },
                        { moment: t(MOMENT_TEXT[m.percent]), title: m.title },
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {today.attention.length ? (
            <div data-today-attention>
              <h3 className="text-sm font-medium text-ink-muted">{t("Needs a decision")}</h3>
              <ul className="mt-2 space-y-2">
                {today.attention.map((a) => (
                  <li key={a.key} className="flex items-start justify-between gap-3 rounded-[10px] bg-surface-2/60 px-3 py-2.5">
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
            <h3 className="text-sm font-medium text-ink-muted">{t("Balance")}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {t.rich(
                "<b>{pillar}</b> is your lowest pillar at <n>{score}</n>.",
                {
                  b: (c) => (
                    <span key="pillar" className="font-medium text-ink">
                      {c}
                    </span>
                  ),
                  n: (c) => (
                    <span key="score" className="tabular-nums text-ink">
                      {c}
                    </span>
                  ),
                },
                { pillar: t(PILLAR_META[focus].label), score: scores[focus] },
              )}{" "}
              {focusCovered
                ? t("One of your active challenges is building it.")
                : t.rich("Nothing active builds it yet. <a>Get a suggestion</a>", {
                    a: (c) => (
                      <Link key="suggest" href="/challenges/suggest" className="font-medium text-primary hover:text-primary-hover">
                        {c}
                      </Link>
                    ),
                  })}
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

function Progress({ item, className, t }: { item: TodayItem; className?: string; t: T }) {
  const c = item.row.challenge;
  const value = pct(item);
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-3 text-xs text-ink-muted">
        <span className="tabular-nums">
          {amount(Number(item.row.progress), t)} / {amount(Number(c.target_value), t)} {unitOf(item.row, t)}
        </span>
        <span className="tabular-nums">{value}%</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={t("Progress on {title}", { title: titleOf(item.row, t) })}>
        <div className="bar-fill h-full rounded-full" data-pillar-fill={c.pillars[0]} style={{ width: `${value}%`, background: PILLAR_META[c.pillars[0]]?.fill ?? "var(--primary)" }} />
      </div>
    </div>
  );
}
