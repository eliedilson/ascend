import "server-only";

import { frameOf } from "./frames";
import { cache } from "react";
import {
  NOTIFICATION_META,
  NOTIFICATION_TYPES,
  periodEnd,
  reportStatsSchema,
  shiftDays,
  type Badge,
  type Celebration,
  type CoachMessage,
  type Conversation,
  type Notification,
  type NotificationPref,
  type Report,
  type ReportStats,
  attachmentInfo,
} from "./coach";
import { challengeText } from "./challenge-text";
import { getLevels, getPillarScores, getSession, getUserChallenges } from "./data";
import { daysUntil } from "./dates";
import { getT } from "./i18n/server";
import { emptyScores, levelState, weakestPillar, type PillarScores } from "./levels";
import { isPillar, type Pillar } from "./pillars";
import { weeklyStreak } from "./streak";

// ───────────────────────────── What the coach knows ─────────────────────────────
export type Snapshot = {
  name: string;
  mission: string | null;
  hoursPerWeek: number | null;
  level: number;
  levelTitle: string;
  xp: number;
  next: { title: string; xpToGo: number; minPillarScore: number } | null;
  blockingPillars: Pillar[];
  scores: PillarScores;
  weakest: Pillar;
  streakWeeks: number;
  verifiedThisWeek: boolean;
  active: { id: string; title: string; pillars: Pillar[]; progress: number; target: number; unit: string; daysLeft: number | null }[];
  drafts: { id: string; title: string }[];
  completed: { title: string; pillars: Pillar[]; difficulty: number; date: string }[];
  failed: { title: string; pillars: Pillar[]; note: string | null; date: string }[];
  dreams: { id: string; title: string; category: string; progress: number; cost: number | null; saved: number; monthly: number | null; currency: string }[];
  goals: { become: string; financial: string; dreams: string; skills: string; habits: string; obstacles: string } | null;
};

export const getSnapshot = cache(async (): Promise<Snapshot> => {
  const [{ supabase, user, profile }, scores, levels, challenges, t] = await Promise.all([getSession(), getPillarScores(), getLevels(), getUserChallenges(), getT()]);
  // What the coach says is in the person's language, so the library's titles and units are too.
  const titleOf = (c: (typeof challenges)[number]) => challengeText(c.challenge, c.challenge.title, t);
  const [{ data: dreams }, { data: answers }] = await Promise.all([
    supabase.from("dreams").select("id, title, category, progress, estimated_cost, saved_amount, monthly_saving, currency").eq("user_id", user.id).eq("status", "active"),
    supabase.from("onboarding_answers").select("who_i_become, financial_freedom, biggest_dreams, skills_to_develop, habits_to_build, past_obstacles").eq("user_id", user.id).maybeSingle(),
  ]);

  const state = levelState(levels, profile.level, profile.xp, scores);
  const completed = challenges.filter((c) => c.status === "completed" && c.completed_at).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));
  const failed = challenges.filter((c) => c.status === "failed" && c.failed_at).sort((a, b) => b.failed_at!.localeCompare(a.failed_at!));
  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));

  return {
    name: profile.display_name || profile.username,
    mission: profile.mission_statement,
    hoursPerWeek: profile.hours_per_week,
    level: profile.level,
    levelTitle: state.current.title,
    xp: profile.xp,
    next: state.next ? { title: state.next.title, xpToGo: state.xpToNext, minPillarScore: state.next.min_pillar_score } : null,
    blockingPillars: state.blockingPillars,
    scores,
    weakest: weakestPillar(scores),
    streakWeeks: weeklyStreak(completed.map((c) => c.completed_at as string)),
    verifiedThisWeek: completed.some((c) => new Date(c.completed_at as string) >= monday),
    active: challenges
      .filter((c) => c.status === "active")
      .map((c) => ({
        id: c.id,
        title: titleOf(c),
        pillars: c.challenge.pillars,
        progress: Number(c.progress),
        target: Number(c.challenge.target_value),
        unit: challengeText(c.challenge, c.challenge.unit, t),
        daysLeft: c.deadline ? daysUntil(c.deadline) : null,
      })),
    drafts: challenges.filter((c) => c.status === "draft").map((c) => ({ id: c.id, title: titleOf(c) })),
    completed: completed.slice(0, 12).map((c) => ({ title: titleOf(c), pillars: c.challenge.pillars, difficulty: c.challenge.difficulty, date: c.completed_at!.slice(0, 10) })),
    failed: failed.slice(0, 6).map((c) => ({ title: titleOf(c), pillars: c.challenge.pillars, note: c.failure_note, date: c.failed_at!.slice(0, 10) })),
    dreams: (dreams ?? []).map((d) => ({
      id: d.id,
      title: d.title,
      category: d.category,
      progress: d.progress,
      cost: d.estimated_cost === null ? null : Number(d.estimated_cost),
      saved: Number(d.saved_amount),
      monthly: d.monthly_saving === null ? null : Number(d.monthly_saving),
      currency: d.currency,
    })),
    goals: answers
      ? {
          become: answers.who_i_become,
          financial: answers.financial_freedom,
          dreams: answers.biggest_dreams,
          skills: answers.skills_to_develop,
          habits: answers.habits_to_build,
          obstacles: answers.past_obstacles,
        }
      : null,
  };
});

