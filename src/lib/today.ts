import "server-only";

import { challengeText } from "@/lib/challenge-text";
import { lockedChallengeIds, getSession, type ChallengeRow } from "@/lib/data";
import { addDays, daysUntil, todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import { getMoments } from "@/lib/records";
import { isReturning, type Rhythm } from "@/lib/rhythm";
import { getFeed, getSquad } from "@/lib/squad-data";

/** What an active challenge asks of the person today. Ordered by how much it matters now. */
export type TodayKind = "complete" | "log_today" | "catch_up" | "on_pace" | "done_today" | "waiting";

export type TodayItem = {
  row: ChallengeRow;
  kind: TodayKind;
  /** Whether doing it is still open today (false once logged, or while others verify it). */
  open: boolean;
  remaining: number;
  /** A sensible amount to log today, from what is left and the days left. */
  suggested: number;
  loggedToday: number;
  /** The dream this challenge is linked to, if any. */
  dream: { id: string; title: string; percent: number; milestone: string } | null;
};

export type TodayAttention = { key: string; text: string; href: string; action: string };

export type TodayData = {
  date: string;
  items: TodayItem[];
  /** The one thing to do next, or null when everything open today is done. */
  next: TodayItem | null;
  openCount: number;
  doneCount: number;
  week: {
    start: string;
    /** Monday to Sunday: did anything real happen that day (a log or a verified challenge)? */
    days: { date: string; active: boolean; today: boolean; future: boolean }[];
    verified: number;
    xp: number;
    sessions: number;
    activeDays: number;
  };
  attention: TodayAttention[];
  drafts: number;
  /** 25/50/75% marks crossed today. */
  moments: { id: string; title: string; percent: 25 | 50 | 75 }[];
  /** Paused missions: out of today, out of reminders, their dates waiting. */
  paused: { row: ChallengeRow; since: string }[];
  /** A planned break: nothing is asked of the person until it ends. */
  onBreak: { startedOn: string; untilOn: string } | null;
  /** Back after a week or more away: how many days. 0 otherwise. */
  awayDays: number;
  /** Whether pause, break and welcome-back are available (the database has them). */
  rhythmReady: boolean;
};

const ORDER: Record<TodayKind, number> = { complete: 0, log_today: 1, catch_up: 2, on_pace: 3, done_today: 4, waiting: 5 };

/** Monday of the week that contains `iso` (dates are UTC calendar days throughout ASCEND). */
export function weekStart(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((day + 6) % 7));
}

/**
 * Decides what one active challenge asks for today. Pure, so the rules can be read and
 * tested in one place. Nothing here creates urgency: a challenge past its date is not a
 * "today" item at all, it is a decision listed under "needs a decision".
 */
export function classify(row: ChallengeRow, loggedToday: number, today: string): Pick<TodayItem, "kind" | "open" | "remaining" | "suggested"> | null {
  if (row.status !== "active") return null;
  const daysLeft = row.deadline ? daysUntil(row.deadline, new Date(`${today}T12:00:00Z`)) : null;
  if (daysLeft !== null && daysLeft < 0) return null;

  const target = Number(row.challenge.target_value);
  const progress = Number(row.progress);
  const remaining = Math.max(0, Math.round((target - progress) * 100) / 100);
  const perDay = daysLeft === null ? remaining : remaining / (daysLeft + 1);
  const suggested = remaining <= 0 ? 0 : Math.min(remaining, Math.max(1, Math.ceil(perDay)));

  if (row.verification_requested_at) return { kind: "waiting", open: false, remaining, suggested: 0 };
  if (remaining <= 0) return { kind: "complete", open: true, remaining, suggested: 0 };
  if (loggedToday > 0) return { kind: "done_today", open: false, remaining, suggested };
  if (row.challenge.cadence === "daily") return { kind: "log_today", open: true, remaining, suggested };

  // Behind the straight line from start to deadline by more than a tenth of the target.
  if (row.start_date && row.deadline) {
    const total = Math.max(1, daysUntil(row.deadline, new Date(`${row.start_date}T12:00:00Z`)));
    const elapsed = Math.min(total, Math.max(0, -daysUntil(row.start_date, new Date(`${today}T12:00:00Z`))));
    const expected = (target * elapsed) / total;
    if (progress + target * 0.1 < expected) return { kind: "catch_up", open: true, remaining, suggested };
  }
  return { kind: "on_pace", open: true, remaining, suggested };
}

type LinkRow = { user_challenge_id: string; milestone: { percent: number; title: string; dream: { id: string; title: string; status: string } | null } | null };

