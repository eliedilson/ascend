"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  challengeFormSchema,
  logSchema,
  proofSchema,
  type CompletionResult,
} from "@/lib/challenge-schema";
import { addDays, todayIso } from "@/lib/dates";
import { getLocale, getT } from "@/lib/i18n/server";
import { isPillar } from "@/lib/pillars";
import { parseQuickChallenge } from "@/lib/quick-challenge";
import { planChallengeSchema } from "@/lib/plan";
import { RECORD_LABEL, freshRecords, recordUnit, type PersonalRecord } from "@/lib/records";
import { createClient } from "@/lib/supabase/server";

type Ok<T = object> = { ok: true } & T;
type Fail = { ok: false; error: string };
export type ActionResult<T = object> = Ok<T> | Fail;

const uuid = z.uuid();

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

const EXPIRED = "Your session has expired. Sign in again.";

/** Database rules raise readable messages (errcode P0001); pass those through, hide the rest. */
function dbMessage(error: { code?: string; message: string }, fallback: string): string {
  if (error.code === "P0001") {
    const text = error.message.trim();
    return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
  }
  return fallback;
}

function refresh(id?: string) {
  revalidatePath("/challenges");
  revalidatePath("/dashboard");
  revalidatePath("/journey");
  if (id) revalidatePath(`/challenges/${id}`);
}

// ───────────────────────────── Create / edit ─────────────────────────────

export async function createChallenge(input: unknown, startNow: boolean): Promise<ActionResult<{ id: string }>> {
  const t = await getT();
  const parsed = challengeFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { visibility, goal_link, tag, ...definition } = parsed.data;
  const { data: challenge, error } = await supabase
    .from("challenges")
    .insert({ ...definition, tag: tag === "auto" ? null : tag, creator_id: user.id, source: "user" })
    .select("id")
    .single();
  if (error || !challenge) return { ok: false, error: t("The challenge could not be created. Try again.") };

  const start = todayIso();
  const { data: row, error: linkError } = await supabase
    .from("user_challenges")
    .insert({
      user_id: user.id,
      challenge_id: challenge.id,
      visibility,
      goal_link: goal_link || null,
      status: startNow ? "active" : "draft",
      start_date: startNow ? start : null,
      deadline: startNow ? addDays(start, definition.duration_days) : null,
    })
    .select("id")
    .single();
  if (linkError || !row) {
    await supabase.from("challenges").delete().eq("id", challenge.id);
    return { ok: false, error: t("The challenge could not be created. Try again.") };
  }

  refresh();
  return { ok: true, id: row.id };
}

export async function updateChallenge(userChallengeId: string, input: unknown): Promise<ActionResult> {
  const t = await getT();
  const parsed = challengeFormSchema.safeParse(input);
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { data: row } = await supabase
    .from("user_challenges")
    .select("id, status, challenge_id")
    .eq("id", userChallengeId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!row) return { ok: false, error: t("That challenge was not found.") };

  const { visibility, goal_link, tag, ...definition } = parsed.data;

  if (row.status === "draft") {
    // The form showed a library challenge in the person's language. Text they left as it was is kept
    // as the library wrote it, so it still reads in the other language for whoever switches.
    const { data: stored } = await supabase.from("challenges").select("title, description, unit, source").eq("id", row.challenge_id).maybeSingle();
    if (stored?.source === "template") {
      for (const field of ["title", "description", "unit"] as const) if (definition[field] === t(stored[field]).trim()) definition[field] = stored[field];
    }
    const { error } = await supabase.from("challenges").update({ ...definition, tag: tag === "auto" ? null : tag }).eq("id", row.challenge_id);
    if (error) return { ok: false, error: t(dbMessage(error, "The challenge could not be saved. Try again.")) };
  } else if (row.status !== "active") {
    return { ok: false, error: t("A finished challenge can no longer be edited.") };
  }

  // Visibility and the goal link stay editable while a challenge is running.
  const { error: linkError } = await supabase
    .from("user_challenges")
    .update({ visibility, goal_link: goal_link || null })
    .eq("id", row.id);
  if (linkError) return { ok: false, error: t("The challenge could not be saved. Try again.") };

  refresh(row.id);
  return { ok: true };
}

