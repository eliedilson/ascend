import type { Metadata } from "next";
import { getSession } from "@/lib/data";
import { planSchema } from "@/lib/plan";
import { OnboardingFlow, type StoredAnswers } from "./onboarding-flow";

export const metadata: Metadata = { title: "Onboarding" };

export default async function OnboardingPage() {
  const { supabase, user, profile } = await getSession();
  const { data: row, error } = await supabase.from("onboarding_answers").select("*").eq("user_id", user.id).maybeSingle();
  if (error) throw new Error("Your onboarding answers could not be loaded.");

  const plan = planSchema.safeParse(row?.generated_plan);

  return (
    <OnboardingFlow
      initialAnswers={(row ?? {}) as StoredAnswers}
      initialPlan={plan.success ? plan.data : null}
      isRedo={Boolean(profile.onboarding_completed_at)}
    />
  );
}
