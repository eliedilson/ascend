"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { addDays, todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import { quickChallenge } from "@/app/(app)/challenges/actions";
import { answersSchema, planChallengeSchema, planSchema } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const partialAnswers = answersSchema.partial().extend({ current_step: z.number().int().min(0).max(9) });

/** Saves answers as the user moves through the questions, so nothing is lost on reload. */
export async function saveAnswers(input: unknown): Promise<Result> {
  const t = await getT();
  const parsed = partialAnswers.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };

  const { error } = await supabase.from("onboarding_answers").upsert({ user_id: user.id, ...parsed.data });
  if (error) return { ok: false, error: t("Your answer could not be saved. Try again.") };
  return { ok: true };
}

const acceptInput = z.object({
  mission_statement: planSchema.shape.mission_statement,
  challenges: z.array(planChallengeSchema).min(1, "Keep at least one challenge to begin with.").max(5),
});
/** Beginning with a 30-day programme in place of the starter challenges. */
const acceptProgramme = z.object({
  mission_statement: planSchema.shape.mission_statement,
  programme: z.string().regex(/^[a-z0-9_]{3,40}$/),
});

/**
 * Accepts the reviewed plan: creates the challenges as active, then applies the
 * mission statement and (first time only) the starting pillar baseline.
 */
export async function acceptPlan(input: unknown): Promise<Result> {
  const t = await getT();
  const withProgramme = acceptProgramme.safeParse(input);
  const parsed = withProgramme.success
    ? ({ success: true, data: { mission_statement: withProgramme.data.mission_statement, challenges: [] } } as const)
    : acceptInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const programme = withProgramme.success ? withProgramme.data.programme : null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };

  // Starting scores come from the stored AI plan, not from the browser.
  const { data: answers, error: answersError } = await supabase
    .from("onboarding_answers")
    .select("generated_plan")
    .eq("user_id", user.id)
    .maybeSingle();
  const stored = planSchema.safeParse(answers?.generated_plan);
  if (answersError || !stored.success) {
    return { ok: false, error: t("Your plan could not be found. Generate it again.") };
  }

  const start = todayIso();
  if (programme) {
    // The programme's first week becomes the starting challenges.
    const { error: programmeError } = await supabase.rpc("start_programme", { p_programme: programme, p_pace: "steady", p_skip: [] });
    if (programmeError) return { ok: false, error: t("The programme could not be started. Try again.") };
    const { error: doneError } = await supabase.rpc("complete_onboarding", {
      p_mission_statement: parsed.data.mission_statement,
      p_starting_scores: stored.data.starting_scores,
    });
    if (doneError) {
      await supabase.rpc("leave_programme");
      return { ok: false, error: t("Your plan could not be saved. Try again.") };
    }
    await supabase.from("onboarding_answers").update({ generated_plan: null }).eq("user_id", user.id);
    revalidatePath("/", "layout");
    redirect("/dashboard?welcome=1");
  }
  const { data: created, error: challengeError } = await supabase
    .from("challenges")
    .insert(
      parsed.data.challenges.map((c) => ({
        creator_id: user.id,
        title: c.title,
        description: c.description,
        pillars: c.pillars,
        difficulty: c.difficulty,
        cadence: c.cadence,
        target_value: c.target_value,
        unit: c.unit,
        duration_days: c.duration_days,
        proof_type: c.proof_type,
        verification_level: c.verification_level,
        source: "ai",
      })),
    )
    .select("id");
  if (challengeError || !created || created.length !== parsed.data.challenges.length) {
    return { ok: false, error: t("Your challenges could not be created. Try again.") };
  }

  const undo = async () => {
    await supabase.from("challenges").delete().in("id", created.map((c) => c.id));
  };

  const { error: linkError } = await supabase.from("user_challenges").insert(
    created.map((row, i) => ({
      user_id: user.id,
      challenge_id: row.id,
      status: "active",
      goal_link: parsed.data.challenges[i].goal_link || null,
      start_date: start,
      deadline: addDays(start, parsed.data.challenges[i].duration_days),
    })),
  );
  if (linkError) {
    await undo();
    return { ok: false, error: t("Your challenges could not be started. Try again.") };
  }

  const { error: completeError } = await supabase.rpc("complete_onboarding", {
    p_mission_statement: parsed.data.mission_statement,
    p_starting_scores: stored.data.starting_scores,
  });
  if (completeError) {
    await undo();
    return { ok: false, error: t("Your plan could not be saved. Try again.") };
  }

  await supabase.from("onboarding_answers").update({ generated_plan: null }).eq("user_id", user.id);

  revalidatePath("/", "layout");
  redirect("/dashboard?welcome=1");
}

/**
 * The short way in: a name and one line. The line becomes a challenge that starts today
 * (read with plain rules, no AI), and the person lands on Mission Control. The plan
 * questions remain on offer there. If the challenge cannot be made, nothing is marked as started.
 */
export async function quickStart(name: unknown, text: unknown, pillar: unknown): Promise<Result> {
  const t = await getT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const clean = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
  if (clean.length < 2 || clean.length > 40) return { ok: false, error: t("Write your name, between 2 and 40 characters.") };

  const made = await quickChallenge(text, pillar);
  if (!made.ok) return { ok: false, error: made.error };
  const { error } = await supabase.rpc("quick_start", { p_name: clean });
  if (error) {
    // Not started after all: the challenge goes too, so a second try does not leave two.
    const { data: row } = await supabase.from("user_challenges").select("challenge_id").eq("id", made.id).maybeSingle();
    if (row) await supabase.from("challenges").delete().eq("id", row.challenge_id);
    return { ok: false, error: error.code === "P0001" ? t("Write your name, between 2 and 40 characters.") : t("That could not be saved. Try again.") };
  }
  revalidatePath("/", "layout");
  redirect("/dashboard");
}
