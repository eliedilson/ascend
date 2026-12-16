import "server-only";

import { getSession, getUserChallenges } from "@/lib/data";
import { addDays, todayIso } from "@/lib/dates";
import { PILLAR_META, PILLARS, type Pillar } from "@/lib/pillars";
import { getRhythm } from "@/lib/rhythm";

export type Insight = {
  key: "best_day" | "quiet_pillar" | "finish_length" | "momentum" | "proof";
  title: string;
  detail: string;
  /** The rows this was worked out from, said plainly, so the person can judge it. */
  basis: string;
  action?: { label: string; href: string };
};

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const WINDOW_DAYS = 56;

type Log = { user_challenge_id: string; logged_on: string };

/**
 * Patterns in the person's own activity. Every one is a count over their own rows from
 * the last eight weeks (or their whole history for finish rates), with the numbers shown.
 * Nothing is inferred by AI, and a pattern is only stated when there is enough to go on.
 */
export async function getInsights(): Promise<{ insights: Insight[]; sessions: number }> {
  const { supabase, user } = await getSession();
  const today = todayIso();
  const since = addDays(today, -(WINDOW_DAYS - 1));
  const [challenges, logsResult, verified, rhythm] = await Promise.all([
    getUserChallenges(),
    supabase.from("progress_logs").select("user_challenge_id, logged_on").eq("user_id", user.id).gte("logged_on", since).lte("logged_on", today).limit(2000),
    supabase.from("verifications").select("level").eq("user_id", user.id).limit(1000),
    getRhythm(),
  ]);
  const logs = (logsResult.data ?? []) as Log[];
  const insights: Insight[] = [];
  const byId = new Map(challenges.map((c) => [c.id, c]));

  // ── the day most work lands on
  if (logs.length >= 8) {
    const perDay = Array.from({ length: 7 }, () => 0);
    for (const l of logs) perDay[new Date(`${l.logged_on}T00:00:00Z`).getUTCDay()] += 1;
    const top = perDay.indexOf(Math.max(...perDay));
    if (perDay[top] / logs.length >= 0.3) {
      insights.push({
        key: "best_day",
        title: `${WEEKDAYS[top]} are your strongest day`,
        detail: `${perDay[top]} of your ${logs.length} logged sessions landed on ${WEEKDAYS[top]}. If something keeps slipping, that is a good day to give it a slot.`,
        basis: `Sessions you logged in the last ${WINDOW_DAYS / 7} weeks, counted by weekday.`,
      });
    }
  }

  // ── a pillar with something running and nothing logged for three weeks
  if (!rhythm.onBreak) {
    const cutoff = addDays(today, -21);
    const lastByPillar = new Map<Pillar, string>();
    for (const l of logs) {
      for (const p of byId.get(l.user_challenge_id)?.challenge.pillars ?? []) {
        if ((lastByPillar.get(p) ?? "") < l.logged_on) lastByPillar.set(p, l.logged_on);
      }
    }
    for (const p of PILLARS) {
      const running = challenges.find((c) => c.status === "active" && !rhythm.paused[c.id] && c.challenge.pillars.includes(p) && (c.start_date ?? today) <= cutoff);
      if (!running || (lastByPillar.get(p) ?? "") > cutoff) continue;
      insights.push({
        key: "quiet_pillar",
        title: `${PILLAR_META[p].label} has gone quiet`,
        detail: `Nothing has been logged on “${running.challenge.title}” for three weeks. If life is full right now, pausing it is a fair choice. If not, one small session restarts it.`,
        basis: `Your running ${PILLAR_META[p].label} challenges and the dates of their logs.`,
        action: { label: "Open the challenge", href: `/challenges/${running.id}` },
      });
      break;
    }
  }

  // ── what length of challenge gets finished
  const closed = challenges.filter((c) => ["completed", "failed", "abandoned"].includes(c.status));
  const short = closed.filter((c) => c.challenge.duration_days <= 14);
  const long = closed.filter((c) => c.challenge.duration_days > 14);
  const done = (rows: typeof closed) => rows.filter((c) => c.status === "completed").length;
  if (short.length >= 2 && long.length >= 2) {
    const shortRate = done(short) / short.length;
    const longRate = done(long) / long.length;
    if (Math.abs(shortRate - longRate) >= 0.25) {
      const better = shortRate > longRate ? "two weeks or less" : "more than two weeks";
      insights.push({
        key: "finish_length",
        title: `You finish challenges of ${better} more often`,
        detail: `You completed ${done(short)} of ${short.length} challenges of two weeks or less, and ${done(long)} of ${long.length} longer ones. ${
          shortRate > longRate ? "Breaking a long goal into two-week stages may suit you." : "Longer runs seem to give you room to settle in."
        }`,
        basis: "Every challenge you have completed or closed, grouped by its length.",
        action: { label: "Create a challenge", href: "/challenges/new" },
      });
    }
  }

  // ── the last two weeks against the two before
  const mid = addDays(today, -13);
  const start = addDays(today, -27);
  const recent = logs.filter((l) => l.logged_on >= mid).length;
  const before = logs.filter((l) => l.logged_on >= start && l.logged_on < mid).length;
  if (recent + before >= 6 && recent !== before) {
    insights.push({
      key: "momentum",
      title: recent > before ? "You are doing more than a fortnight ago" : "A lighter fortnight than the one before",
      detail:
        recent > before
          ? `${recent} sessions in the last two weeks, up from ${before} in the two before.`
          : `${recent} sessions in the last two weeks, after ${before} in the two before. Rest is part of training; if it was not planned, one session is enough to pick the thread back up.`,
      basis: "Sessions you logged in the last four weeks.",
    });
  }

  // ── how the work is verified
  const levels = ((verified.data ?? []) as { level: string }[]).map((v) => v.level);
  if (levels.length >= 4) {
    const strong = levels.filter((l) => l !== "self").length;
    insights.push({
      key: "proof",
      title: strong * 2 >= levels.length ? "Most of your wins carry proof" : "Most of your wins are self-verified",
      detail: `${strong} of your ${levels.length} verified challenges had proof or peer review. ${
        strong * 2 >= levels.length ? "That is what earns full XP and two skill points each." : "Adding proof earns full XP and two skill points instead of one."
      }`,
      basis: "How each of your verified challenges was verified.",
    });
  }

  return { insights, sessions: logs.length };
}
