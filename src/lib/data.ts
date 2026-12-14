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
  onboarding_completed_at: string | null;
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
  };
};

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
      "id, status, visibility, goal_link, progress, start_date, deadline, completed_at, created_at, " +
        "challenge:challenges!inner(id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level, xp_reward, source)",
    )
    .eq("user_id", user.id)
    .order("deadline", { ascending: true, nullsFirst: false });
  if (error) throw new Error("Your challenges could not be loaded.");
  return (data ?? []) as unknown as ChallengeRow[];
}