// ───────────────────────────── Conversations ─────────────────────────────
export async function getConversations(): Promise<Conversation[]> {
  const { supabase, user } = await getSession();
  const { data } = await supabase.from("ai_conversations").select("id, title, updated_at").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(30);
  return (data ?? []) as Conversation[];
}

export async function getMessages(conversationId: string): Promise<CoachMessage[] | null> {
  const { supabase, user } = await getSession();
  const { data: conversation } = await supabase.from("ai_conversations").select("id").eq("id", conversationId).eq("user_id", user.id).maybeSingle();
  if (!conversation) return null;
  const rows = (columns: string) => supabase.from("ai_messages").select(columns).eq("conversation_id", conversationId).order("created_at").limit(200);
  // Before the attachments database file is run, the column is not there: read without it.
  let { data } = await rows("id, role, content, source, created_at, attachments");
  if (!data) ({ data } = await rows("id, role, content, source, created_at"));
  return ((data ?? []) as unknown as (CoachMessage & { attachments?: unknown })[]).map((m) => ({ ...m, attachments: attachmentInfo(m.attachments) }));
}

// ───────────────────────────── Reports ─────────────────────────────
export async function getReports(): Promise<Report[]> {
  const { supabase, user } = await getSession();
  const { data } = await supabase
    .from("ai_reports")
    .select("id, kind, period_start, period_end, stats, narrative, source, created_at")
    .eq("user_id", user.id)
    .order("period_start", { ascending: false })
    .limit(24);
  return ((data ?? []) as unknown as Report[]).filter((r) => reportStatsSchema.safeParse(r.stats).success);
}

type VerificationRow = { level: string; xp_awarded: number; pillar_points: number; verified_at: string; uc: { id: string; challenge: { title: string; pillars: string[] } } };

/** The facts for one period, straight from the person's own records. */
export async function computeReportStats(kind: "weekly" | "monthly", start: string): Promise<ReportStats> {
  const { supabase, user } = await getSession();
  const end = periodEnd(kind, start);
  const from = `${start}T00:00:00Z`;
  const until = `${shiftDays(end, 1)}T00:00:00Z`;

  const [{ data: verifications }, { data: failed }, { data: xp }, { data: logs }, { data: checkIns }, { data: bookProofs }, { data: allVerified }, { data: overdue }, scores, { data: dreams }] =
    await Promise.all([
      supabase
        .from("verifications")
        .select("level, xp_awarded, pillar_points, verified_at, uc:user_challenges!inner(id, challenge:challenges!inner(title, pillars))")
        .eq("user_id", user.id)
        .gte("verified_at", from)
        .lt("verified_at", until)
        .order("verified_at"),
      supabase.from("user_challenges").select("failure_note, challenge:challenges!inner(title, pillars)").eq("user_id", user.id).eq("status", "failed").gte("failed_at", from).lt("failed_at", until),
      supabase.from("xp_events").select("amount").eq("user_id", user.id).gte("created_at", from).lt("created_at", until),
      supabase.from("progress_logs").select("logged_on").eq("user_id", user.id).gte("logged_on", start).lte("logged_on", end),
      supabase.from("check_ins").select("day").eq("user_id", user.id).gte("day", start).lte("day", end),
      supabase.from("proofs").select("user_challenge_id").eq("user_id", user.id).in("kind", ["book_summary", "quiz"]),
      supabase.from("verifications").select("verified_at").eq("user_id", user.id).lt("verified_at", until),
      supabase.from("user_challenges").select("challenge:challenges!inner(title)").eq("user_id", user.id).eq("status", "active").lt("deadline", new Date().toISOString().slice(0, 10)),
      getPillarScores(),
      kind === "monthly" ? supabase.from("dreams").select("title, saved_amount, estimated_cost, currency").eq("user_id", user.id).eq("status", "active") : Promise.resolve({ data: null }),
    ]);

  const rows = (verifications ?? []) as unknown as VerificationRow[];
  const gains = emptyScores();
  for (const v of rows) for (const p of v.uc.challenge.pillars) if (isPillar(p)) gains[p] += v.pillar_points;
  const bookIds = new Set((bookProofs ?? []).map((p) => p.user_challenge_id));
  const activeDays = new Set([...(logs ?? []).map((l) => l.logged_on), ...(checkIns ?? []).map((c) => c.day), ...rows.map((v) => v.verified_at.slice(0, 10))]);
  const pillarsOf = (list: string[]) => list.filter(isPillar);

  return {
    completed: rows.map((v) => ({ title: v.uc.challenge.title, pillars: pillarsOf(v.uc.challenge.pillars), xp: v.xp_awarded, level: v.level })),
    failed: ((failed ?? []) as unknown as { failure_note: string | null; challenge: { title: string; pillars: string[] } }[]).map((f) => ({
      title: f.challenge.title,
      pillars: pillarsOf(f.challenge.pillars),
      note: f.failure_note,
    })),
    xp: (xp ?? []).reduce((sum, e) => sum + e.amount, 0),
    pillar_gains: gains,
    pillar_scores: scores,
    streak_weeks: weeklyStreak((allVerified ?? []).map((v) => v.verified_at), new Date(`${end}T23:59:59Z`)),
    active_days: activeDays.size,
    days: kind === "weekly" ? 7 : Number(end.slice(8, 10)),
    logs: (logs ?? []).length,
    books: rows.filter((v) => bookIds.has(v.uc.id)).map((v) => v.uc.challenge.title),
    money:
      kind === "monthly"
        ? {
            wealth_completed: rows.filter((v) => v.uc.challenge.pillars.includes("wealth")).length,
            dreams: (dreams ?? [])
              .filter((d) => d.estimated_cost !== null || Number(d.saved_amount) > 0)
              .map((d) => ({ title: d.title, saved: Number(d.saved_amount), cost: d.estimated_cost === null ? null : Number(d.estimated_cost), currency: d.currency })),
          }
        : null,
    overdue: ((overdue ?? []) as unknown as { challenge: { title: string } }[]).map((o) => o.challenge.title),
  };
}

