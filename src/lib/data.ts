import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { emptyScores, type Level, type PillarScores } from "./levels";
import { isPillar, type Pillar } from "./pillars";

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  mission_statement: string | null;
  short_term_goals: string | null;
  long_term_goals: string | null;
  spiritual_path: string | null;
  hours_per_week: number | null;
  money_visibility: "private" | "squad" | "public";
  profile_visibility: "private" | "squad" | "public";
  xp: number;
  level: number;
  frame: number;
  onboarding_completed_at: string | null;
  suspended_at: string | null;
  suspended_reason: string | null;
  created_at: string;
};

export type ChallengeRow = {
  id: string;
  status: "draft" | "active" | "completed" | "failed" | "abandoned";
  visibility: "private" | "squad" | "public";
  goal_link: string | null;
  progress: number;
  start_date: string | null;
  deadline: string | null;
  completed_at: string | null;
  failed_at: string | null;
  failure_note: string | null;
  extended_at: string | null;
  original_deadline: string | null;
  verification_requested_at: string | null;
  verification_feedback: string | null;
  auto_import: boolean;
  created_at: string;
  challenge: {
    id: string;
    title: string;
    description: string;
    pillars: Pillar[];
    difficulty: number;
    cadence: string;
    target_value: number;
    unit: string;
    duration_days: number;
    proof_type: string;
    verification_level: string;
    xp_reward: number;
    source: string;
    parent_challenge_id: string | null;
    tag: string | null;
    mode: string;
  };
};

export type ProgressLog = { id: string; amount: number; note: string | null; logged_on: string; created_at: string; source: "manual" | "strava" | "fitbit" | "openlibrary" | "money" | "library" };
export type Proof = {
  id: string;
  kind: string;
  body: string | null;
  lessons: string[] | null;
  link_url: string | null;
  file_path: string | null;
  file_name: string | null;
  created_at: string;
};
export type Verification = {
  level: string;
  base_xp: number;
  streak_weeks: number;
  streak_bonus_pct: number;
  peer_bonus_pct: number;
  xp_awarded: number;
  pillar_points: number;
  verified_at: string;
};

const CHALLENGE_SELECT =
  "id, status, visibility, goal_link, progress, start_date, deadline, completed_at, failed_at, failure_note, extended_at, original_deadline, verification_requested_at, verification_feedback, auto_import, created_at, " +
  "challenge:challenges!inner(id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level, xp_reward, source, parent_challenge_id, tag, mode)";

/** The signed-in user and their profile; redirects to /login when signed out. */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile, error } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
  if (error || !profile) {
    throw new Error("Your profile could not be loaded.");
  }
  // A suspended account keeps its session only long enough to be told why.
  if (profile.suspended_at) redirect("/suspended");
  return { supabase, user, profile };
});

export async function getPillarScores(): Promise<PillarScores> {
  const { supabase, user } = await getSession();
  const { data, error } = await supabase.from("pillar_scores").select("pillar, score").eq("user_id", user.id);
  if (error) throw new Error("Your pillar scores could not be loaded.");
  const scores = emptyScores();
  for (const row of data ?? []) {
    if (isPillar(row.pillar)) scores[row.pillar] = row.score;
  }
  return scores;
}

export async function getLevels(): Promise<Level[]> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.from("levels").select("*").order("level");
  if (error || !data?.length) throw new Error("Levels could not be loaded. Has the database been seeded?");
  return data as Level[];
}

export async function getUserChallenges(): Promise<ChallengeRow[]> {
  const { supabase, user } = await getSession();
  const { data, error } = await supabase
    .from("user_challenges")
    .select(
      CHALLENGE_SELECT,
    )
    .eq("user_id", user.id)
    .order("deadline", { ascending: true, nullsFirst: false });
  if (error) throw new Error("Your challenges could not be loaded.");
  return (data ?? []) as unknown as ChallengeRow[];
}

/** Challenge ids (definitions) whose prerequisite has not been verified yet, i.e. locked drafts. */
export function lockedChallengeIds(rows: ChallengeRow[]): Set<string> {
  const completed = new Set(rows.filter((r) => r.status === "completed").map((r) => r.challenge.id));
  const known = new Set(rows.map((r) => r.challenge.id));
  return new Set(
    rows
      .filter((r) => {
        const parent = r.challenge.parent_challenge_id;
        return r.status === "draft" && parent !== null && known.has(parent) && !completed.has(parent);
      })
      .map((r) => r.challenge.id),
  );
}

