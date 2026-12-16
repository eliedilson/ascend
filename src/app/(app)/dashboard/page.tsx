import { ArrowRight, Flame } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChallengeItem } from "@/components/challenge-item";
import { DreamProgress } from "@/components/dream-card";
import { FirstSteps } from "@/components/first-steps";
import { LevelCard } from "@/components/level-card";
import { LifeRadar } from "@/components/life-radar";
import { TodayPanel } from "@/components/today-panel";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { getLevels, getPillarScores, getSession, getUserChallenges } from "@/lib/data";
import { getDreams } from "@/lib/dream-data";
import { getFirstSteps } from "@/lib/first-steps";
import { formatDate } from "@/lib/dates";
import { levelState, weakestPillar } from "@/lib/levels";
import { PILLAR_META } from "@/lib/pillars";
import { getFeed, getSquad, memberName } from "@/lib/squad-data";
import { getRhythm } from "@/lib/rhythm";
import { getToday } from "@/lib/today";
import { weeklyStreak } from "@/lib/streak";

export const metadata: Metadata = { title: "Mission Control" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const [{ profile }, scores, levels, challenges, allDreams, { welcome }] = await Promise.all([
    getSession(),
    getPillarScores(),
    getLevels(),
    getUserChallenges(),
    getDreams(),
    searchParams,
  ]);

  const rhythm = await getRhythm();
  const today = await getToday(challenges, rhythm);
  const firstSteps = await getFirstSteps();
  const dreams = allDreams.filter((d) => d.status === "active");
  const state = levelState(levels, profile.level, profile.xp, scores);
  const active = challenges.filter((c) => c.status === "active");
  const completed = challenges.filter((c) => c.status === "completed" && c.completed_at);
  const streak = weeklyStreak(completed.map((c) => c.completed_at as string), new Date(), rhythm.held);
  const deadlines = rhythm.onBreak ? [] : active.filter((c) => c.deadline && !rhythm.paused[c.id]).slice(0, 4);
  const drafts = challenges.filter((c) => c.status === "draft").length;

  const focus = state.blockingPillars.length
    ? state.blockingPillars.reduce((low, p) => (scores[p] < scores[low] ? p : low), state.blockingPillars[0])
    : weakestPillar(scores);
  const focusCovered = active.some((c) => c.challenge.pillars.includes(focus));
  const name = profile.display_name || profile.username;

  const timeline = [
    ...completed.map((c) => ({ date: c.completed_at as string, label: `Completed “${c.challenge.title}”` })),
    ...(profile.onboarding_completed_at
      ? [{ date: profile.onboarding_completed_at, label: "Wrote your mission and started your first challenges" }]
      : []),
    { date: profile.created_at, label: "Joined ASCEND" },
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="rise-in">
      <div className="mb-7">
        <p className="eyebrow">Mission Control</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {welcome ? `Welcome to ASCEND, ${name}.` : `Welcome back, ${name}.`}
        </h1>
        {profile.mission_statement ? (
          <p className="mt-3 max-w-2xl border-l-2 border-primary/60 pl-4 leading-relaxed text-ink-muted">{profile.mission_statement}</p>
        ) : null}
      </div>

      <TodayPanel today={today} scores={scores} state={state} focus={focus} focusCovered={focusCovered} hasActive={active.length > 0} />

      {firstSteps ? <FirstSteps steps={firstSteps} /> : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <LevelCard state={state} xp={profile.xp} scores={scores} muted />

          <Card>
            <CardHeader
              eyebrow="In progress"
              title="Active challenges"
              action={
                <Link href="/challenges" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
                  All challenges <ArrowRight size={14} aria-hidden />
                </Link>
              }
            />
            {active.length ? (
              <div className="space-y-3">
                {active.slice(0, 4).map((row) => (
                  <ChallengeItem key={row.id} row={row} muted paused={Boolean(rhythm.paused[row.id])} />
                ))}
              </div>
            ) : (
              <EmptyState
                title="No active challenges"
                body={drafts ? "You have drafts waiting to be started." : "Create one yourself or let ASCEND AI suggest your next step."}
                action={
                  <span className="inline-flex flex-wrap justify-center gap-2">
                    <Link href={drafts ? "/challenges?tab=drafts" : "/challenges/new"} className={buttonClass("primary", "sm")}>
                      {drafts ? "See your drafts" : "Create a challenge"}
                    </Link>
                    <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
                      AI suggestions
                    </Link>
                  </span>
                }
              />
            )}
          </Card>

          <Card>
            <CardHeader eyebrow="History" title="Journey timeline" />
            <ol className="relative space-y-4 border-l border-line pl-5">
              {timeline.slice(0, 6).map((event) => (
                <li key={`${event.date}-${event.label}`} className="relative">
                  <span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-primary ring-4 ring-surface" aria-hidden />
                  <p className="text-sm text-ink">{event.label}</p>
                  <p className="mt-0.5 font-mono text-xs text-ink-faint">{formatDate(event.date)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader eyebrow="Balance" title="Life Radar" />
            <LifeRadar muted scores={scores} gate={state.next && state.next.min_pillar_score > 0 ? state.next.min_pillar_score : nextGate(levels, profile.level)} />
          </Card>

          <Card>
            <CardHeader eyebrow="Consistency" title="Streak" />
            <div className="flex items-center gap-3">
              <Flame size={22} className={streak > 0 ? "text-ink-muted" : "text-ink-faint"} aria-hidden />
              <p className="text-3xl font-semibold tabular-nums tracking-tight text-ink" data-streak>
                {streak}
                <span className="ml-2 text-sm font-normal text-ink-muted">week{streak === 1 ? "" : "s"}</span>
              </p>
            </div>
            <p className="mt-2 text-sm text-ink-muted">
              {rhythm.onBreak && streak > 0
                ? "Held while you are on a break."
                : streak > 0
                ? `+${Math.min(50, streak * 10)}% XP bonus on your next verified challenge.`
                : "Verify one challenge in a week to start a streak. Each week adds +10% XP, up to +50%."}
            </p>
          </Card>

          <Card>
            <CardHeader eyebrow="Calendar" title="Upcoming deadlines" />
            {deadlines.length ? (
              <ul className="divide-y divide-line">
                {deadlines.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate text-sm text-ink">{row.challenge.title}</span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">{formatDate(row.deadline as string)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">Nothing due. Deadlines appear here when you have active challenges.</p>
            )}
          </Card>

          <Card>
            <CardHeader
              eyebrow={PILLAR_META.freedom.label}
              title="Dream progress"
              action={
                <Link href="/dreams" className="text-sm text-ink-muted hover:text-ink">
                  All dreams
                </Link>
              }
            />
            {dreams.length ? (
              <ul className="space-y-4">
                {dreams.slice(0, 3).map((d) => (
                  <li key={d.id}>
                    <Link href={`/dreams/${d.id}`} className="group block">
                      <div className="mb-1.5 flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm font-medium text-ink group-hover:underline">{d.title}</span>
                        <span className="shrink-0 text-sm tabular-nums text-ink-muted">{d.progress}%</span>
                      </div>
                      <DreamProgress muted value={d.progress} label={`Progress on ${d.title}`} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="No dream added yet"
                body="Name one big thing you want and get a roadmap for it."
                action={
                  <Link href="/dreams/new" className={buttonClass("secondary", "sm")}>
                    Add a dream
                  </Link>
                }
              />
            )}
          </Card>

          <Card>
            <CardHeader eyebrow="Community" title="Squad activity" />
            <SquadActivity />
          </Card>
        </div>
      </div>
    </div>
  );
}

/** The first balance gate above the current level, so the radar always shows what's coming. */
function nextGate(levels: { level: number; min_pillar_score: number }[], current: number): number | null {
  return levels.find((l) => l.level > current && l.min_pillar_score > 0)?.min_pillar_score ?? null;
}

async function SquadActivity() {
  const ctx = await getSquad();
  if (!ctx) {
    return (
      <p className="text-sm text-ink-muted">
        You’re not in a squad yet.{" "}
        <Link href="/squad" className="font-medium text-primary hover:text-primary-hover">
          Start or join one
        </Link>
        .
      </p>
    );
  }
  const posts = (await getFeed(ctx, 4)).slice(0, 4);
  const line = (post: (typeof posts)[number]) => {
    switch (post.kind) {
      case "challenge_completed":
        return `completed “${post.meta.title}”`;
      case "level_up":
        return `reached Level ${post.meta.level}`;
      case "verification_request":
        return `asked the squad to verify “${post.meta.title}”`;
      case "mission_completed":
        return `The squad completed “${post.meta.title}”`;
      default:
        return post.body;
    }
  };
  return (
    <>
      {posts.length ? (
        <ul className="space-y-2.5">
          {posts.map((post) => (
            <li key={post.id} className="line-clamp-2 text-sm text-ink-muted">
              {post.kind === "mission_completed" ? null : <span className="font-medium text-ink">{memberName(post.author_id ? ctx.profiles[post.author_id] : null)} </span>}
              {line(post)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">Quiet so far in {ctx.squad.name}.</p>
      )}
      <Link href="/squad" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
        Open {ctx.squad.name} <ArrowRight size={14} aria-hidden />
      </Link>
    </>
  );
}
