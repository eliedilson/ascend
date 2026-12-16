import "server-only";

import { getSession } from "@/lib/data";
import type { Pillar } from "@/lib/pillars";

export type Skill = {
  id: string;
  branch: string;
  branch_name: string;
  tier: number;
  name: string;
  description: string;
  parent_id: string | null;
  cost: number;
  unlocked_at: string | null;
};

export type SkillTree = { earned: number; spent: number; available: number; skills: Skill[] };

export type PillarJourney = {
  verified: number;
  with_proof: number;
  points: number;
  xp: number;
  first_at: string | null;
  sessions: number;
  weeks: { week: string; points: number; verified: number }[];
  history: { at: string; title: string; points: number; xp: number; level: "self" | "proof" | "peer"; id: string }[];
};

/** Verified work and the skill tree for one pillar. Null until that part of the database exists. */
export async function getPillarJourney(pillar: Pillar): Promise<{ journey: PillarJourney; tree: SkillTree } | null> {
  const { supabase } = await getSession();
  const [journey, tree] = await Promise.all([supabase.rpc("my_pillar_journey", { p_pillar: pillar }), supabase.rpc("my_skill_tree", { p_pillar: pillar })]);
  if (journey.error || tree.error || !journey.data || !tree.data) return null;
  return { journey: journey.data as PillarJourney, tree: tree.data as SkillTree };
}

/** Skill points available per pillar, for the overview. Empty until the database has skills. */
export async function getSkillSummary(pillars: readonly Pillar[]): Promise<Partial<Record<Pillar, { unlocked: number; total: number; available: number }>>> {
  const { supabase } = await getSession();
  const results = await Promise.all(pillars.map((p) => supabase.rpc("my_skill_tree", { p_pillar: p })));
  const out: Partial<Record<Pillar, { unlocked: number; total: number; available: number }>> = {};
  results.forEach((r, i) => {
    if (r.error || !r.data) return;
    const t = r.data as SkillTree;
    out[pillars[i]] = { unlocked: t.skills.filter((s) => s.unlocked_at).length, total: t.skills.length, available: t.available };
  });
  return out;
}
