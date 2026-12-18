"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { INVITES_NOT_READY } from "@/lib/invite-data";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };
type Translate = Awaited<ReturnType<typeof getT>>;

const answers = z.enum(["join", "later", "decline"]);
const sources = z.enum(["anyone", "following", "no_one"]);

/** The database's own sentence when one of its rules stopped the action, otherwise the fallback. */
function sentence(t: Translate, error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === "P0001" && error.message) {
    const text = error.message.trim();
    return t(text.charAt(0).toUpperCase() + text.slice(1) + ".");
  }
  // The squad invites database file has not been run on this site yet.
  if (INVITES_NOT_READY.includes(error.code ?? "")) return t("Squad invites are not available yet.");
  return fallback;
}

/** Runs one database function for the signed-in person. Null means it went through. */
async function run(t: Translate, fn: string, args: Record<string, unknown>, fallback: string): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return t("Your session has expired. Sign in again.");
    const { error } = await supabase.rpc(fn, args);
    return error ? sentence(t, error, fallback) : null;
  } catch {
    return fallback;
  }
}

/**
 * The invited person's answer: join, not now, or decline (optionally asking not to be
 * invited by this person again). Nobody is told about "not now" or "decline". Whatever
 * the answer, the person goes back to the squad page.
 */
export async function answerInvite(input: { id: string; answer: string; mute?: boolean }): Promise<Result> {
  const t = await getT();
  const failed = t("Your answer could not be saved. Try again.");
  const id = z.uuid().safeParse(input?.id);
  const answer = answers.safeParse(input?.answer);
  if (!id.success || !answer.success) return { ok: false, error: failed };
  const error = await run(
    t,
    "respond_squad_invite",
    { p_invite: id.data, p_answer: answer.data, p_mute: answer.data === "decline" && input.mute === true },
    failed,
  );
  if (error) return { ok: false, error };
  revalidatePath("/squad");
  revalidatePath(`/squad/invites/${id.data}`);
  revalidatePath("/dashboard");
  if (answer.data === "decline" && input.mute === true) revalidatePath("/profile");
  redirect("/squad");
}

/** Ends the welcome shown after joining through an invite; with a challenge, shares that one with the squad. */
export async function finishWelcome(challengeId: string | null): Promise<Result> {
  const t = await getT();
  const failed = challengeId ? t("Your challenge could not be shared. Try again.") : t("Something went wrong. Try again.");
  if (challengeId !== null && !z.uuid().safeParse(challengeId).success) return { ok: false, error: failed };
  const error = await run(t, "finish_squad_welcome", { p_user_challenge: challengeId }, failed);
  if (error) return { ok: false, error };
  revalidatePath("/squad");
  if (challengeId) {
    revalidatePath("/challenges");
    revalidatePath("/dashboard");
  }
  return { ok: true };
}

/** Who may invite this person to a squad: anyone, only people they follow, or no one. */
export async function setInvitesFrom(from: string): Promise<Result> {
  const t = await getT();
  const failed = t("Your choice could not be saved. Try again.");
  const parsed = sources.safeParse(from);
  if (!parsed.success) return { ok: false, error: failed };
  const error = await run(t, "set_invites_from", { p_from: parsed.data }, failed);
  if (error) return { ok: false, error };
  // No refresh here: it would redraw the card and wipe the "Saved." the person is waiting for.
  return { ok: true };
}

/** Lets someone this person had asked not to be invited by invite them again. */
export async function allowInvitesFrom(userId: string): Promise<Result> {
  const t = await getT();
  const failed = t("Your choice could not be saved. Try again.");
  if (!z.uuid().safeParse(userId).success) return { ok: false, error: failed };
  const error = await run(t, "allow_invites_from", { p_user: userId }, failed);
  if (error) return { ok: false, error };
  revalidatePath("/profile");
  return { ok: true };
}
