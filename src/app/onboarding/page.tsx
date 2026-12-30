import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/data";
import { INVITE_COOKIE, invitePath } from "@/lib/invite-link";
import { getLocale, getT } from "@/lib/i18n/server";
import { planSchema } from "@/lib/plan";
import { getProgrammes } from "@/lib/programme-data";
import { onOffer } from "@/lib/programmes";
import { OnboardingFlow, type StoredAnswers } from "./onboarding-flow";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Onboarding") };
}

export default async function OnboardingPage() {
  const { supabase, user, profile } = await getSession();
  // Someone who came through an invite link goes back to it: the squad first, the questions later if they want.
  const invite = invitePath((await cookies()).get(INVITE_COOKIE)?.value);
  if (invite && !profile.onboarding_completed_at) redirect(invite);
  const { data: row, error } = await supabase.from("onboarding_answers").select("*").eq("user_id", user.id).maybeSingle();
  if (error) throw new Error((await getT())("Your onboarding answers could not be loaded."));

  const plan = planSchema.safeParse(row?.generated_plan);
  const offer = profile.onboarding_completed_at ? { programmes: [], steps: [] } : await getProgrammes().then((o) => ({ ...o, programmes: onOffer(o.programmes) }));

  return (
    <div data-glass>
      <div className="glass-field" aria-hidden />
      <OnboardingFlow
      initialAnswers={(row ?? {}) as StoredAnswers}
      initialPlan={plan.success ? plan.data : null}
      isRedo={Boolean(profile.onboarding_completed_at)}
      programmes={offer.programmes}
      programmeSteps={offer.steps}
      name={profile.display_name ?? ""}
      locale={(await getLocale()) === "pt" ? "pt" : "en"}
      />
    </div>
  );
}
