import { Flame } from "lucide-react";
import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import type { LevelState, PillarScores } from "@/lib/levels";
import { PILLARS, PILLAR_META } from "@/lib/pillars";
import { PillarIcon } from "./pillar";

const SIZE = 132;
const STROKE = 9;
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
  streakNote: string;
}) {
  const t = await getT();
  const { current, next } = state;
  const filled = Math.max(state.xpProgress, xp > 0 ? 0.02 : 0);
  const thisWeek = weeks[weeks.length - 1] ?? 0;
  const tallest = Math.max(1, ...weeks);

  return (
    <section className="rounded-[14px] border border-line bg-surface p-5 sm:p-7" data-mission-hero>
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <div
          className="relative mx-auto shrink-0 sm:mx-0"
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
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">{t("Level")}</p>
              <p className="text-4xl font-semibold leading-none tracking-tight tabular-nums text-ink" data-level-number>
                {current.level}
              </p>
            </div>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="eyebrow">{t("Mission Control")}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{greeting}</h1>
          {mission ? <p className="mt-2 line-clamp-3 max-w-2xl leading-relaxed text-ink-muted">{mission}</p> : null}
          <p className="mt-3 text-sm text-ink-muted" data-level-line>
            <span className="font-medium text-ink">{t(current.title)}</span>
            <span className="mx-2 text-ink-faint" aria-hidden>
              ·
            </span>
            <span className="tabular-nums">
              {t.num(xp)}
              {next ? ` / ${t.num(next.xp_required)}` : ""} {t("XP")}
            </span>
            <span className="mx-2 text-ink-faint" aria-hidden>
              ·
            </span>
            {next
              ? state.xpToNext > 0
                ? t.rich(
                    "<b>{xp} XP</b> to {level}.",
                    {
                      b: (c) => (
                        <span key="xp" className="text-ink">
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

      <dl className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="col-span-2 flex items-end justify-between gap-3 rounded-[10px] bg-surface-2/60 px-4 py-3.5 sm:col-span-1" data-hero-stat="week">
          <div>
            <dt className="text-xs text-ink-muted">{t("Earned this week")}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-ink">
              {t.num(thisWeek)} <span className="text-sm font-normal text-ink-muted">{t("XP")}</span>
            </dd>
          </div>
          <div className="flex h-9 items-end gap-[3px]" role="img" aria-label={t("XP earned, last 8 weeks")} data-hero-weeks>
            {weeks.map((value, i) => (
              <span
                key={i}
                className="bar-rise w-1.5 rounded-[2px]"
                style={{ height: `${value ? Math.max(14, (value / tallest) * 100) : 8}%`, background: i === weeks.length - 1 ? "var(--primary)" : value ? "var(--text-faint)" : "var(--surface-3)" }}
              />
            ))}
          </div>
        </div>
        <div className="rounded-[10px] bg-surface-2/60 px-4 py-3.5" data-hero-stat="streak">
          <dt className="text-xs text-ink-muted">{t("Streak")}</dt>
          <dd className="mt-1 flex items-center gap-2">
            <Flame size={18} className={streak > 0 ? "text-warning" : "text-ink-faint"} aria-hidden />
            <span className="text-2xl font-semibold tracking-tight tabular-nums text-ink" data-streak data-streak-bonus={streakBonus}>
              {streak}
              <span className="ml-2 text-sm font-normal text-ink-muted">{t.n(streak, "week", "weeks")}</span>
            </span>
          </dd>
        </div>
        <div className="rounded-[10px] bg-surface-2/60 px-4 py-3.5" data-hero-stat="verified">
          <dt className="text-xs text-ink-muted">{t("Verified challenges")}</dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-ink">{t.num(verified)}</dd>
        </div>
      </dl>
      <p className="mt-2.5 text-sm text-ink-muted" data-streak-note>
        {streakNote}
      </p>

      <ul className="mt-5 grid grid-cols-2 gap-x-5 gap-y-3.5 border-t border-line pt-5 sm:grid-cols-3 lg:grid-cols-6" aria-label={t("Six pillars")} data-hero-pillars>
        {PILLARS.map((p) => (
          <li key={p}>
            <Link href={`/journey/${p}`} className="group block rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
              <span className="flex items-center justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 text-ink-muted group-hover:text-ink">
                  <PillarIcon pillar={p} size={13} />
                  <span className="truncate">{t(PILLAR_META[p].short)}</span>
                </span>
                <span className="tabular-nums text-ink">{scores[p]}</span>
              </span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-3">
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
