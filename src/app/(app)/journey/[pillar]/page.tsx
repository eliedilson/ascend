import { libraryTitle } from "@/lib/challenge-text";
import { badgeDescription } from "@/lib/badge-text";
import { ArrowLeft, ArrowRight, Check, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeIcon } from "@/components/badge-icon";
import { ChallengeItem } from "@/components/challenge-item";
import { PillarIcon } from "@/components/pillar";
import { SkillTree } from "@/components/skill-tree";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { getBadges } from "@/lib/coach-data";
import { getLevels, getPillarScores, getSession, getUserChallenges } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { levelState } from "@/lib/levels";
import { getPillarJourney } from "@/lib/pillar-journey";
import { PILLAR_RANKS, pillarRank } from "@/lib/pillar-rank";
import { PILLARS, PILLAR_META, isPillar } from "@/lib/pillars";
import { getRhythm } from "@/lib/rhythm";
import { formatMoney, monthLabel } from "@/lib/money";
import { getMoneyGlance } from "@/lib/money-data";

export async function generateMetadata({ params }: { params: Promise<{ pillar: string }> }): Promise<Metadata> {
  const { pillar } = await params;
  const t = await getT();
  return { title: isPillar(pillar) ? t(PILLAR_META[pillar].label) : t("Pillar") };
}

const VERIFIED_BY = { self: "Self-verified", proof: "Verified with proof", peer: "Verified by peers" } as const;