export async function getChallengeDetail(id: string) {
  const { supabase, user } = await getSession();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;

  const { data: row, error } = await supabase
    .from("user_challenges")
    .select(CHALLENGE_SELECT)
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error("This challenge could not be loaded.");
  if (!row) return null;
  const challenge = row as unknown as ChallengeRow;

  const [logs, proofs, verification, parent, approvals, squadSize] = await Promise.all([
    supabase.from("progress_logs").select("id, amount, note, logged_on, created_at, source").eq("user_challenge_id", id).order("logged_on", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("proofs").select("id, kind, body, lessons, link_url, file_path, file_name, created_at").eq("user_challenge_id", id).order("created_at", { ascending: false }),
    supabase.from("verifications").select("level, base_xp, streak_weeks, streak_bonus_pct, peer_bonus_pct, xp_awarded, pillar_points, verified_at").eq("user_challenge_id", id).maybeSingle(),
    challenge.challenge.parent_challenge_id
      ? supabase
          .from("user_challenges")
          .select("id, status, challenge:challenges!inner(title)")
          .eq("user_id", user.id)
          .eq("challenge_id", challenge.challenge.parent_challenge_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("peer_approvals").select("approved").eq("user_challenge_id", id),
    supabase.from("squad_members").select("user_id", { count: "exact", head: true }),
  ]);
  if (logs.error || proofs.error) throw new Error("This challenge could not be loaded.");

  const parentRow = parent.data as unknown as { id: string; status: string; challenge: { title: string } } | null;
  return {
    row: challenge,
    logs: (logs.data ?? []) as ProgressLog[],
    proofs: (proofs.data ?? []) as Proof[],
    verification: (verification.data ?? null) as Verification | null,
    approvals: (approvals.data ?? []).filter((a) => a.approved).length,
    squadSize: squadSize.count ?? 0,
    lockedBy: parentRow && parentRow.status !== "completed" ? { id: parentRow.id, title: parentRow.challenge.title } : null,
  };
}

export type Template = {
  id: string;
  title: string;
  description: string;
  pillars: Pillar[];
  difficulty: number;
  target_value: number;
  unit: string;
  duration_days: number;
  verification_level: string;
  xp_reward: number;
  min_level: number;
  author_id: string | null;
  /** Community templates only: how many people have used it, and the challenge it was published from. */
  uses: number;
  published_from: string | null;
  /** Community templates only: shared with the squad or with every member, and who wrote it. */
  share_scope: "squad" | "public";
  from_squad: boolean;
  author_name: string | null;
  author_username: string | null;
};

type TemplateMeta = { id: string; author_id: string; uses: number; published_from: string | null; share_scope: "squad" | "public"; from_squad: boolean; author_name: string | null; author_username: string | null };

/** The library: ASCEND's templates, the special missions unlocked by level, templates published in the squad, and those members shared with everyone. */
export async function getTemplates(): Promise<{ standard: Template[]; special: Template[]; community: Template[]; shared: Template[] }> {
  const { supabase } = await getSession();
  const [{ data, error }, { data: meta }] = await Promise.all([
    supabase
      .from("challenges")
      .select("id, title, description, pillars, difficulty, target_value, unit, duration_days, verification_level, xp_reward, min_level, author_id")
      .eq("is_template", true)
      .order("title"),
    supabase.rpc("community_templates"),
  ]);
  if (error) throw new Error("The challenge library could not be loaded.");
  const extra = new Map(((meta ?? []) as TemplateMeta[]).map((m) => [m.id, m]));
  const all = ((data ?? []) as unknown as Pick<Template, "id" | "title" | "description" | "pillars" | "difficulty" | "target_value" | "unit" | "duration_days" | "verification_level" | "xp_reward" | "min_level" | "author_id">[]).map((t): Template => {
    const m = extra.get(t.id);
    return {
      ...t,
      target_value: Number(t.target_value),
      uses: m?.uses ?? 0,
      published_from: m?.published_from ?? null,
      share_scope: m?.share_scope ?? "squad",
      from_squad: m?.from_squad ?? true,
      author_name: m?.author_name ?? null,
      author_username: m?.author_username ?? null,
    };
  });
  return {
    standard: all.filter((t) => !t.author_id && t.min_level <= 1),
    special: all.filter((t) => !t.author_id && t.min_level > 1).sort((a, b) => a.min_level - b.min_level),
    community: all.filter((t) => t.author_id && t.from_squad),
    shared: all.filter((t) => t.author_id && !t.from_squad).sort((a, b) => b.uses - a.uses),
  };
}

/** The template published from one of the person's own challenges, if any. */
export async function getPublishedTemplate(challengeId: string): Promise<{ id: string; uses: number; share_scope: "squad" | "public" } | null> {
  const { supabase, user } = await getSession();
  const { data } = await supabase.rpc("community_templates");
  const mine = ((data ?? []) as TemplateMeta[]).find((t) => t.author_id === user.id && t.published_from === challengeId);
  return mine ? { id: mine.id, uses: mine.uses, share_scope: mine.share_scope } : null;
}

/** Current streak in weeks, as the database computes it for the XP bonus. */
export async function getVerifiedDates(): Promise<string[]> {
  const { supabase, user } = await getSession();
  const { data } = await supabase.from("verifications").select("verified_at").eq("user_id", user.id);
  return (data ?? []).map((v) => v.verified_at as string);
}