export async function getToday(all: ChallengeRow[], rhythm: Rhythm): Promise<TodayData> {
  // A paused mission asks for nothing: it is left out of today, the pace maths and the decisions.
  const challenges = all.filter((c) => !(c.status === "active" && rhythm.paused[c.id]));
  const paused = all.filter((c) => c.status === "active" && rhythm.paused[c.id]).map((row) => ({ row, since: rhythm.paused[row.id].slice(0, 10) }));
  const { supabase, user } = await getSession();
  const t = await getT();
  // A challenge started from the library carries the library's English title.
  const titleOf = (row: ChallengeRow) => challengeText(row.challenge, row.challenge.title, t);
  const today = todayIso();
  const start = weekStart(today);

  const [logs, xp, links, squad, marks] = await Promise.all([
    supabase.from("progress_logs").select("user_challenge_id, amount, logged_on").eq("user_id", user.id).gte("logged_on", start).lte("logged_on", addDays(today, 1)),
    supabase.from("xp_events").select("amount").eq("user_id", user.id).gte("created_at", `${start}T00:00:00Z`),
    supabase.from("dream_milestone_challenges").select("user_challenge_id, milestone:dream_milestones(percent, title, dream:dreams(id, title, status))").eq("user_id", user.id),
    getSquad(),
    getMoments({ since: today }),
  ]);

  const logRows = (logs.data ?? []) as { user_challenge_id: string; amount: number; logged_on: string }[];
  const loggedToday = new Map<string, number>();
  for (const l of logRows) if (l.logged_on === today) loggedToday.set(l.user_challenge_id, (loggedToday.get(l.user_challenge_id) ?? 0) + Number(l.amount));

  const dreamOf = new Map<string, TodayItem["dream"]>();
  for (const link of (links.data ?? []) as unknown as LinkRow[]) {
    const d = link.milestone?.dream;
    if (d && d.status === "active" && !dreamOf.has(link.user_challenge_id)) dreamOf.set(link.user_challenge_id, { id: d.id, title: d.title, percent: link.milestone!.percent, milestone: link.milestone!.title });
  }

  const items: TodayItem[] = [];
  for (const row of challenges) {
    const c = classify(row, loggedToday.get(row.id) ?? 0, today);
    if (c) items.push({ row, ...c, loggedToday: loggedToday.get(row.id) ?? 0, dream: dreamOf.get(row.id) ?? null });
  }
  items.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (a.row.deadline ?? "9999").localeCompare(b.row.deadline ?? "9999"));

  // ── this week
  const completedThisWeek = challenges.filter((c) => c.status === "completed" && c.completed_at && c.completed_at.slice(0, 10) >= start);
  const activeDates = new Set<string>([...logRows.map((l) => l.logged_on), ...completedThisWeek.map((c) => (c.completed_at as string).slice(0, 10))]);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return { date, active: activeDates.has(date), today: date === today, future: date > today };
  });

  // ── needs a decision (never more than a handful; each one is something only the person can settle)
  const attention: TodayAttention[] = [];
  for (const row of challenges) {
    if (rhythm.onBreak) break;
    if (row.status === "active" && row.deadline && daysUntil(row.deadline) < 0) {
      attention.push({ key: `late-${row.id}`, text: t("“{title}” is past the date you set. Nothing closes on its own.", { title: titleOf(row) }), href: `/challenges/${row.id}`, action: t("Decide") });
    } else if (row.status === "active" && row.verification_feedback && !row.verification_requested_at) {
      attention.push({ key: `back-${row.id}`, text: t("Your squad sent “{title}” back with a note.", { title: titleOf(row) }), href: `/challenges/${row.id}`, action: t("Read it") });
    }
  }
  if (squad) {
    const waiting = (await getFeed(squad, 20)).filter((p) => p.kind === "verification_request" && p.reviewable && p.author_id !== user.id && p.user_challenge_id);
    for (const p of waiting.slice(0, 2)) {
      const who = p.author_id ? (squad.profiles[p.author_id]?.display_name ?? squad.profiles[p.author_id]?.username ?? t("A squad mate")) : t("A squad mate");
      attention.push({ key: `review-${p.id}`, text: t("{who} is waiting for you to verify “{title}”.", { who, title: p.meta.title ? t(p.meta.title) : t("a challenge") }), href: `/squad/review/${p.user_challenge_id}`, action: t("Review") });
    }
  }

  const locked = lockedChallengeIds(challenges);
  const drafts = challenges.filter((c) => c.status === "draft" && !locked.has(c.challenge.id)).length;
  const open = rhythm.onBreak ? [] : items.filter((i) => i.open);

  return {
    date: today,
    items,
    next: open[0] ?? null,
    openCount: open.filter((i) => i.kind !== "on_pace").length,
    doneCount: items.filter((i) => i.kind === "done_today").length,
    week: {
      start,
      days,
      verified: completedThisWeek.length,
      xp: ((xp.data ?? []) as { amount: number }[]).reduce((n, e) => n + e.amount, 0),
      sessions: logRows.filter((l) => l.logged_on <= today).length,
      activeDays: days.filter((d) => d.active).length,
    },
    attention: attention.slice(0, 4),
    drafts,
    moments: marks
      .map((m) => {
        const row = all.find((c) => c.id === m.user_challenge_id);
        return { id: m.user_challenge_id, percent: m.percent, title: row ? titleOf(row) : "" };
      })
      .filter((m) => m.title)
      // one line per challenge: the furthest mark it reached today
      .filter((m, _, list) => !list.some((o) => o.id === m.id && o.percent > m.percent))
      .slice(0, 3),
    paused,
    onBreak: rhythm.onBreak,
    awayDays: isReturning(rhythm) ? rhythm.awayDays : 0,
    rhythmReady: rhythm.ready,
  };
}
