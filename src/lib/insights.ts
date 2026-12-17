import "server-only";

import { challengeText } from "@/lib/challenge-text";
import { getSession, getUserChallenges } from "@/lib/data";
import { addDays, todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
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

// Whole sentences per weekday, so each can be translated naturally. Sunday first, as getUTCDay() counts.
const STRONGEST_DAY = [
  "Sundays are your strongest day",
  "Mondays are your strongest day",
  "Tuesdays are your strongest day",
  "Wednesdays are your strongest day",
  "Thursdays are your strongest day",
  "Fridays are your strongest day",
  "Saturdays are your strongest day",
];
const ON_WEEKDAY = ["on Sundays", "on Mondays", "on Tuesdays", "on Wednesdays", "on Thursdays", "on Fridays", "on Saturdays"];
const WINDOW_DAYS = 56;

type Log = { user_challenge_id: string; logged_on: string };

/**
 * Patterns in the person's own activity. Every one is a count over their own rows from
 * the last eight weeks (or their whole history for finish rates), with the numbers shown.
 * Nothing is inferred by AI, and a pattern is only stated when there is enough to go on.
 */
export async function getInsights(): Promise<{ insights: Insight[]; sessions: number }> {
  const { supabase, user } = await getSession();
  const t = await getT();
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
        title: t(STRONGEST_DAY[top]),
        detail: t("{count} of your {total} logged sessions landed {weekday}. If something keeps slipping, that is a good day to give it a slot.", {
          count: perDay[top],
          total: logs.length,
          weekday: t(ON_WEEKDAY[top]),
        }),
        basis: t("Sessions you logged in the last {n} weeks, counted by weekday.", { n: WINDOW_DAYS / 7 }),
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
        title: t("{pillar} has gone quiet", { pillar: t(PILLAR_META[p].label) }),
        detail: t("Nothing has been logged on “{title}” for three weeks. If life is full right now, pausing it is a fair choice. If not, one small session restarts it.", {
          title: challengeText(running.challenge, running.challenge.title, t),
        }),
        basis: t("Your running {pillar} challenges and the dates of their logs.", { pillar: t(PILLAR_META[p].label) }),
        action: { label: t("Open the challenge"), href: `/challenges/${running.id}` },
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
      insights.push({
        key: "finish_length",
        title: shortRate > longRate ? t("You finish challenges of two weeks or less more often") : t("You finish challenges of more than two weeks more often"),
        detail: `${t("You completed {shortDone} of {shortAll} challenges of two weeks or less, and {longDone} of {longAll} longer ones.", {
          shortDone: done(short),
          shortAll: short.length,
          longDone: done(long),
          longAll: long.length,
        })} ${shortRate > longRate ? t("Breaking a long goal into two-week stages may suit you.") : t("Longer runs seem to give you room to settle in.")}`,
        basis: t("Every challenge you have completed or closed, grouped by its length."),
        action: { label: t("Create a challenge"), href: "/challenges/new" },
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
      title: recent > before ? t("You are doing more than a fortnight ago") : t("A lighter fortnight than the one before"),
      detail:
        recent > before
          ? t("{recent} sessions in the last two weeks, up from {before} in the two before.", { recent, before })
          : t("{recent} sessions in the last two weeks, after {before} in the two before. Rest is part of training; if it was not planned, one session is enough to pick the thread back up.", {
              recent,
              before,
            }),
      basis: t("Sessions you logged in the last four weeks."),
    });
  }

  // ── how the work is verified
  const levels = ((verified.data ?? []) as { level: string }[]).map((v) => v.level);
  if (levels.length >= 4) {
    const strong = levels.filter((l) => l !== "self").length;
    insights.push({
      key: "proof",
      title: strong * 2 >= levels.length ? t("Most of your wins carry proof") : t("Most of your wins are self-verified"),
      detail: `${t("{strong} of your {total} verified challenges had proof or peer review.", { strong, total: levels.length })} ${
        strong * 2 >= levels.length ? t("That is what earns full XP and two skill points each.") : t("Adding proof earns full XP and two skill points instead of one.")
      }`,
      basis: t("How each of your verified challenges was verified."),
    });
  }

  return { insights, sessions: logs.length };
}
