"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MILESTONE_PERCENTS, dreamFormSchema, roadmapSchema } from "@/lib/dreams";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };
export type ActionResult<T = object> = ({ ok: true } & T) | Fail;

const uuid = z.uuid();
const EXPIRED = "Your session has expired. Sign in again.";
const NOT_FOUND = "That dream was not found.";

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** Database rules raise readable messages (errcode P0001); pass those through, hide the rest. */
function dbMessage(error: { code?: string; message: string }, fallback: string): string {
  if (error.code === "P0001") {
    const text = error.message.trim();
    return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
  }
  return fallback;
}

function refresh(id?: string) {
  revalidatePath("/dreams");
  revalidatePath("/dashboard");
  revalidatePath("/profile");
  revalidatePath("/squad");
  if (id) revalidatePath(`/dreams/${id}`);
}

// ───────────────────────────── Dreams ─────────────────────────────

export async function createDream(input: unknown): Promise<ActionResult<{ id: string }>> {
  const t = await getT();
  const parsed = dreamFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { data, error } = await supabase.from("dreams").insert({ ...parsed.data, user_id: user.id }).select("id").single();
  if (error || !data) return { ok: false, error: t("The dream could not be saved. Try again.") };
  refresh();
  return { ok: true, id: data.id };
}

export async function updateDream(id: string, input: unknown): Promise<ActionResult> {
  const t = await getT();
  const parsed = dreamFormSchema.safeParse(input);
  if (!uuid.safeParse(id).success) return { ok: false, error: t(NOT_FOUND) };
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { data, error } = await supabase.from("dreams").update(parsed.data).eq("id", id).eq("user_id", user.id).select("id");
  if (error) return { ok: false, error: t("The dream could not be saved. Try again.") };
  if (!data?.length) return { ok: false, error: t(NOT_FOUND) };
  refresh(id);
  return { ok: true };
}

const savingsSchema = dreamFormSchema.pick({ saved_amount: true, monthly_saving: true });

export async function updateSavings(id: string, input: unknown): Promise<ActionResult> {
  const t = await getT();
  const parsed = savingsSchema.safeParse(input);
  if (!uuid.safeParse(id).success) return { ok: false, error: t(NOT_FOUND) };
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { data, error } = await supabase.from("dreams").update(parsed.data).eq("id", id).eq("user_id", user.id).select("id");
  if (error) return { ok: false, error: t("Your savings could not be updated. Try again.") };
  if (!data?.length) return { ok: false, error: t(NOT_FOUND) };
  refresh(id);
  return { ok: true };
}

export async function deleteDream(id: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return { ok: false, error: t(NOT_FOUND) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { data, error } = await supabase.from("dreams").delete().eq("id", id).eq("user_id", user.id).select("vision_image_path");
  if (error) return { ok: false, error: t("The dream could not be deleted. Try again.") };
  if (!data?.length) return { ok: false, error: t(NOT_FOUND) };
  const path = data[0].vision_image_path;
  if (path) await supabase.storage.from("dreams").remove([path]);
  refresh();
  return { ok: true };
}

export async function setDreamArchived(id: string, archived: boolean): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return { ok: false, error: t(NOT_FOUND) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("set_dream_archived", { p_dream: id, p_archived: archived });
  if (error) return { ok: false, error: t(dbMessage(error, "The dream could not be updated. Try again.")) };
  refresh(id);
  return { ok: true };
}

/** Records an uploaded vision image. The file must sit in the caller's own folder for this dream. */
export async function setVisionImage(id: string, path: string | null): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return { ok: false, error: t(NOT_FOUND) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  if (path !== null && !new RegExp(`^${user.id}/${id}/\\d+\\.(jpg|png|webp)$`).test(path)) {
    return { ok: false, error: t("That image could not be used.") };
  }

  const { data: current } = await supabase.from("dreams").select("vision_image_path").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!current) return { ok: false, error: t(NOT_FOUND) };
  const { error } = await supabase.from("dreams").update({ vision_image_path: path }).eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, error: t("The image could not be saved. Try again.") };
  if (current.vision_image_path && current.vision_image_path !== path) {
    await supabase.storage.from("dreams").remove([current.vision_image_path]);
  }
  refresh(id);
  return { ok: true };
}

// ───────────────────────────── Milestones ─────────────────────────────

