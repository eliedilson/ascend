import "server-only";

import { NextResponse } from "next/server";
import { getT } from "./i18n/server";
import { answersSchema, type Answers } from "./plan";
import { createClient } from "./supabase/server";

const COOLDOWN_MS = 5_000;

type Loaded =
  | { ok: false; response: NextResponse }
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      userId: string;
      answers: Answers;
      generatedPlan: unknown;
      spiritualPath: string | null;
    };

/** Shared guard for the onboarding AI routes: session, complete answers, and a short cooldown. */
export async function loadOnboardingContext(): Promise<Loaded> {
  const fail = (status: number, error: string) => ({ ok: false as const, response: NextResponse.json({ error }, { status }) });

  const t = await getT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail(401, t("Sign in to continue."));

  const [{ data: row, error }, { data: profile }] = await Promise.all([
    supabase.from("onboarding_answers").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("profiles").select("spiritual_path").eq("id", user.id).single(),
  ]);
  if (error) return fail(500, t("Your answers could not be loaded. Try again."));

  const answers = answersSchema.safeParse(row ?? {});
  if (!answers.success) return fail(400, t("Answer the first three questions before generating your plan."));

  if (row?.plan_generated_at && Date.now() - new Date(row.plan_generated_at).getTime() < COOLDOWN_MS) {
    return fail(429, t("Give ASCEND AI a few seconds before asking again."));
  }

  return {
    ok: true,
    supabase,
    userId: user.id,
    answers: answers.data,
    generatedPlan: row?.generated_plan ?? null,
    spiritualPath: profile?.spiritual_path ?? null,
  };
}
