import { OfflineSnapshot } from "@/components/offline/offline-sync";
import { ArrowRight, ChevronDown } from "lucide-react";
import { KeepOpen } from "@/components/keep-open";
import type { Metadata } from "next";
import Link from "next/link";
import { ChallengeItem } from "@/components/challenge-item";
import { DreamProgress } from "@/components/dream-card";
import { FirstSteps } from "@/components/first-steps";
import { LifeRadar } from "@/components/life-radar";
import { MissionHero } from "@/components/mission-hero";
import { ProgrammeCard } from "@/components/programme-card";
import { PushPrompt } from "@/components/push-prompt";
import { ReviewsWaiting } from "@/components/reviews-waiting";
import { TodayPanel } from "@/components/today-panel";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { challengeText } from "@/lib/challenge-text";
import { getJourneyAnalytics } from "@/lib/coach-data";
import { pushConfigured } from "@/lib/push";
import { getLevels, getPillarScores, getSession, getUserChallenges } from "@/lib/data";
import { getDreams } from "@/lib/dream-data";
import { getFirstSteps } from "@/lib/first-steps";
import { getT } from "@/lib/i18n/server";
import { levelState, weakestPillar } from "@/lib/levels";
import { getFeed, getSquad, memberName } from "@/lib/squad-data";
import { getRhythm } from "@/lib/rhythm";
import { getToday } from "@/lib/today";
import { streakBonusPct, weeklyStreak } from "@/lib/streak";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Mission Control") };
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const [{ profile }, scores, levels, challenges, allDreams, { welcome }, t, rhythm, firstSteps, analytics] = await Promise.all([
    getSession(),
    getPillarScores(),
    getLevels(),
    getUserChallenges(),
    getDreams(),
    searchParams,
    getT(),
    getRhythm(),
    getFirstSteps(),
    getJourneyAnalytics(),
  ]);

  const today = await getToday(challenges, rhythm);
  const dreams = allDreams.filter((d) => d.status === "active");
  const state = levelState(levels, profile.level, profile.xp, scores);
  const active = challenges.filter((c) => c.status === "active");
  const completed = challenges.filter((c) => c.status === "completed" && c.completed_at);
  const streak = weeklyStreak(completed.map((c) => c.completed_at as string), new Date(), rhythm.held);
  const streakBonus = streakBonusPct(completed.map((c) => c.completed_at as string), new Date(), rhythm.held);
  const deadlines = rhythm.onBreak ? [] : active.filter((c) => c.deadline && !rhythm.paused[c.id]).slice(0, 4);
  const drafts = challenges.filter((c) => c.status === "draft").length;

  const focus = state.blockingPillars.length
    ? state.blockingPillars.reduce((low, p) => (scores[p] < scores[low] ? p : low), state.blockingPillars[0])
    : weakestPillar(scores);
  const focusCovered = active.some((c) => c.challenge.pillars.includes(focus));
  const name = profile.display_name || profile.username;
  // A challenge started from the library carries the library's English title.
  const titleOf = (row: (typeof challenges)[number]) => challengeText(row.challenge, row.challenge.title, t);

  const timeline = [
    ...completed.map((c) => ({ date: c.completed_at as string, label: t("Completed “{title}”", { title: titleOf(c) }) })),
    ...(profile.onboarding_completed_at
      ? [{ date: profile.onboarding_completed_at, label: t("Wrote your mission and started your first challenges") }]
      : []),
    { date: profile.created_at, label: t("Joined ASCEND") },
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div data-glass>
      <OfflineSnapshot
        userId={profile.id}
        name={name}
        challenges={active
          .filter((c) => !rhythm.paused[c.id])
          .map((c) => ({ id: c.id, title: c.challenge.source === "template" ? t(c.challenge.title) : c.challenge.title, unit: c.challenge.source === "template" ? t(c.challenge.unit) : c.challenge.unit, progress: Number(c.progress), target: Number(c.challenge.target_value), deadline: c.deadline }))}
      />
      {pushConfigured() ? <PushPrompt vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} /> : null}

      {/* Someone who came in through an invite skipped the questions. They are offered once here, never required. */}
      {!profile.mission_statement ? (
        <Link href="/onboarding" className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[10px] bg-surface-2/60 px-4 py-3 text-sm" data-plan-offer>
          <span className="text-ink-muted">{t("Want a plan of your own? Answer a few questions and ASCEND drafts your first challenges.")}</span>
          <span className="font-medium text-primary">{t("Make my plan")}</span>
        </Link>
      ) : null}

      <div className="mb-4">
        <MissionHero
          greeting={welcome ? t("Welcome to ASCEND, {name}.", { name }) : t("Welcome back, {name}.", { name })}
          mission={profile.mission_statement}
          state={state}
          xp={profile.xp}
          scores={scores}
          weeks={analytics.weeks.map((w) => w.xp)}
          verified={completed.length}
          streak={streak}
          streakBonus={streakBonus}
          streakNote={
            rhythm.onBreak && streak > 0
              ? t("Held while you are on a break.")
              : streakBonus > 0 && streak > 0
                ? t("+{n}% XP on your next verified challenge.", { n: streakBonus })
                : streakBonus > 0
                  ? t("Your bonus is still +{n}% XP on your next verified challenge.", { n: streakBonus })
                  : null
          }
        />
      </div>

      <ReviewsWaiting />
      <TodayPanel today={today} scores={scores} state={state} focus={focus} focusCovered={focusCovered} hasActive={active.length > 0} />

      {firstSteps ? <FirstSteps steps={firstSteps} /> : null}

      <div className="mt-4">
        <ProgrammeCard />
      </div>

      {/* Mission Control opens on the one thing to do. The rest is one tap away, and stays open once opened. */}
      <details className="group mt-4" data-more-progress>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[14px] border border-line bg-surface px-5 py-4 text-sm font-medium text-ink hover:bg-surface-2/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
          <span>
            {t("Everything else")}
            <span className="ml-2 font-normal text-ink-muted">{t("Challenges, Life Radar, dreams, squad")}</span>
          </span>
          <ChevronDown size={16} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
        </summary>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card>
            <CardHeader
              title={t("Active challenges")}
              action={
                <Link href="/challenges" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
                  {t("All challenges")} <ArrowRight size={14} aria-hidden />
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
                title={t("No active challenges")}
                body={drafts ? t("You have drafts waiting to be started.") : t("Create one yourself or let ASCEND AI suggest your next step.")}
                action={
                  <span className="inline-flex flex-wrap justify-center gap-2">
                    <Link href={drafts ? "/challenges?tab=drafts" : "/challenges/new"} className={buttonClass("primary", "sm")}>
                      {drafts ? t("See your drafts") : t("Create a challenge")}
                    </Link>
                    <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
                      {t("AI suggestions")}
                    </Link>
                  </span>
                }
              />
            )}
          </Card>

          <Card>
            <CardHeader title={t("Journey timeline")} />
            <ol className="relative space-y-4 border-l border-line pl-5">
              {timeline.slice(0, 6).map((event) => (
                <li key={`${event.date}-${event.label}`} className="relative">
                  <span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-primary ring-4 ring-surface" aria-hidden />
                  <p className="text-sm text-ink">{event.label}</p>
                  <p className="mt-0.5 tabular-nums text-xs text-ink-faint">{t.date(event.date)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={t("Life Radar")} />
            <LifeRadar muted scores={scores} gate={state.next && state.next.min_pillar_score > 0 ? state.next.min_pillar_score : nextGate(levels, profile.level)} />
          </Card>

          <Card>
            <CardHeader title={t("Upcoming deadlines")} />
            {deadlines.length ? (
              <ul className="divide-y divide-line">
                {deadlines.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate text-sm text-ink">{titleOf(row)}</span>
                    <span className="shrink-0 text-xs tabular-nums text-ink-muted">{t.date(row.deadline as string)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t("Nothing due. Deadlines appear here when you have active challenges.")}</p>
            )}
          </Card>

          <Card>
            <CardHeader
              title={t("Dream progress")}
              action={
                <Link href="/dreams" className="text-sm text-ink-muted hover:text-ink">
                  {t("All dreams")}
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
                      <DreamProgress muted value={d.progress} label={t("Progress on {title}", { title: d.title })} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={t("No dream added yet")}
                body={t("Name one big thing you want and get a roadmap for it.")}
                action={
                  <Link href="/dreams/new" className={buttonClass("secondary", "sm")}>
                    {t("Add a dream")}
                  </Link>
                }
              />
            )}
          </Card>

          <Card>
            <CardHeader title={t("Squad activity")} />
            <SquadActivity />
          </Card>
        </div>
      </div>
      </details>
      <KeepOpen />
    </div>
  );
}

/** The first balance gate above the current level, so the radar always shows what's coming. */
function nextGate(levels: { level: number; min_pillar_score: number }[], current: number): number | null {
  return levels.find((l) => l.level > current && l.min_pillar_score > 0)?.min_pillar_score ?? null;
}

async function SquadActivity() {
  const ctx = await getSquad();
  const t = await getT();
  if (!ctx) {
    return (
      <p className="text-sm text-ink-muted">
        {t.rich("You’re not in a squad yet. <a>Start or join one</a>.", {
          a: (c) => (
            <Link key="squad" href="/squad" className="font-medium text-primary hover:text-primary-hover">
              {c}
            </Link>
          ),
        })}
      </p>
    );
  }
  const posts = (await getFeed(ctx, 4)).slice(0, 4);
  const line = (post: (typeof posts)[number]) => {
    switch (post.kind) {
      // A title that came from the ASCEND library is shown in the reader's language; any other stays as written.
      case "challenge_completed":
        return t("completed “{title}”", { title: t(String(post.meta.title)) });
      case "level_up":
        return t("reached Level {n}", { n: String(post.meta.level) });
      case "verification_request":
        return t("asked the squad to verify “{title}”", { title: t(String(post.meta.title)) });
      case "badge":
        return t("earned the badge “{name}”", { name: t(String(post.meta.name)) });
      case "duel":
        return post.meta.outcome === "draw" ? t("drew the duel “{title}”", { title: String(post.meta.title) }) : t("won the duel “{title}”", { title: String(post.meta.title) });
      case "mission_completed":
        return t("The squad completed “{title}”", { title: String(post.meta.title) });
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
              {post.kind === "mission_completed" ? null : <span className="font-medium text-ink">{memberName(post.author_id ? ctx.profiles[post.author_id] : null, t)} </span>}
              {line(post)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">{t("Quiet so far in {squad}.", { squad: ctx.squad.name })}</p>
      )}
      <Link href="/squad" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:text-primary-hover">
        {t("Open {squad}", { squad: ctx.squad.name })} <ArrowRight size={14} aria-hidden />
      </Link>
    </>
  );
}