export default async function PillarPage({ params }: { params: Promise<{ pillar: string }> }) {
  const { pillar } = await params;
  if (!isPillar(pillar)) notFound();
  const meta = PILLAR_META[pillar];
  const t = await getT();
  const label = t(meta.label);

  const [{ profile }, scores, levels, challenges, badges, data, rhythm, glance] = await Promise.all([
    getSession(),
    getPillarScores(),
    getLevels(),
    getUserChallenges(),
    getBadges(),
    getPillarJourney(pillar),
    getRhythm(),
    // The money log belongs to the Financial pillar only.
    pillar === "wealth" ? getMoneyGlance() : null,
  ]);

  const score = scores[pillar];
  const rank = pillarRank(score);
  const state = levelState(levels, profile.level, profile.xp, scores);
  // The first level ahead that asks for a minimum in every pillar, if this pillar is still under it.
  const gate = levels.filter((l) => l.level > profile.level && l.min_pillar_score > 0).sort((a, b) => a.level - b.level)[0] ?? null;
  const holding = gate && score < gate.min_pillar_score ? gate : null;
  const isNext = Boolean(holding && state.next && holding.level === state.next.level);
  const mine = challenges.filter((c) => c.challenge.pillars.includes(pillar));
  const active = mine.filter((c) => c.status === "active");
  const drafts = mine.filter((c) => c.status === "draft");
  const pillarBadges = badges.filter((b) => b.pillar === pillar);
  const order = PILLARS.indexOf(pillar);
  const previous = PILLARS[(order + PILLARS.length - 1) % PILLARS.length];
  const following = PILLARS[(order + 1) % PILLARS.length];

  // What raises this pillar next: the running challenge closest to its target.
  const closest = [...active]
    .filter((c) => !rhythm.paused[c.id])
    .sort((a, b) => Number(b.progress) / Number(b.challenge.target_value) - Number(a.progress) / Number(a.challenge.target_value))[0];
  const journey = data?.journey ?? null;
  const maxWeek = Math.max(1, ...(journey?.weeks ?? []).map((w) => w.points));

  return (
    <div data-pillar-page={pillar}>
      <Link href="/journey" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> {t("My Journey")}
      </Link>

      <header className="mt-4 rounded-[14px] border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <PillarIcon pillar={pillar} size={14} muted /> {t("Pillar")}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{label}</h1>
            <p className="mt-2 max-w-xl text-ink-muted">{t(meta.tagline)}</p>
          </div>
          <div className="text-right">
            <p className="text-4xl font-semibold tabular-nums tracking-tight text-ink" data-pillar-score>
              {score}
              <span className="text-base font-normal text-ink-faint"> / 100</span>
            </p>
            <p className="mt-1 text-sm font-medium" style={{ color: "var(--text-muted)" }} data-pillar-rank>
              {t(rank.name)}
            </p>
          </div>
        </div>

        <div className="mt-6" data-pillar-milestones>
          <div className="relative h-2 rounded-full bg-surface-3">
            <div className="bar-fill h-full rounded-full" data-pillar-fill={pillar} style={{ width: `${score}%`, background: PILLAR_META[pillar].fill }} />
            {PILLAR_RANKS.slice(1, -1).map((r) => (
              <span key={r.at} aria-hidden className="absolute top-1/2 h-3.5 w-px -translate-y-1/2 bg-bg/80" style={{ left: `${r.at}%` }} />
            ))}
          </div>
          <ol className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2 text-xs sm:grid-cols-6">
            {PILLAR_RANKS.map((r) => {
              const reached = score >= r.at;
              return (
                <li key={r.at} className={cn("flex items-center gap-1.5", reached ? "text-ink" : "text-ink-faint")} data-milestone={reached ? "reached" : "ahead"}>
                  {reached ? <Check size={12} style={{ color: "var(--text-muted)" }} aria-hidden /> : <span className="size-1.5 rounded-full bg-surface-3" aria-hidden />}
                  <span className="tabular-nums">{r.at}</span> {t(r.name)}
                  <span className="sr-only">{reached ? t(" (reached)") : t(" (ahead)")}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-sm text-ink-muted" data-pillar-next>
            {rank.next
              ? t.rich(
                  rank.next.at - score === 1 ? "<b>{n}</b> more point to {rank}." : "<b>{n}</b> more points to {rank}.",
                  {
                    b: (c) => (
                      <span key="points" className="font-medium text-ink">
                        {c}
                      </span>
                    ),
                  },
                  { n: rank.next.at - score, rank: t(rank.next.name) },
                )
              : t("You have reached the top of this pillar.")}{" "}
            {holding
              ? isNext
                ? t("{level} (level {n}) needs {score} here, so this pillar is what your next level is waiting on.", { level: t(holding.title), n: holding.level, score: holding.min_pillar_score })
                : t("{level} (level {n}) needs {score} here.", { level: t(holding.title), n: holding.level, score: holding.min_pillar_score })
              : null}
          </p>
        </div>
      </header>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card data-pillar-raise>
            <CardHeader title={t("What raises it")} />
            {closest ? (
              <div>
                <p className="-mt-1 mb-3 text-sm text-ink-muted">
                  {t("Points are added only when a challenge is verified. This one is the closest to done.")}
                </p>
                <ChallengeItem row={closest} detailed />
              </div>
            ) : (
              <EmptyState
                title={t("Nothing active builds {pillar} yet", { pillar: label })}
                body={
                  drafts.length
                    ? t.n(drafts.length, "You have {n} draft in this pillar waiting to be started.", "You have {n} drafts in this pillar waiting to be started.", { n: drafts.length })
                    : t("Start one challenge here. ASCEND AI can propose a few; nothing begins until you approve it.")
                }
                action={
                  <span className="inline-flex flex-wrap justify-center gap-2">
                    <Link href={drafts.length ? "/challenges?tab=drafts" : "/challenges/new"} className={buttonClass("primary", "sm")}>
                      {drafts.length ? t("See your drafts") : t("Create a challenge")}
                    </Link>
                    <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
                      {t("AI suggestions")}
                    </Link>
                  </span>
                }
              />
            )}
          </Card>

          {data ? (
            <Card data-pillar-skills>
              <CardHeader title={t("{pillar} skill tree", { pillar: label })} />
              <p className="-mt-1 mb-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
                {t("Three paths, three steps each. You choose what to unlock, in the order that fits your life. Skills are recognition of verified work; they do not change XP or levels.")}
              </p>
              <SkillTree tree={data.tree} color="var(--primary)" />
            </Card>
          ) : null}

          <Card data-pillar-missions>
            <CardHeader
              title={t("Running in this pillar")}
              action={
                <Link href="/challenges" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
                  {t("All challenges")} <ArrowRight size={14} aria-hidden />
                </Link>
              }
            />
            {active.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {active.map((row) => (
                  <ChallengeItem key={row.id} row={row} paused={Boolean(rhythm.paused[row.id])} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">{t("No running challenges here.")}</p>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {glance ? (
            <Card data-pillar-money>
              <CardHeader
                title={t("Money")}
                action={
                  <Link href="/money" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
                    {t("Open")} <ArrowRight size={14} aria-hidden />
                  </Link>
                }
              />
              <p className="text-sm leading-relaxed text-ink-muted">
                {glance.daysTracked > 0
                  ? t("{month}: {amount} spent, {n} days recorded. Only you can see this.", { month: monthLabel(glance.month, t.intl), amount: formatMoney(glance.spent, glance.currency, t.intl), n: glance.daysTracked })
                  : t("Write down what you spend and see where it went at the end of the month. Only you can see it.")}
              </p>
            </Card>
          ) : null}
          {journey ? (
            <Card data-pillar-analytics>
              <CardHeader title={t("Verified work")} />
              <dl className="grid grid-cols-2 gap-2">
                {[
                  ["verified", journey.verified, t("Challenges verified")],
                  ["proof", journey.with_proof, t("With proof or peers")],
                  ["points", journey.points, t("Points earned")],
                  ["sessions", journey.sessions, t("Sessions logged")],
                ].map(([key, value, label]) => (
                  <div key={key} className="rounded-[10px] bg-surface-2/60 px-3 py-2.5">
                    <dd className="text-lg font-semibold tabular-nums text-ink" data-stat={key}>
                      {t.num(Number(value))}
                    </dd>
                    <dt className="text-xs text-ink-muted">{label}</dt>
                  </div>
                ))}
              </dl>
              <h3 className="mt-5 text-sm font-medium text-ink-muted">{t("Points per week, last 12 weeks")}</h3>
              <div className="mt-3 flex h-20 items-end gap-1" role="img" aria-label={t("Points earned per week over the last twelve weeks: {points}", { points: journey.weeks.map((w) => w.points).join(", ") })} data-pillar-weeks>
                {journey.weeks.map((w) => (
                  <span key={w.week} className="flex h-full flex-1 items-end rounded-[4px] bg-surface-2/70" title={t("Week of {date}: {n} points", { date: t.date(w.week), n: w.points })}>
                    <span className="bar-rise w-full rounded-[4px]" data-pillar-fill={pillar} style={{ height: `${w.points ? Math.max(8, (w.points / maxWeek) * 100) : 0}%`, background: PILLAR_META[pillar].fill }} />
                  </span>
                ))}
              </div>
              {journey.history.length ? (
                <ul className="mt-5 space-y-3" data-pillar-history>
                  {journey.history.map((h) => (
                    <li key={h.id} className="text-sm">
                      <Link href={`/challenges/${h.id}`} className="font-medium text-ink hover:underline">
                        {libraryTitle(h.title, t)}
                      </Link>
                      <p className="text-xs text-ink-faint">
                        {t.date(h.at.slice(0, 10))} · {t.n(h.points, "+{n} point", "+{n} points", { n: h.points })} · {h.xp} {t("XP")} · {t(VERIFIED_BY[h.level])}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-ink-muted">{t("Nothing verified here yet. The first one starts the chart.")}</p>
              )}
            </Card>
          ) : null}

          <Card data-pillar-badges>
            <CardHeader title={t("{pillar} badges", { pillar: t(meta.short) })} />
            {pillarBadges.length ? (
              <ul className="space-y-3">
                {pillarBadges.map((b) => (
                  <li key={b.id} className="flex items-start gap-3" data-badge={b.earned_at ? "earned" : "locked"}>
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-surface-2 text-ink-muted"
                    >
                      {b.earned_at ? <BadgeIcon icon={b.icon} size={17} /> : <Lock size={14} className="text-ink-faint" aria-hidden />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{t(b.name)}</p>
                      <p className="text-sm text-ink-muted">{badgeDescription(b.description, t)}</p>
                      <p className="mt-0.5 text-xs text-ink-faint">{b.earned_at ? t("Earned {date}", { date: t.date(b.earned_at.slice(0, 10)) }) : t("Not earned yet")}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t("No badges are tied to this pillar.")}</p>
            )}
          </Card>
        </div>
      </div>

      <nav className="mt-6 flex items-center justify-between gap-3 text-sm" aria-label={t("Other pillars")}>
        <Link href={`/journey/${previous}`} className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink">
          <ArrowLeft size={14} aria-hidden /> {t(PILLAR_META[previous].label)}
        </Link>
        <Link href={`/journey/${following}`} className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink">
          {t(PILLAR_META[following].label)} <ArrowRight size={14} aria-hidden />
        </Link>
      </nav>
    </div>
  );
}
