import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { describeAiError } from "@/lib/ai/client";
import { aiIsDown, libraryReplacement, loadLibrary } from "@/lib/ai/fallback";
import { PlanGenerationError, generateReplacementChallenge } from "@/lib/ai/starter-plan";
import { getT } from "@/lib/i18n/server";
import { loadOnboardingContext } from "@/lib/onboarding-server";
import { planChallengeSchema } from "@/lib/plan";

export const maxDuration = 120;

const body = z.object({
  challenges: z.array(planChallengeSchema).min(1).max(5),
  index: z.number().int().min(0).max(4),
});

/** Replaces one starter challenge with a fresh AI suggestion for the same pillar. */
export async function POST(request: NextRequest) {
  const t = await getT();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.index >= parsed.data.challenges.length) {
    return NextResponse.json({ error: t("That request was not valid.") }, { status: 400 });
  }

  const ctx = await loadOnboardingContext();
  if (!ctx.ok) return ctx.response;

  try {
    const challenge = await generateReplacementChallenge(ctx.answers, ctx.spiritualPath, parsed.data.challenges, parsed.data.index).catch(async (error) => {
      if (!aiIsDown(error)) throw error;
      return libraryReplacement(parsed.data.challenges, parsed.data.index, await loadLibrary(ctx.supabase, t));
    });
    await ctx.supabase
      .from("onboarding_answers")
      .update({ plan_generated_at: new Date().toISOString() })
      .eq("user_id", ctx.userId);
    return NextResponse.json({ challenge });
  } catch (error) {
    if (error instanceof PlanGenerationError) {
      return NextResponse.json({ error: t(error.message) }, { status: 422 });
    }
    const { status, message } = describeAiError(error);
    if (status >= 500) console.error("[onboarding/replace]", error);
    return NextResponse.json({ error: t(message) }, { status });
  }
}