// ───────────────────────────── Notifications ─────────────────────────────
/** Generates any reminders that are due, then returns the unread count. Never throws: a bell is not worth a broken page. */
export const refreshNotifications = cache(async (): Promise<number> => {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("refresh_my_notifications");
  return error ? 0 : Number(data ?? 0);
});

export async function getNotifications(): Promise<Notification[]> {
  const { supabase, user } = await getSession();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, body, link, read_at, created_at")
    .eq("user_id", user.id)
    .eq("in_app", true)
    .order("created_at", { ascending: false })
    .limit(60);
  return (data ?? []) as Notification[];
}

export async function getNotificationPrefs(): Promise<NotificationPref[]> {
  const { supabase, user } = await getSession();
  const { data } = await supabase.from("notification_prefs").select("type, in_app, email, push").eq("user_id", user.id);
  const saved = new Map((data ?? []).map((p) => [p.type, p]));
  return NOTIFICATION_TYPES.map((type) => ({
    type,
    in_app: saved.get(type)?.in_app ?? true,
    email: saved.get(type)?.email ?? NOTIFICATION_META[type].emailDefault,
    push: saved.get(type)?.push ?? true,
  }));
}

// ───────────────────────────── Badges ─────────────────────────────
type BadgeRow = { id: string; name: string; description: string; icon: string; pillar: string | null };

export async function getBadges(): Promise<Badge[]> {
  const { supabase, user } = await getSession();
  const [{ data: badges }, { data: mine }] = await Promise.all([
    supabase.from("badges").select("id, name, description, icon, pillar").order("sort_order"),
    supabase.from("user_badges").select("badge_id, earned_at").eq("user_id", user.id),
  ]);
  const earned = new Map((mine ?? []).map((b) => [b.badge_id, b.earned_at]));
  return ((badges ?? []) as BadgeRow[]).map((b) => ({ ...b, pillar: isPillar(b.pillar) ? b.pillar : null, earned_at: earned.get(b.id) ?? null }));
}