/** Copies a library template into the user's drafts. The database checks the level a special mission needs. */
export async function useTemplate(templateId: string): Promise<ActionResult<{ id: string }>> {
  return copyTemplate(templateId);
}

async function copyTemplate(templateId: string): Promise<ActionResult<{ id: string }>> {
  const t = await getT();
  if (!uuid.safeParse(templateId).success) return { ok: false, error: t("That template was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { data, error } = await supabase.rpc("use_template", { p_template: templateId });
  // The level is part of the database's sentence, so it is taken out before the sentence is translated.
  const level = error?.code === "P0001" ? /^this special mission unlocks at level (\d+)\.?$/i.exec(error.message.trim()) : null;
  if (level) return { ok: false, error: t("This special mission unlocks at level {n}.", { n: level[1] }) };
  if (error || !data) return { ok: false, error: error ? t(dbMessage(error, "The template could not be added. Try again.")) : t("The template could not be added. Try again.") };
  refresh();
  return { ok: true, id: data as string };
}

/** One tap: copies a library template and starts it today. If starting fails, it stays in the drafts. */
export async function startTemplate(templateId: string): Promise<ActionResult<{ id: string; started: boolean }>> {
  const added = await copyTemplate(templateId);
  if (!added.ok) return added;
  const started = await startChallenge(added.id);
  return { ok: true, id: added.id, started: started.ok };
}

/** Publishes one of the person's own challenges to their squad's library. */
export async function publishTemplate(userChallengeId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("publish_template", { p_user_challenge_id: userChallengeId });
  if (error) return { ok: false, error: t(dbMessage(error, "The challenge could not be published. Try again.")) };
  refresh(userChallengeId);
  return { ok: true };
}

export async function unpublishTemplate(templateId: string, userChallengeId?: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(templateId).success) return { ok: false, error: t("That template was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("unpublish_template", { p_template: templateId });
  if (error) return { ok: false, error: t(dbMessage(error, "The template could not be removed. Try again.")) };
  refresh(userChallengeId);
  return { ok: true };
}

const draftsInput = z.object({
  challenges: z.array(planChallengeSchema).min(1).max(8),
  chained: z.boolean(),
});

/**
 * Saves accepted AI suggestions as drafts. For a mission the challenges are chained:
 * each one unlocks only after the one before it is verified.
 */
export async function saveSuggestionsAsDrafts(input: unknown): Promise<ActionResult<{ ids: string[] }>> {
  const t = await getT();
  const parsed = draftsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const createdChallenges: string[] = [];
  const ids: string[] = [];
  const undo = async () => {
    if (createdChallenges.length) await supabase.from("challenges").delete().in("id", createdChallenges);
  };

  let parent: string | null = null;
  for (const c of parsed.data.challenges) {
    const { goal_link, ...definition } = c;
    const { data: challenge, error }: { data: { id: string } | null; error: unknown } = await supabase
      .from("challenges")
      .insert({ ...definition, tag: definition.tag ?? null, creator_id: user.id, source: "ai", parent_challenge_id: parsed.data.chained ? parent : null })
      .select("id")
      .single();
    if (error || !challenge) {
      await undo();
      return { ok: false, error: t("The suggestions could not be saved. Try again.") };
    }
    createdChallenges.push(challenge.id);
    parent = challenge.id;

    const { data: row, error: linkError } = await supabase
      .from("user_challenges")
      .insert({ user_id: user.id, challenge_id: challenge.id, status: "draft", goal_link: goal_link || null })
      .select("id")
      .single();
    if (linkError || !row) {
      await undo();
      return { ok: false, error: t("The suggestions could not be saved. Try again.") };
    }
    ids.push(row.id);
  }

  refresh();
  return { ok: true, ids };
}

/**
 * One tap on the suggestions: saves them and starts them today. Tapping is the approval. A
 * chained mission starts its first step only; the rest unlock as each one is verified.
 */
export async function startSuggestions(input: unknown): Promise<ActionResult<{ ids: string[]; started: number }>> {
  const parsed = draftsInput.safeParse(input);
  const saved = await saveSuggestionsAsDrafts(input);
  if (!saved.ok) return saved;
  const toStart = parsed.success && parsed.data.chained ? saved.ids.slice(0, 1) : saved.ids;
  let started = 0;
  for (const id of toStart) if ((await startChallenge(id)).ok) started++;
  return { ok: true, ids: saved.ids, started };
}

/**
 * One line, one tap: reads the sentence with plain rules (no AI), fills in the rest with the
 * form's own defaults, and starts the challenge today. The pillar is the one the page showed.
 */
export async function quickChallenge(text: unknown, pillar: unknown): Promise<ActionResult<{ id: string }>> {
  const t = await getT();
  const parsed = typeof text === "string" ? parseQuickChallenge(text, (await getLocale()) === "pt" ? "pt" : "en") : null;
  if (!parsed) return { ok: false, error: t("Say what you want to do in a few words.") };
  const { pillar: guessed, ...definition } = parsed;
  return createChallenge(
    { ...definition, description: "", pillars: [isPillar(pillar) ? pillar : guessed], difficulty: 2, proof_type: "reflection", verification_level: "self", visibility: "private", goal_link: "", tag: "auto" },
    true,
  );
}

// ───────────────────────────── Lifecycle ─────────────────────────────

export async function startChallenge(userChallengeId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { data: row } = await supabase
    .from("user_challenges")
    .select("id, status, challenge:challenges!inner(duration_days)")
    .eq("id", userChallengeId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!row || row.status !== "draft") return { ok: false, error: t("Only a draft can be started.") };

  const duration = (row.challenge as unknown as { duration_days: number }).duration_days;
  const start = todayIso();
  const { error } = await supabase
    .from("user_challenges")
    .update({ status: "active", start_date: start, deadline: addDays(start, duration) })
    .eq("id", row.id);
  if (error) return { ok: false, error: t(dbMessage(error, "The challenge could not be started. Try again.")) };

  refresh(row.id);
  return { ok: true };
}

export async function abandonChallenge(userChallengeId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { data, error } = await supabase
    .from("user_challenges")
    .update({ status: "abandoned" })
    .eq("id", userChallengeId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .select("id");
  if (error || !data?.length) return { ok: false, error: t("Only an active challenge can be abandoned.") };
  refresh(userChallengeId);
  return { ok: true };
}

export async function deleteDraft(userChallengeId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { data: row } = await supabase
    .from("user_challenges")
    .select("id, status, challenge_id")
    .eq("id", userChallengeId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!row || row.status !== "draft") return { ok: false, error: t("Only a draft can be deleted.") };

  // Deleting the definition removes the draft with it; later links in a chain simply unlock.
  const { error } = await supabase.from("challenges").delete().eq("id", row.challenge_id);
  if (error) return { ok: false, error: t("The draft could not be deleted. Try again.") };
  refresh();
  return { ok: true };
}

export async function completeChallenge(userChallengeId: string): Promise<ActionResult<{ result: CompletionResult }>> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { data, error } = await supabase.rpc("complete_challenge", { p_user_challenge_id: userChallengeId });
  if (error) return { ok: false, error: t(dbMessage(error, "The challenge could not be completed. Try again.")) };

  refresh(userChallengeId);
  revalidatePath("/", "layout");
  // Personal records this verification set. Left out quietly if that part of the database is not there.
  const mine = await supabase.rpc("my_records");
  const records =
    mine.error || !Array.isArray(mine.data)
      ? []
      : freshRecords(mine.data as PersonalRecord[]).map((r) => ({ label: t(RECORD_LABEL[r.key].label), text: `${t.num(r.value)} ${recordUnit(r.key, r.value, t)}` }));
  return { ok: true, result: { ...(data as CompletionResult), records } };
}

export async function requestPeerVerification(userChallengeId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("request_peer_verification", { p_user_challenge_id: userChallengeId });
  if (error) return { ok: false, error: t(dbMessage(error, "The request could not be sent. Try again.")) };
  refresh(userChallengeId);
  revalidatePath("/squad");
  return { ok: true };
}

export async function failChallenge(userChallengeId: string, note: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("fail_challenge", {
    p_user_challenge_id: userChallengeId,
    p_note: note.slice(0, 1000),
  });
  if (error) return { ok: false, error: t(dbMessage(error, "The challenge could not be updated. Try again.")) };
  refresh(userChallengeId);
  return { ok: true };
}

export async function extendChallenge(userChallengeId: string, newDeadline: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDeadline)) return { ok: false, error: t("Pick a new deadline.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("extend_challenge", {
    p_user_challenge_id: userChallengeId,
    p_new_deadline: newDeadline,
  });
  if (error) return { ok: false, error: t(dbMessage(error, "The deadline could not be extended. Try again.")) };
  refresh(userChallengeId);
  return { ok: true };
}

// ───────────────────────────── Progress ─────────────────────────────

export async function logProgress(userChallengeId: string, input: unknown): Promise<ActionResult> {
  const t = await getT();
  const parsed = logSchema.safeParse(input);
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  if (parsed.data.logged_on > addDays(todayIso(), 1)) return { ok: false, error: t("Progress can’t be logged for a future date.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const { error } = await supabase.from("progress_logs").insert({
    user_challenge_id: userChallengeId,
    user_id: user.id,
    amount: parsed.data.amount,
    note: parsed.data.note || null,
    logged_on: parsed.data.logged_on,
  });
  if (error) return { ok: false, error: t("Progress can only be logged on an active challenge.") };
  refresh(userChallengeId);
  return { ok: true };
}

export async function deleteLog(userChallengeId: string, logId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(logId).success) return { ok: false, error: t("That entry was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { data, error } = await supabase.from("progress_logs").delete().eq("id", logId).eq("user_id", user.id).select("id");
  if (error || !data?.length) return { ok: false, error: t("That entry could not be removed.") };
  refresh(userChallengeId);
  return { ok: true };
}

// ───────────────────────────── Proof ─────────────────────────────

export async function addProof(userChallengeId: string, input: unknown): Promise<ActionResult> {
  const t = await getT();
  const parsed = proofSchema.safeParse(input);
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };

  const p = parsed.data;
  if ("file_path" in p && !p.file_path.startsWith(`${user.id}/${userChallengeId}/`)) {
    return { ok: false, error: t("That file could not be used.") };
  }

  const { error } = await supabase.from("proofs").insert({
    user_challenge_id: userChallengeId,
    user_id: user.id,
    kind: p.kind,
    body: ("body" in p && p.body) || null,
    lessons: "lessons" in p ? p.lessons : null,
    link_url: "link_url" in p ? p.link_url : null,
    file_path: "file_path" in p ? p.file_path : null,
    file_name: "file_name" in p ? p.file_name : null,
  });
  if (error) {
    // Before the voice database file is run, the database does not know this kind of proof yet.
    if (p.kind === "voice" && error.code === "22P02") return { ok: false, error: t("Voice notes are not available yet. Use a photo or write it down for now.") };
    return { ok: false, error: t("Proof can only be added to an active challenge.") };
  }
  refresh(userChallengeId);
  return { ok: true };
}

export async function deleteProof(userChallengeId: string, proofId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(proofId).success) return { ok: false, error: t("That proof was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { data, error } = await supabase
    .from("proofs")
    .delete()
    .eq("id", proofId)
    .eq("user_id", user.id)
    .select("file_path");
  if (error || !data?.length) return { ok: false, error: t("That proof could not be removed.") };
  const path = data[0].file_path as string | null;
  if (path) await supabase.storage.from("proofs").remove([path]);
  refresh(userChallengeId);
  return { ok: true };
}

/** A short-lived link to a private proof file. */
export async function proofFileUrl(proofId: string): Promise<ActionResult<{ url: string }>> {
  const t = await getT();
  if (!uuid.safeParse(proofId).success) return { ok: false, error: t("That proof was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { data: proof } = await supabase.from("proofs").select("file_path").eq("id", proofId).eq("user_id", user.id).maybeSingle();
  if (!proof?.file_path) return { ok: false, error: t("That proof has no file.") };
  const { data, error } = await supabase.storage.from("proofs").createSignedUrl(proof.file_path, 300);
  if (error || !data) return { ok: false, error: t("The file could not be opened. Try again.") };
  return { ok: true, url: data.signedUrl };
}

/** Grades a book quiz. Four of five correct creates the proof; the answer key is revealed only after grading. */
export async function submitQuiz(
  userChallengeId: string,
  attemptId: string,
  answers: number[],
): Promise<ActionResult<{ score: number; passed: boolean; answers: number[] }>> {
  const t = await getT();
  if (!uuid.safeParse(attemptId).success || !z.array(z.number().int().min(0).max(3)).length(5).safeParse(answers).success) {
    return { ok: false, error: t("Answer all five questions.") };
  }
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { data, error } = await supabase.rpc("submit_quiz", { p_attempt: attemptId, p_answers: answers });
  if (error || !data) return { ok: false, error: error ? t(dbMessage(error, "The quiz could not be graded. Try again.")) : t("The quiz could not be graded. Try again.") };
  refresh(userChallengeId);
  return { ok: true, ...(data as { score: number; passed: boolean; answers: number[] }) };
}

const recallInput = z.object({
  book: z.string().trim().min(2, "Enter the book’s title.").max(200),
  answers: z.array(z.string().trim().min(60, "Write at least 60 characters for each answer.").max(800, "Keep each answer under 800 characters.")).length(5, "Answer all five questions."),
});

/** The built-in recall quiz, used when ASCEND AI cannot write a quiz. Five written answers become the proof. */
export async function submitRecallQuiz(userChallengeId: string, input: unknown): Promise<ActionResult> {
  const t = await getT();
  const parsed = recallInput.safeParse(input);
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("submit_recall_quiz", { p_user_challenge_id: userChallengeId, p_book: parsed.data.book, p_answers: parsed.data.answers });
  // The answer's number is part of the database's sentence, so it is taken out before the sentence is translated.
  const short = error?.code === "P0001" ? /^answer (\d+) needs at least (60 characters|ten words)\.?$/i.exec(error.message.trim()) : null;
  if (short) return { ok: false, error: short[2].toLowerCase() === "ten words" ? t("Answer {n} needs at least ten words.", { n: short[1] }) : t("Answer {n} needs at least 60 characters.", { n: short[1] }) };
  if (error) return { ok: false, error: t(dbMessage(error, "Your answers could not be saved. Try again.")) };
  refresh(userChallengeId);
  return { ok: true };
}

/** A link that lets someone else take a copy of this challenge. Before its database file is run, it says so. */
export async function createChallengeInvite(userChallengeId: string): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { data, error } = await supabase.rpc("create_challenge_invite", { p_user_challenge_id: userChallengeId });
  if (error || typeof data !== "string") return { ok: false, error: t(error ? dbMessage(error, "The link could not be made. Try again.") : "The link could not be made. Try again.") };
  return { ok: true, token: data };
}

export async function removeChallengeInvite(userChallengeId: string): Promise<ActionResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("remove_challenge_invite", { p_user_challenge_id: userChallengeId });
  if (error) return { ok: false, error: t("The link could not be removed. Try again.") };
  return { ok: true };
}