export async function setMilestoneDone(dreamId: string, milestoneId: string, done: boolean): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(milestoneId).success) return { ok: false, error: t("That milestone was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("set_milestone_done", { p_milestone: milestoneId, p_done: done });
  if (error) return { ok: false, error: t(dbMessage(error, "The milestone could not be updated. Try again.")) };
  refresh(dreamId);
  return { ok: true };
}

const milestoneText = z.object({
  title: z.string().trim().min(3, "Give the milestone a title.").max(160),
  description: z.string().trim().max(1000),
});

export async function updateMilestone(dreamId: string, milestoneId: string, input: unknown): Promise<ActionResult> {
  const t = await getT();
  const parsed = milestoneText.safeParse(input);
  if (!uuid.safeParse(milestoneId).success) return { ok: false, error: t("That milestone was not found.") };
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { data, error } = await supabase.from("dream_milestones").update(parsed.data).eq("id", milestoneId).eq("user_id", user.id).select("id");
  if (error || !data?.length) return { ok: false, error: t("The milestone could not be saved. Try again.") };
  refresh(dreamId);
  return { ok: true };
}

/**
 * Turns one of the roadmap's suggested challenges into a draft linked to its milestone.
 * The suggestion is read from the stored roadmap, never from the browser.
 */
export async function addSuggestedChallenge(dreamId: string, percent: number, index: number): Promise<ActionResult<{ id: string }>> {
  const t = await getT();
  if (!uuid.safeParse(dreamId).success) return { ok: false, error: t(NOT_FOUND) };
  if (!(MILESTONE_PERCENTS as readonly number[]).includes(percent) || !Number.isInteger(index) || index < 0) {
    return { ok: false, error: t("That suggestion was not found.") };
  }
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const [{ data: dream }, { data: milestone }] = await Promise.all([
    supabase.from("dreams").select("roadmap").eq("id", dreamId).eq("user_id", user.id).maybeSingle(),
    supabase.from("dream_milestones").select("id").eq("dream_id", dreamId).eq("user_id", user.id).eq("percent", percent).maybeSingle(),
  ]);
  const roadmap = roadmapSchema.safeParse(dream?.roadmap);
  const suggestion = roadmap.success ? roadmap.data.milestones.find((m) => m.percent === percent)?.challenges[index] : undefined;
  if (!milestone || !suggestion) return { ok: false, error: t("That suggestion was not found.") };

  const { goal_link, ...definition } = suggestion;
  const { data: challenge, error } = await supabase.from("challenges").insert({ ...definition, creator_id: user.id, source: "ai" }).select("id").single();
  if (error || !challenge) return { ok: false, error: t("The challenge could not be created. Try again.") };

  const { data: row, error: rowError } = await supabase
    .from("user_challenges")
    .insert({ user_id: user.id, challenge_id: challenge.id, status: "draft", goal_link: goal_link || null })
    .select("id")
    .single();
  const { error: linkError } = row
    ? await supabase.from("dream_milestone_challenges").insert({ milestone_id: milestone.id, user_challenge_id: row.id, user_id: user.id })
    : { error: rowError };
  if (!row || linkError) {
    await supabase.from("challenges").delete().eq("id", challenge.id);
    return { ok: false, error: t("The challenge could not be created. Try again.") };
  }

  refresh(dreamId);
  revalidatePath("/challenges");
  return { ok: true, id: row.id };
}

export async function linkChallenge(dreamId: string, milestoneId: string, userChallengeId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(milestoneId).success || !uuid.safeParse(userChallengeId).success) return { ok: false, error: t("Choose a challenge to link.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.from("dream_milestone_challenges").insert({ milestone_id: milestoneId, user_challenge_id: userChallengeId, user_id: user.id });
  if (error) return { ok: false, error: error.code === "23505" ? t("That challenge is already linked to this milestone.") : t("The challenge could not be linked. Try again.") };
  refresh(dreamId);
  return { ok: true };
}

export async function unlinkChallenge(dreamId: string, milestoneId: string, userChallengeId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(milestoneId).success || !uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That link was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.from("dream_milestone_challenges").delete().eq("milestone_id", milestoneId).eq("user_challenge_id", userChallengeId).eq("user_id", user.id);
  if (error) return { ok: false, error: t("The challenge could not be unlinked. Try again.") };
  refresh(dreamId);
  return { ok: true };
}