/** Badges and level-ups the person has not been shown yet. */
export async function getCelebration(): Promise<Celebration | null> {
  const { supabase, user, profile } = await getSession();
  const celebrated = (profile as { celebrated_level?: number }).celebrated_level ?? profile.level;
  const { data: unseen, error } = await supabase.from("user_badges").select("badge_id, earned_at, badge:badges!inner(id, name, description, icon, pillar)").eq("user_id", user.id).is("seen_at", null);
  if (error) return null;
  const levelUp = profile.level > celebrated;
  if (!unseen?.length && !levelUp) return null;

  const [levels, { data: membership }, { data: mission }] = await Promise.all([
    getLevels(),
    supabase.from("squad_members").select("squad_id").eq("user_id", user.id).maybeSingle(),
    levelUp
      ? supabase.from("challenges").select("title").eq("is_template", true).is("author_id", null).eq("min_level", profile.level).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  return {
    badges: (unseen as unknown as { earned_at: string; badge: BadgeRow }[]).map((u) => ({ ...u.badge, pillar: isPillar(u.badge.pillar) ? u.badge.pillar : null, earned_at: u.earned_at })),
    level: levelUp
      ? { level: profile.level, title: levels.find((l) => l.level === profile.level)?.title ?? "", frame: profile.level > 1 ? frameOf(profile.level).name : null, mission: (mission as { title: string } | null)?.title ?? null }
      : null,
    inSquad: !!membership,
  };
}

// ───────────────────────────── Journey analytics ─────────────────────────────
export type JourneyAnalytics = {
  weeks: { start: string; xp: number; verified: number }[];
  byPillar: Record<Pillar, number>;
  totals: { verified: number; failed: number; completionRate: number | null; activeDays30: number };
  timeline: { date: string; label: string; kind: "challenge" | "badge" | "level" | "dream" | "start" }[];
};

export async function getJourneyAnalytics(): Promise<JourneyAnalytics> {
  const [{ supabase, user, profile }, t] = await Promise.all([getSession(), getT()]);
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = shiftDays(today, -29);
  const [{ data: verifications }, { count: failed }, { data: logs }, { data: checkIns }, { data: badges }, { data: dreams }] = await Promise.all([
    supabase.from("verifications").select("xp_awarded, verified_at, uc:user_challenges!inner(challenge:challenges!inner(title, pillars, source))").eq("user_id", user.id).order("verified_at", { ascending: false }).limit(500),
    supabase.from("user_challenges").select("id", { count: "exact", head: true }).eq("user_id", user.id).in("status", ["failed", "abandoned"]),
    supabase.from("progress_logs").select("logged_on").eq("user_id", user.id).gte("logged_on", monthAgo),
    supabase.from("check_ins").select("day").eq("user_id", user.id).gte("day", monthAgo),
    supabase.from("user_badges").select("earned_at, badge:badges!inner(name)").eq("user_id", user.id),
    supabase.from("dreams").select("title, achieved_at").eq("user_id", user.id).not("achieved_at", "is", null),
  ]);
  const rows = (verifications ?? []) as unknown as { xp_awarded: number; verified_at: string; uc: { challenge: { title: string; pillars: string[]; source: string } } }[];

  const monday = (iso: string) => {
    const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  };
  const thisWeek = monday(today);
  const weeks = Array.from({ length: 8 }, (_, i) => ({ start: shiftDays(thisWeek, -7 * (7 - i)), xp: 0, verified: 0 }));
  const byPillar = emptyScores();
  for (const v of rows) {
    const week = weeks.find((w) => w.start === monday(v.verified_at));
    if (week) {
      week.xp += v.xp_awarded;
      week.verified += 1;
    }
    for (const p of v.uc.challenge.pillars) if (isPillar(p)) byPillar[p] += 1;
  }
  const closed = rows.length + (failed ?? 0);
  const activeDays = new Set([...(logs ?? []).map((l) => l.logged_on), ...(checkIns ?? []).map((c) => c.day), ...rows.filter((v) => v.verified_at.slice(0, 10) >= monthAgo).map((v) => v.verified_at.slice(0, 10))]);

  const timeline: JourneyAnalytics["timeline"] = [
    ...rows.slice(0, 20).map((v) => ({ date: v.verified_at, label: t("Verified “{title}” · +{xp} XP", { title: challengeText(v.uc.challenge, v.uc.challenge.title, t), xp: v.xp_awarded }), kind: "challenge" as const })),
    ...((badges ?? []) as unknown as { earned_at: string; badge: { name: string } }[]).map((b) => ({ date: b.earned_at, label: t("Earned the badge {name}", { name: t(b.badge.name) }), kind: "badge" as const })),
    ...(dreams ?? []).map((d) => ({ date: d.achieved_at as string, label: t("Made a dream real: {title}", { title: d.title }), kind: "dream" as const })),
    ...(profile.onboarding_completed_at ? [{ date: profile.onboarding_completed_at, label: t("Wrote your mission and started your first challenges"), kind: "start" as const }] : []),
    { date: profile.created_at, label: t("Joined ASCEND"), kind: "start" as const },
  ].sort((a, b) => b.date.localeCompare(a.date));

  return {
    weeks,
    byPillar,
    totals: { verified: rows.length, failed: failed ?? 0, completionRate: closed ? Math.round((rows.length / closed) * 100) : null, activeDays30: activeDays.size },
    timeline: timeline.slice(0, 25),
  };
}
