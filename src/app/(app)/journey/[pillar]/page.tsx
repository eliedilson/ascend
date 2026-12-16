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
import { formatDate } from "@/lib/dates";
import { levelState } from "@/lib/levels";
import { getPillarJourney } from "@/lib/pillar-journey";
import { PILLAR_RANKS, pillarRank } from "@/lib/pillar-rank";
import { PILLARS, PILLAR_META, isPillar } from "@/lib/pillars";
import { getRhythm } from "@/lib/rhythm";

export async function generateMetadata({ params }: { params: Promise<{ pillar: string }> }): Promise<Metadata> {
  const { pillar } = await params;
  return { title: isPillar(pillar) ? PILLAR_META[pillar].label : "Pillar" };
}

const VERIFIED_BY = { self: "Self-verified", proof: "Verified with proof", peer: "Verified by peers" } as const;

export default async function PillarPage({ params }: { params: Promise<{ pillar: string }> }) {
  const { pillar } = await params;
  if (!isPillar(pillar)) notFound();
  const meta = PILLAR_META[pillar];

  const [{ profile }, scores, levels, challenges, badges, data, rhythm] = await Promise.all([
    getSession(),
    getPillarScores(),
    getLevels(),
    getUserChallenges(),
    getBadges(),
    getPillarJourney(pillar),
    getRhythm(),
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
    <div className="rise-in pillar-colour" data-pillar-page={pillar}>
      <Link href="/journey" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> My Journey
      </Link>

      <header className="mt-4 rounded-[16px] border border-line bg-surface p-5 sm:p-6" style={{ borderColor: `color-mix(in srgb, ${meta.color} 30%, var(--border))` }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <PillarIcon pillar={pillar} size={14} /> Pillar
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{meta.label}</h1>
            <p className="mt-2 max-w-xl text-ink-muted">{meta.tagline}</p>
          </div>
          <div className="text-right">
            <p className="font-mono text-4xl font-semibold tabular-nums tracking-tight text-ink" data-pillar-score>
              {score}
              <span className="text-base font-normal text-ink-faint"> / 100</span>
            </p>
            <p className="mt-1 text-sm font-medium" style={{ color: meta.color }} data-pillar-rank>
              {rank.name}
            </p>
          </div>
        </div>

        <div className="mt-6" data-pillar-milestones>
          <div className="relative h-2 rounded-full bg-surface-3">
            <div className="bar-fill h-full rounded-full" style={{ width: `${score}%`, background: meta.color }} />
            {PILLAR_RANKS.slice(1, -1).map((r) => (
              <span key={r.at} aria-hidden className="absolute top-1/2 h-3.5 w-px -translate-y-1/2 bg-bg/80" style={{ left: `${r.at}%` }} />
            ))}
          </div>
          <ol className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2 text-xs sm:grid-cols-6">
            {PILLAR_RANKS.map((r) => {
              const reached = score >= r.at;
              return (
                <li key={r.at} className={cn("flex items-center gap-1.5", reached ? "text-ink" : "text-ink-faint")} data-milestone={reached ? "reached" : "ahead"}>
                  {reached ? <Check size={12} style={{ color: meta.color }} aria-hidden /> : <span className="size-1.5 rounded-full bg-surface-3" aria-hidden />}
                  <span className="font-mono tabular-nums">{r.at}</span> {r.name}
                  <span className="sr-only">{reached ? " (reached)" : " (ahead)"}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-sm text-ink-muted" data-pillar-next>
            {rank.next ? (
              <>
                <span className="font-medium text-ink">{rank.next.at - score}</span> more point{rank.next.at - score === 1 ? "" : "s"} to {rank.next.name}.
              </>
            ) : (
              "You have reached the top of this pillar."
            )}{" "}
            {holding ? `${holding.title} (level ${holding.level}) needs ${holding.min_pillar_score} here${isNext ? ", so this pillar is what your next level is waiting on" : ""}.` : null}
          </p>
        </div>
      </header>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card data-pillar-raise>
            <CardHeader eyebrow="Next" title="What raises it" />
            {closest ? (
              <div>
                <p className="-mt-1 mb-3 text-sm text-ink-muted">
                  Points are added only when a challenge is verified. This one is the closest to done.
                </p>
                <ChallengeItem row={closest} detailed />
              </div>
            ) : (
              <EmptyState
                title={`Nothing active builds ${meta.label} yet`}
                body={drafts.length ? `You have ${drafts.length} draft${drafts.length === 1 ? "" : "s"} in this pillar waiting to be started.` : "Start one challenge here. ASCEND AI can propose a few; nothing begins until you approve it."}
                action={
                  <span className="inline-flex flex-wrap justify-center gap-2">
                    <Link href={drafts.length ? "/challenges?tab=drafts" : "/challenges/new"} className={buttonClass("primary", "sm")}>
                      {drafts.length ? "See your drafts" : "Create a challenge"}
                    </Link>
                    <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
                      AI suggestions
                    </Link>
                  </span>
                }
              />
            )}
          </Card>

          {data ? (
            <Card data-pillar-skills>
              <CardHeader eyebrow="Skills" title={`${meta.label} skill tree`} />
              <p className="-mt-1 mb-4 max-w-2xl text-sm leading-relaxed text-ink-muted">
                Three paths, three steps each. You choose what to unlock, in the order that fits your life. Skills are recognition of verified work; they do not change XP
                or levels.
              </p>
              <SkillTree tree={data.tree} color={meta.color} />
            </Card>
          ) : null}

          <Card data-pillar-missions>
            <CardHeader
              eyebrow="Missions"
              title="Running in this pillar"
              action={
                <Link href="/challenges" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
                  All challenges <ArrowRight size={14} aria-hidden />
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
              <p className="text-sm text-ink-muted">No running challenges here.</p>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {journey ? (
            <Card data-pillar-analytics>
              <CardHeader eyebrow="Analytics" title="Verified work" />
              <dl className="grid grid-cols-2 gap-2">
                {[
                  ["verified", journey.verified, "Challenges verified"],
                  ["proof", journey.with_proof, "With proof or peers"],
                  ["points", journey.points, "Points earned"],
                  ["sessions", journey.sessions, "Sessions logged"],
                ].map(([key, value, label]) => (
                  <div key={key} className="rounded-[10px] border border-line bg-surface-2/60 px-3 py-2.5">
                    <dd className="font-mono text-lg font-semibold tabular-nums text-ink" data-stat={key}>
                      {Number(value).toLocaleString("en-US")}
                    </dd>
                    <dt className="text-xs text-ink-muted">{label}</dt>
                  </div>
                ))}
              </dl>
              <h3 className="mt-5 text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">Points per week, last 12 weeks</h3>
              <div className="mt-3 flex h-20 items-end gap-1" role="img" aria-label={`Points earned per week over the last twelve weeks: ${journey.weeks.map((w) => w.points).join(", ")}`} data-pillar-weeks>
                {journey.weeks.map((w) => (
                  <span key={w.week} className="flex h-full flex-1 items-end rounded-[4px] bg-surface-2/70" title={`Week of ${formatDate(w.week)}: ${w.points} points`}>
                    <span className="bar-rise w-full rounded-[4px]" style={{ height: `${w.points ? Math.max(8, (w.points / maxWeek) * 100) : 0}%`, background: meta.color }} />
                  </span>
                ))}
              </div>
              {journey.history.length ? (
                <ul className="mt-5 space-y-3" data-pillar-history>
                  {journey.history.map((h) => (
                    <li key={h.id} className="text-sm">
                      <Link href={`/challenges/${h.id}`} className="font-medium text-ink hover:underline">
                        {h.title}
                      </Link>
                      <p className="text-xs text-ink-faint">
                        {formatDate(h.at.slice(0, 10))} · +{h.points} point{h.points === 1 ? "" : "s"} · {h.xp} XP · {VERIFIED_BY[h.level]}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-ink-muted">Nothing verified here yet. The first one starts the chart.</p>
              )}
            </Card>
          ) : null}

          <Card data-pillar-badges>
            <CardHeader eyebrow="Achievements" title={`${meta.short} badges`} />
            {pillarBadges.length ? (
              <ul className="space-y-3">
                {pillarBadges.map((b) => (
                  <li key={b.id} className="flex items-start gap-3" data-badge={b.earned_at ? "earned" : "locked"}>
                    <span
                      className={cn("flex size-9 shrink-0 items-center justify-center rounded-[10px] border", b.earned_at ? "" : "border-line bg-surface-2")}
                      style={b.earned_at ? { borderColor: `color-mix(in srgb, ${meta.color} 40%, transparent)`, background: `color-mix(in srgb, ${meta.color} 12%, transparent)`, color: meta.color } : undefined}
                    >
                      {b.earned_at ? <BadgeIcon icon={b.icon} size={17} /> : <Lock size={14} className="text-ink-faint" aria-hidden />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">{b.name}</p>
                      <p className="text-sm text-ink-muted">{b.description}</p>
                      <p className="mt-0.5 text-xs text-ink-faint">{b.earned_at ? `Earned ${formatDate(b.earned_at.slice(0, 10))}` : "Not earned yet"}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">No badges are tied to this pillar.</p>
            )}
          </Card>
        </div>
      </div>

      <nav className="mt-6 flex items-center justify-between gap-3 text-sm" aria-label="Other pillars">
        <Link href={`/journey/${previous}`} className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink">
          <ArrowLeft size={14} aria-hidden /> {PILLAR_META[previous].label}
        </Link>
        <Link href={`/journey/${following}`} className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink">
          {PILLAR_META[following].label} <ArrowRight size={14} aria-hidden />
        </Link>
      </nav>
    </div>
  );
}
