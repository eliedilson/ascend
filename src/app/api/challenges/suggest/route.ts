import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { describeAiError } from "@/lib/ai/client";
import { aiIsDown, libraryMission, librarySuggestions, loadLibrary, smallerVersion } from "@/lib/ai/fallback";
import { PlanGenerationError } from "@/lib/ai/starter-plan";
import { buildMission, suggestNextChallenges, suggestSmallerVersion, type CoachContext, type FinishedChallenge } from "@/lib/ai/suggestions";
import { challengeText } from "@/lib/challenge-text";
import { getT } from "@/lib/i18n/server";
import { emptyScores } from "@/lib/levels";
import { isPillar, type Pillar } from "@/lib/pillars";
import { answersSchema } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 120;

const DAILY_LIMIT = 30;

const body = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("next") }),
  z.object({ mode: z.literal("mission"), goal: z.string().trim().min(8, "Describe your goal in a few more words.").max(600) }),
  z.object({ mode: z.literal("smaller"), userChallengeId: z.uuid() }),
]);

type Row = {
  id: string;
  status: string;
  completed_at: string | null;
  failed_at: string | null;
  failure_note: string | null;
  challenge: { title: string; description: string; pillars: string[]; difficulty: number; cadence: string; target_value: number; unit: string; duration_days: number; proof_type: string; source: string };
};

/** AI challenge suggestions: next steps, a goal turned into a chained mission, or a smaller version of a failed challenge. */
export async function POST(request: NextRequest) {
  const t = await getT();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: t(parsed.error.issues[0]?.message ?? "That request was not valid.") }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });

  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await supabase.from("ai_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) {
    return NextResponse.json({ error: t("You’ve reached today’s limit for AI suggestions. Try again tomorrow.") }, { status: 429 });
  }

  const [{ data: profile }, { data: answersRow }, { data: scoreRows }, { data: rows, error: rowsError }] = await Promise.all([
    supabase.from("profiles").select("mission_statement, spiritual_path, hours_per_week, level").eq("id", user.id).single(),
    supabase.from("onboarding_answers").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("pillar_scores").select("pillar, score").eq("user_id", user.id),
    supabase
      .from("user_challenges")
      .select("id, status, completed_at, failed_at, failure_note, challenge:challenges!inner(title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, source)")
      .eq("user_id", user.id),
  ]);
  if (!profile || rowsError) return NextResponse.json({ error: t("Your history could not be loaded. Try again.") }, { status: 500 });

  const all = (rows ?? []) as unknown as Row[];
  const pillarsOf = (r: Row) => r.challenge.pillars.filter(isPillar) as Pillar[];
  const scores = emptyScores();
  for (const r of scoreRows ?? []) if (isPillar(r.pillar)) scores[r.pillar] = r.score;
  const answers = answersSchema.safeParse(answersRow ?? {});

  const ctx: CoachContext = {
    answers: answers.success ? answers.data : null,
    spiritualPath: profile.spiritual_path,
    mission: profile.mission_statement,
    hoursPerWeek: profile.hours_per_week,
    level: profile.level,
    scores,
    active: all.filter((r) => r.status === "active").map((r) => ({ title: r.challenge.title, pillars: pillarsOf(r) })),
    finished: all
      .filter((r) => (r.status === "completed" && r.completed_at) || (r.status === "failed" && r.failed_at))
      .map<FinishedChallenge>((r) => ({
        title: r.challenge.title,
        pillars: pillarsOf(r),
        difficulty: r.challenge.difficulty,
        status: r.status as "completed" | "failed",
        finished_at: (r.completed_at ?? r.failed_at) as string,
      }))
      .sort((a, b) => b.finished_at.localeCompare(a.finished_at)),
  };

  try {
    await supabase.from("ai_requests").insert({ user_id: user.id, kind: parsed.data.mode === "next" ? "suggestions" : parsed.data.mode });

    if (parsed.data.mode === "next") {
      let fallback = false;
      const { challenges, rules } = await suggestNextChallenges(ctx).catch(async (error) => {
        if (!aiIsDown(error)) throw error;
        fallback = true;
        return librarySuggestions(ctx, await loadLibrary(supabase, t));
      });
      return NextResponse.json({ challenges, adjustments: rules.filter((r) => r.mode !== "steady"), fallback });
    }
    if (parsed.data.mode === "mission") {
      const goal = parsed.data.goal;
      let fallback = false;
      const mission = await buildMission(ctx, goal).catch((error) => {
        if (!aiIsDown(error)) throw error;
        fallback = true;
        return libraryMission(ctx, goal, t);
      });
      return NextResponse.json({ ...mission, fallback });
    }

    const id = parsed.data.userChallengeId;
    const failed = all.find((r) => r.id === id && (r.status === "failed" || r.status === "abandoned"));
    if (!failed) return NextResponse.json({ error: t("That challenge was not found.") }, { status: 404 });
    const base = {
      title: challengeText(failed.challenge, failed.challenge.title, t),
      description: challengeText(failed.challenge, failed.challenge.description, t),
      pillars: pillarsOf(failed),
      difficulty: failed.challenge.difficulty,
      target_value: Number(failed.challenge.target_value),
      unit: challengeText(failed.challenge, failed.challenge.unit, t),
      duration_days: failed.challenge.duration_days,
    };
    let fallback = false;
    const challenge = await suggestSmallerVersion(ctx, { ...base, note: failed.failure_note }).catch((error) => {
      if (!aiIsDown(error)) throw error;
      fallback = true;
      return smallerVersion({ ...base, cadence: failed.challenge.cadence, proof_type: failed.challenge.proof_type }, t);
    });
    return NextResponse.json({ challenges: [challenge], fallback });
  } catch (error) {
    if (error instanceof PlanGenerationError) return NextResponse.json({ error: t(error.message) }, { status: 422 });
    const { status, message } = describeAiError(error);
    if (status >= 500) console.error("[challenges/suggest]", error);
    return NextResponse.json({ error: t(message) }, { status });
  }
}
