import { NextResponse } from "next/server";
import { describeAiError } from "@/lib/ai/client";
import { PlanGenerationError, generateStarterPlan } from "@/lib/ai/starter-plan";
import { loadOnboardingContext } from "@/lib/onboarding-server";

export const maxDuration = 120;

/** Generates the mission statement, starting scores and starter challenges. */
export async function POST() {
  const ctx = await loadOnboardingContext();
  if (!ctx.ok) return ctx.response;

  try {
    const plan = await generateStarterPlan(ctx.answers, ctx.spiritualPath);
    const { error } = await ctx.supabase
      .from("onboarding_answers")
      .update({ generated_plan: plan, plan_generated_at: new Date().toISOString() })
      .eq("user_id", ctx.userId);
    if (error) {
      return NextResponse.json({ error: "Your plan was generated but could not be saved. Try again." }, { status: 500 });
    }
    return NextResponse.json({ plan });
  } catch (error) {
    if (error instanceof PlanGenerationError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    const { status, message } = describeAiError(error);
    if (status >= 500) console.error("[onboarding/plan]", error);
    return NextResponse.json({ error: message }, { status });
  }
}
