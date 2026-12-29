import Link from "next/link";
import { cn } from "@/lib/cn";
import { getT } from "@/lib/i18n/server";
import type { LevelState, PillarScores } from "@/lib/levels";
import { PILLARS, PILLAR_META } from "@/lib/pillars";
import { PillarIcon } from "./pillar";

const SIZE = 96;
const STROKE = 7;
const RADIUS = (SIZE - STROKE) / 2;
const ROUND = 2 * Math.PI * RADIUS;

/**
 * The top of Mission Control: who you are becoming, at a glance. The level as a ring that
 * fills with points, this week's points beside the last eight weeks, the streak, and the
 * six pillars in their own colours. Everything here is earned by verified work.
 */
export async function MissionHero({
  greeting,
  mission,
  state,
  xp,
  scores,
  weeks,
  verified,
  streak,
  streakBonus,
  streakNote,
}: {
  greeting: string;
  mission: string | null;
  state: LevelState;
  xp: number;
  scores: PillarScores;
  /** Points earned in each of the last eight weeks, oldest first; the last one is this week. */
  weeks: number[];
  verified: number;
  streak: number;
  streakBonus: number;
  streakNote: string | null;
}) {
  const t = await getT();
  const { current, next } = state;
  const filled = Math.max(state.xpProgress, xp > 0 ? 0.02 : 0);
  const thisWeek = weeks[weeks.length - 1] ?? 0;
  const tallest = Math.max(1, ...weeks);
  const anyWeek = weeks.some((w) => w > 0);

  return (
    <section className="rounded-[14px] border border-line bg-surface p-5 sm:p-7" data-mission-hero>
      <div className="flex items-center gap-4 sm:gap-6">
        <div
          className="relative shrink-0"
          style={{ width: SIZE, height: SIZE }}
          role="progressbar"
          aria-label={next ? t("XP progress to level {n}", { n: next.level }) : t("XP")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(state.xpProgress * 100)}
          data-level-ring
        >
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="-rotate-90" aria-hidden>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="var(--surface-3)" strokeWidth={STROKE} />
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              stroke="var(--primary)"
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={ROUND}
              strokeDashoffset={ROUND * (1 - filled)}
              className="ring-fill"
            />
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-ink-faint">{t("Level")}</p>
              <p className="text-3xl font-semibold leading-none tracking-tight tabular-nums text-ink" data-level-number>
                {current.level}
              </p>
            </div>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-[1.75rem] sm:leading-9">{greeting}</h1>
          {mission ? <p className="mt-1 line-clamp-1 text-sm text-ink-muted sm:text-base">{mission}</p> : null}
          <p className="mt-2 text-sm text-ink-muted" data-level-line>
            <span className="font-medium text-ink">{t(current.title)}</span>
            <span className="mx-2 text-ink-faint" aria-hidden>
              ·
            </span>
            {next
              ? state.xpToNext > 0
                ? t.rich(
                    "<b>{xp} XP</b> to {level}.",
                    {
                      b: (c) => (
                        <span key="xp" className="tabular-nums text-ink">
                          {c}
                        </span>
                      ),
                    },
                    { xp: t.num(state.xpToNext), level: t(next.title) },
                  )
                : t("You have the XP for {level}.", { level: t(next.title) })
              : t("You’ve reached the highest level.")}
          </p>
        </div>
      </div>

      {/* Three flat tiles: a small label, one number. The eight-week bars appear once there is something to draw. */}
      <dl className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-[12px] bg-surface-2/60 p-3 sm:p-4" data-hero-stat="week">
          <dt className="min-h-8 text-xs leading-4 text-ink-muted sm:min-h-0">{t("XP this week")}</dt>
          <dd className="mt-2 flex items-end justify-between gap-2">
            <span className="text-2xl font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-[2rem]">{t.num(thisWeek)}</span>
            <span className={cn("h-7 items-end gap-[3px]", anyWeek ? "hidden sm:flex" : "hidden")} role="img" aria-label={t("XP earned, last 8 weeks")} data-hero-weeks>
              {weeks.map((value, i) => (
                <span
                  key={i}
                  className="bar-rise w-1.5 rounded-[2px]"
                  style={{ height: `${value ? Math.max(14, (value / tallest) * 100) : 8}%`, background: i === weeks.length - 1 ? "var(--primary)" : value ? "var(--text-faint)" : "var(--surface-3)" }}
                />
              ))}
            </span>
          </dd>
        </div>
        <div className="rounded-[12px] bg-surface-2/60 p-3 sm:p-4" data-hero-stat="streak">
          <dt className="min-h-8 text-xs leading-4 text-ink-muted sm:min-h-0">{t("Weeks in a row")}</dt>
          <dd className="mt-2">
            <span className="text-2xl font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-[2rem]" data-streak data-streak-bonus={streakBonus}>
              {streak}
              <span className="sr-only"> {t.n(streak, "week", "weeks")}</span>
            </span>
          </dd>
        </div>
        <div className="rounded-[12px] bg-surface-2/60 p-3 sm:p-4" data-hero-stat="verified">
          <dt className="min-h-8 text-xs leading-4 text-ink-muted sm:min-h-0">{t("Verified challenges")}</dt>
          <dd className="mt-2 text-2xl font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-[2rem]">{t.num(verified)}</dd>
        </div>
      </dl>
      {streakNote ? (
        <p className="mt-3 text-xs text-ink-faint" data-streak-note>
          {streakNote}
        </p>
      ) : null}

      {/* The six pillars as one quiet strip: the score first, the name under it, colour only in the bar. */}
      <ul className="mt-2 grid grid-cols-3 gap-x-5 gap-y-5 rounded-[12px] bg-surface-2/60 p-3 sm:mt-3 sm:p-4 lg:grid-cols-6" aria-label={t("Six pillars")} data-hero-pillars>
        {PILLARS.map((p) => (
          <li key={p} className="min-w-0">
            <Link href={`/journey/${p}`} className="group block rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
              <span className="block text-lg font-semibold leading-none tabular-nums text-ink">{scores[p]}</span>
              <span className="mt-1.5 block truncate text-xs text-ink-muted group-hover:text-ink">{t(PILLAR_META[p].short)}</span>
              <span className="mt-2 block h-1 overflow-hidden rounded-full bg-surface-3">
                <span className="bar-fill block h-full rounded-full" data-pillar-fill={p} style={{ width: `${Math.max(scores[p], scores[p] > 0 ? 3 : 0)}%`, background: PILLAR_META[p].fill }} />
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {next && state.blockingPillars.length > 0 ? (
        <div className="mt-5 rounded-[10px] bg-surface-2/60 px-3.5 py-3" data-level-hold>
          <p className="text-sm text-ink">
            {state.blockedByBalance ? t("Level-up on hold: ") : ""}
            {t.rich(
              "{level} also needs <b>{score}</b> in every pillar.",
              {
                b: (c) => (
                  <span key="score" className="font-semibold">
                    {c}
                  </span>
                ),
              },
              { level: t(next.title), score: next.min_pillar_score },
            )}
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            {state.blockingPillars.map((p) => (
              <li key={p} className="flex items-center gap-1.5 text-sm text-ink-muted">
                <PillarIcon pillar={p} size={14} />
                {t(PILLAR_META[p].label)}
                <span className="tabular-nums text-ink">
                  {scores[p]}/{next.min_pillar_score}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
