import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { describeAiError } from "@/lib/ai/client";
import { PlanGenerationError } from "@/lib/ai/starter-plan";
import { buildMission, suggestNextChallenges, suggestSmallerVersion, type CoachContext, type FinishedChallenge } from "@/lib/ai/suggestions";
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
  challenge: { title: string; description: string; pillars: string[]; difficulty: number; target_value: number; unit: string; duration_days: number };
};

/** AI challenge suggestions: next steps, a goal turned into a chained mission, or a smaller version of a failed challenge. */
export async function POST(request: NextRequest) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "That request was not valid." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });

  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await supabase.from("ai_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) {
    return NextResponse.json({ error: "You’ve reached today’s limit for AI suggestions. Try again tomorrow." }, { status: 429 });
  }

  const [{ data: profile }, { data: answersRow }, { data: scoreRows }, { data: rows, error: rowsError }] = await Promise.all([
    supabase.from("profiles").select("mission_statement, spiritual_path, hours_per_week, level").eq("id", user.id).single(),
    supabase.from("onboarding_answers").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("pillar_scores").select("pillar, score").eq("user_id", user.id),
    supabase
      .from("user_challenges")
      .select("id, status, completed_at, failed_at, failure_note, challenge:challenges!inner(title, description, pillars, difficulty, target_value, unit, duration_days)")
      .eq("user_id", user.id),
  ]);
  if (!profile || rowsError) return NextResponse.json({ error: "Your history could not be loaded. Try again." }, { status: 500 });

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
      const { challenges, rules } = await suggestNextChallenges(ctx);
      return NextResponse.json({ challenges, adjustments: rules.filter((r) => r.mode !== "steady") });
    }
    if (parsed.data.mode === "mission") {
      return NextResponse.json(await buildMission(ctx, parsed.data.goal));
    }

    const id = parsed.data.userChallengeId;
    const failed = all.find((r) => r.id === id && (r.status === "failed" || r.status === "abandoned"));
    if (!failed) return NextResponse.json({ error: "That challenge was not found." }, { status: 404 });
    const challenge = await suggestSmallerVersion(ctx, {
      title: failed.challenge.title,
      description: failed.challenge.description,
      pillars: pillarsOf(failed),
      difficulty: failed.challenge.difficulty,
      target_value: Number(failed.challenge.target_value),
      unit: failed.challenge.unit,
      duration_days: failed.challenge.duration_days,
      note: failed.failure_note,
    });
    return NextResponse.json({ challenges: [challenge] });
  } catch (error) {
    if (error instanceof PlanGenerationError) return NextResponse.json({ error: error.message }, { status: 422 });
    const { status, message } = describeAiError(error);
    if (status >= 500) console.error("[challenges/suggest]", error);
    return NextResponse.json({ error: message }, { status });
  }
}
