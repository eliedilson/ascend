import { NextResponse } from "next/server";
import { describeAiError } from "@/lib/ai/client";
import { aiIsDown, libraryStarterPlan, loadLibrary } from "@/lib/ai/fallback";
import { PlanGenerationError, generateStarterPlan } from "@/lib/ai/starter-plan";
import { getT } from "@/lib/i18n/server";
import type { Plan } from "@/lib/plan";
import { loadOnboardingContext } from "@/lib/onboarding-server";

export const maxDuration = 120;

/** Generates the mission statement, starting scores and starter challenges. */
export async function POST() {
  const ctx = await loadOnboardingContext();
  if (!ctx.ok) return ctx.response;
  const t = await getT();

  try {
    let plan: Plan;
    let fallback = false;
    try {
      plan = await generateStarterPlan(ctx.answers, ctx.spiritualPath);
    } catch (error) {
      // The app never depends on the AI provider: build the plan from the library instead.
      if (!aiIsDown(error)) throw error;
      console.warn("[onboarding/plan] AI unavailable, using the challenge library:", describeAiError(error).message);
      plan = libraryStarterPlan(ctx.answers, await loadLibrary(ctx.supabase, t), t);
      fallback = true;
    }
    const { error } = await ctx.supabase
      .from("onboarding_answers")
      .update({ generated_plan: plan, plan_generated_at: new Date().toISOString() })
      .eq("user_id", ctx.userId);
    if (error) {
      return NextResponse.json({ error: t("Your plan was generated but could not be saved. Try again.") }, { status: 500 });
    }
    return NextResponse.json({ plan, fallback });
  } catch (error) {
    if (error instanceof PlanGenerationError) {
      return NextResponse.json({ error: t(error.message) }, { status: 422 });
    }
    const { status, message } = describeAiError(error);
    if (status >= 500) console.error("[onboarding/plan]", error);
    return NextResponse.json({ error: t(message) }, { status });
  }
}
