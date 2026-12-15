import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { PILLARS, isPillar, type Pillar } from "../pillars";
import { planChallengeSchema, type Answers, type Plan, type PlanChallenge } from "../plan";
import { PlanGenerationError } from "./starter-plan";
import { pillarRules, type CoachContext, type PillarRule } from "./suggestions";

/**
 * ASCEND must stay fully usable when the AI provider is down, unconfigured or out of
 * credit. These builders produce the same shapes the AI does, from the person's own
 * answers, their real results and the challenge library in the database.
 */

/** True when the failure is the provider's (not a response that broke ASCEND's rules). */
export function aiIsDown(error: unknown): boolean {
  return !(error instanceof PlanGenerationError);
}

const GOAL_LINK: Record<Pillar, string> = {
  wealth: "A steady step toward what financial freedom means to you.",
  body: "Builds the health and energy you want to bring to everything else.",
  mind: "Grows the skills you said you want to develop.",
  spirit: "Makes room for the inner life you want, in the way that fits you.",
  heart: "Strengthens the relationships and emotional life you care about.",
  freedom: "A first concrete step toward the dreams you described.",
};

type Template = PlanChallenge & { primary: Pillar };

export async function loadLibrary(supabase: SupabaseClient): Promise<Template[]> {
  const { data, error } = await supabase
    .from("challenges")
    .select("title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level")
    .eq("is_template", true)
    .order("difficulty")
    .order("title");
  if (error) throw new Error("The challenge library could not be loaded.");

  return (data ?? []).flatMap((row) => {
    const pillars = (row.pillars as string[]).filter(isPillar);
    const parsed = planChallengeSchema.safeParse({
      ...row,
      pillars,
      target_value: Number(row.target_value),
      proof_type: row.proof_type === "quiz" ? "reflection" : row.proof_type,
      verification_level: row.verification_level === "self" ? "self" : "proof",
      goal_link: pillars[0] ? GOAL_LINK[pillars[0]] : "",
    });
    return parsed.success && pillars[0] ? [{ ...parsed.data, primary: pillars[0] }] : [];
  });
}

function strip(template: Template): PlanChallenge {
  const challenge: PlanChallenge & { primary?: Pillar } = { ...template };
  delete challenge.primary;
  return challenge;
}

/** Picks up to `count` library challenges, one per pillar in the given order, within each pillar's limit. */
function pick(library: Template[], order: Pillar[], limit: (p: Pillar) => number, exclude: Set<string>, count: number): PlanChallenge[] {
  const chosen: PlanChallenge[] = [];
  const used = new Set(exclude);
  for (const pillar of order) {
    if (chosen.length === count) break;
    const match = library.find((t) => t.primary === pillar && t.difficulty <= limit(pillar) && !used.has(t.title.toLowerCase()));
    if (match) {
      chosen.push(strip(match));
      used.add(match.title.toLowerCase());
    }
  }
  return chosen;
}

const byScore = (scores: Record<Pillar, number>) => [...PILLARS].sort((a, b) => scores[a] - scores[b]);

export function libraryStarterPlan(answers: Answers, library: Template[]): Plan {
  // The same mapping the AI is asked to use: a self-rating of 10 is about 9, 5 about 4, 1 about 0.
  const fromRating = (rating: number) => Math.min(9, Math.max(0, rating - 1));
  const rated = {
    wealth: fromRating(answers.rating_finances),
    body: fromRating(answers.rating_body),
    spirit: fromRating(answers.rating_spirit),
    heart: fromRating(answers.rating_heart),
  };
  // Mind and freedom have no self-rating: start them at a modest baseline near the person's average.
  const baseline = Math.min(4, Math.round((rated.wealth + rated.body + rated.spirit + rated.heart) / 4));
  const starting_scores = { ...rated, mind: baseline, freedom: baseline };

  const becoming = answers.who_i_become.trim();
  // Keep the person's own words; only make sure the draft reads in the first person.
  const firstPerson = /^(i|i’m|i'm|my|to)\b/i.test(becoming) ? becoming : `I am becoming ${becoming.charAt(0).toLowerCase()}${becoming.slice(1)}`;
  const mission_statement = (/[.!?]$/.test(firstPerson) ? firstPerson : `${firstPerson}.`).slice(0, 600);

  const count = answers.hours_per_week <= 3 ? 3 : 4;
  const challenges = pick(library, byScore(starting_scores), () => 2, new Set(), count);
  if (challenges.length < 3) throw new PlanGenerationError("The challenge library is empty, so a starting plan could not be built.");
  return { mission_statement, starting_scores, challenges };
}

export function libraryReplacement(current: PlanChallenge[], index: number, library: Template[]): PlanChallenge {
  const taken = new Set(current.map((c) => c.title.toLowerCase()));
  const wanted = current[index].pillars;
  const match =
    library.find((t) => wanted.includes(t.primary) && t.difficulty <= 3 && !taken.has(t.title.toLowerCase())) ??
    library.find((t) => t.difficulty <= 2 && !taken.has(t.title.toLowerCase()));
  if (!match) throw new PlanGenerationError("There is no other library challenge to swap in. Edit this one instead.");
  return strip(match);
}

export function librarySuggestions(ctx: CoachContext, library: Template[]): { challenges: PlanChallenge[]; rules: PillarRule[] } {
  const rules = pillarRules(ctx.finished);
  const limit = (p: Pillar) => rules.find((r) => r.pillar === p)?.maxDifficulty ?? 2;
  const doing = new Set([...ctx.active.map((a) => a.title.toLowerCase()), ...ctx.finished.filter((f) => f.status === "completed").map((f) => f.title.toLowerCase())]);
  const busy = new Set(ctx.active.flatMap((a) => a.pillars));
  // Weakest pillars first, preferring ones the person is not already working on.
  const order = byScore(ctx.scores).sort((a, b) => Number(busy.has(a)) - Number(busy.has(b)));
  const challenges = pick(library, order, limit, doing, 3);
  if (!challenges.length) throw new PlanGenerationError("You’ve already used everything in the library that fits. Create your own challenge instead.");
  return { challenges, rules };
}

export function smallerVersion(failed: {
  title: string;
  description: string;
  pillars: Pillar[];
  difficulty: number;
  cadence: string;
  target_value: number;
  unit: string;
  duration_days: number;
  proof_type: string;
}): PlanChallenge {
  const half = failed.target_value > 1 ? Math.max(1, Math.ceil(failed.target_value / 2)) : failed.target_value;
  // A target of one can't be halved, so give it more time instead.
  const days = failed.target_value > 1 ? Math.max(3, Math.ceil((failed.duration_days * 2) / 3)) : Math.min(3650, Math.ceil(failed.duration_days * 1.5));
  const parsed = planChallengeSchema.safeParse({
    title: `${failed.title.slice(0, 100)} — smaller step`,
    description: failed.description,
    pillars: failed.pillars,
    difficulty: Math.max(1, failed.difficulty - 1),
    cadence: failed.cadence,
    target_value: half,
    unit: failed.unit,
    duration_days: days,
    proof_type: failed.proof_type === "quiz" ? "reflection" : failed.proof_type,
    verification_level: "proof",
    goal_link: "Same direction as before, at a size you can keep.",
  });
  if (!parsed.success) throw new PlanGenerationError("A smaller version could not be built. Create one yourself instead.");
  return parsed.data;
}
