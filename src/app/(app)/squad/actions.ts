"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { PILLARS } from "@/lib/pillars";
import { createClient } from "@/lib/supabase/server";

type Ok<T = object> = { ok: true } & T;
type Fail = { ok: false; error: string };
export type SquadResult<T = object> = Ok<T> | Fail;

const uuid = z.uuid();
const expired = (t: T): Fail => ({ ok: false, error: t("Your session has expired. Sign in again.") });
const notFound = (t: T): Fail => ({ ok: false, error: t("That was not found.") });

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

function refresh() {
  revalidatePath("/squad");
  revalidatePath("/dashboard");
}

/** Runs a database function and maps its outcome to an action result. `fallback` is already in the person's language. */
async function call(t: T, fn: string, args: Record<string, unknown>, fallback: string): Promise<SquadResult<{ data: unknown }>> {
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: error.code === "P0001" ? t(dbMessage(error, fallback)) : fallback };
  refresh();
  return { ok: true, data };
}

// ───────────────────────────── Squad ─────────────────────────────

const squadInput = z.object({
  name: z.string().trim().min(3, "Give your squad a name of at least 3 characters.").max(40),
  description: z.string().trim().max(300),
});

export async function createSquad(input: unknown): Promise<SquadResult> {
  const t = await getT();
  const parsed = squadInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  return call(t, "create_squad", { p_name: parsed.data.name, p_description: parsed.data.description }, t("The squad could not be created. Try again."));
}

export async function updateSquad(input: unknown): Promise<SquadResult> {
  const t = await getT();
  const parsed = squadInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data: squadId } = await supabase.rpc("my_squad_id");
  const { data, error } = await supabase.from("squads").update(parsed.data).eq("id", squadId).select("id");
  if (error || !data?.length) return { ok: false, error: t("Only a squad admin can change these details.") };
  refresh();
  return { ok: true };
}

/** Accepts a bare code or a full invite link. */
export async function joinSquad(codeOrLink: string): Promise<SquadResult> {
  const t = await getT();
  const code = codeOrLink.trim().split("/").pop()?.split("?")[0] ?? "";
  if (!/^[a-f0-9]{16}$/i.test(code)) return { ok: false, error: t("That invite link or code doesn’t look right.") };
  return call(t, "join_squad", { p_code: code.toLowerCase() }, t("You could not join this squad. Try again."));
}

export async function leaveSquad(): Promise<SquadResult> {
  const t = await getT();
  return call(t, "leave_squad", {}, t("You could not leave the squad. Try again."));
}

export async function removeMember(userId: string): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(userId).success) return notFound(t);
  return call(t, "remove_member", { p_user: userId }, t("That member could not be removed."));
}

export async function setMemberRole(userId: string, role: "admin" | "member"): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(userId).success) return notFound(t);
  return call(t, "set_member_role", { p_user: userId, p_role: role }, t("The role could not be changed."));
}

export async function rotateInvite(): Promise<SquadResult> {
  const t = await getT();
  return call(t, "rotate_invite", {}, t("The invite link could not be replaced."));
}

// ───────────────────────────── Feed ─────────────────────────────

export async function createPost(body: string): Promise<SquadResult> {
  const t = await getT();
  const text = body.trim();
  if (!text) return { ok: false, error: t("Write something first.") };
  if (text.length > 2000) return { ok: false, error: t("Keep posts under 2,000 characters.") };
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data: squadId } = await supabase.rpc("my_squad_id");
  const { error } = await supabase.from("posts").insert({ squad_id: squadId, author_id: user.id, body: text });
  if (error) return { ok: false, error: t("Your post could not be shared. Try again.") };
  refresh();
  return { ok: true };
}

async function removeRow(t: T, table: "posts" | "comments" | "messages", id: string, failure: string): Promise<SquadResult> {
  if (!uuid.safeParse(id).success) return notFound(t);
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data, error } = await supabase.from(table).delete().eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: failure };
  refresh();
  return { ok: true };
}

export async function deletePost(id: string) {
  const t = await getT();
  return removeRow(t, "posts", id, t("Only the author or a squad admin can delete this post."));
}
export async function deleteComment(id: string) {
  const t = await getT();
  return removeRow(t, "comments", id, t("Only the author or a squad admin can delete this comment."));
}
export async function deleteMessage(id: string) {
  const t = await getT();
  return removeRow(t, "messages", id, t("Only the author or a squad admin can delete this message."));
}

export async function addComment(postId: string, body: string): Promise<SquadResult> {
  const t = await getT();
  const text = body.trim();
  if (!uuid.safeParse(postId).success) return notFound(t);
  if (!text) return { ok: false, error: t("Write a comment first.") };
  if (text.length > 1000) return { ok: false, error: t("Keep comments under 1,000 characters.") };
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { error } = await supabase.from("comments").insert({ post_id: postId, author_id: user.id, body: text });
  if (error) return { ok: false, error: t("Your comment could not be added. Try again.") };
  refresh();
  return { ok: true };
}

export async function toggleRespect(postId: string, on: boolean): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(postId).success) return notFound(t);
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { error } = on
    ? await supabase.from("reactions").upsert({ post_id: postId, user_id: user.id }, { onConflict: "post_id,user_id", ignoreDuplicates: true })
    : await supabase.from("reactions").delete().eq("post_id", postId).eq("user_id", user.id);
  if (error) return { ok: false, error: t("That could not be saved. Try again.") };
  refresh();
  return { ok: true };
}

/** A cheer for a mate who logged today, or a nudge for one who has not. One tap, no text. */
export async function sendSignal(userId: string, kind: "cheer" | "nudge"): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(userId).success || (kind !== "cheer" && kind !== "nudge")) return notFound(t);
  const result = await call(t, "send_squad_signal", { p_user: userId, p_kind: kind }, t("That could not be sent. Try again."));
  return result.ok ? { ok: true } : result;
}

// ───────────────────────────── Chat ─────────────────────────────

export async function sendMessage(body: string): Promise<SquadResult<{ message: { id: string; author_id: string; body: string; created_at: string } }>> {
  const t = await getT();
  const text = body.trim();
  if (!text) return { ok: false, error: t("Write a message first.") };
  if (text.length > 2000) return { ok: false, error: t("Keep messages under 2,000 characters.") };
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data: squadId } = await supabase.rpc("my_squad_id");
  const { data, error } = await supabase.from("messages").insert({ squad_id: squadId, author_id: user.id, body: text }).select("id, author_id, body, created_at").single();
  if (error || !data) return { ok: false, error: t("Your message could not be sent. Try again.") };
  return { ok: true, message: data };
}

// ───────────────────────────── Missions ─────────────────────────────

const missionInput = z.object({
  title: z.string().trim().min(3, "Give the mission a title of at least 3 characters.").max(120),
  description: z.string().trim().max(1000),
  pillar: z.enum(PILLARS),
  target_value: z.number().positive("The target must be greater than zero.").max(1_000_000_000),
  unit: z.string().trim().min(1, "Add a unit, e.g. books.").max(40),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a deadline."),
});

export async function createMission(input: unknown): Promise<SquadResult> {
  const t = await getT();
  const parsed = missionInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  if (parsed.data.deadline < new Date().toISOString().slice(0, 10)) return { ok: false, error: t("Pick a deadline in the future.") };
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data: squadId } = await supabase.rpc("my_squad_id");
  const { error } = await supabase.from("squad_missions").insert({ ...parsed.data, squad_id: squadId, created_by: user.id });
  if (error) return { ok: false, error: t("The mission could not be created. Try again.") };
  refresh();
  return { ok: true };
}

export async function contribute(missionId: string, amount: number, note: string): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(missionId).success) return notFound(t);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) return { ok: false, error: t("Enter an amount greater than zero.") };
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { error } = await supabase.from("mission_contributions").insert({ mission_id: missionId, user_id: user.id, amount, note: note.trim().slice(0, 300) || null });
  if (error) return { ok: false, error: t("Contributions can only be added to an active mission.") };
  refresh();
  return { ok: true };
}

export async function deleteContribution(id: string): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return notFound(t);
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data, error } = await supabase.from("mission_contributions").delete().eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: t("That contribution can no longer be removed.") };
  refresh();
  return { ok: true };
}

export async function cancelMission(id: string): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return notFound(t);
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data, error } = await supabase.from("squad_missions").update({ status: "cancelled" }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: t("Only the person who started a mission, or an admin, can cancel it.") };
  refresh();
  return { ok: true };
}

// ───────────────────────────── Accountability partners ─────────────────────────────

export async function requestPartner(userId: string): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(userId).success) return notFound(t);
  return call(t, "request_partner", { p_user: userId }, t("The request could not be sent."));
}
export async function respondPartner(pairId: string, accept: boolean): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(pairId).success) return notFound(t);
  return call(t, "respond_partner", { p_pair: pairId, p_accept: accept }, t("That request could not be answered."));
}
export async function endPartnership(pairId: string): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(pairId).success) return notFound(t);
  return call(t, "end_partnership", { p_pair: pairId }, t("The partnership could not be ended."));
}
export async function checkIn(note: string): Promise<SquadResult> {
  const t = await getT();
  return call(t, "check_in", { p_note: note.trim().slice(0, 500) }, t("Your check-in could not be saved."));
}

// ───────────────────────────── Peer verification ─────────────────────────────

export async function reviewPeer(userChallengeId: string, approve: boolean, note: string): Promise<SquadResult<{ data: unknown }>> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return notFound(t);
  return call(t, "review_peer_verification", { p_user_challenge_id: userChallengeId, p_approve: approve, p_note: note.trim().slice(0, 500) }, t("Your review could not be saved."));
}

/** A short-lived link to a proof file the reviewer is allowed to open. */
export async function reviewProofUrl(userChallengeId: string, proofId: string): Promise<SquadResult<{ url: string }>> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success || !uuid.safeParse(proofId).success) return notFound(t);
  const { supabase, user } = await session();
  if (!user) return expired(t);
  const { data: detail } = await supabase.rpc("peer_review_detail", { p_user_challenge_id: userChallengeId });
  const proof = (detail as { proofs?: { id: string; file_path: string | null }[] } | null)?.proofs?.find((p) => p.id === proofId);
  if (!proof?.file_path) return notFound(t);
  const { data, error } = await supabase.storage.from("proofs").createSignedUrl(proof.file_path, 300);
  if (error || !data) return { ok: false, error: t("The file could not be opened.") };
  return { ok: true, url: data.signedUrl };
}

// ───────────────────────────── Safety ─────────────────────────────

const reportInput = z.object({
  target_type: z.enum(["post", "comment", "message", "member", "template"]),
  target_id: z.uuid(),
  reason: z.string().trim().min(5, "Say briefly what is wrong.").max(500),
});

/** Reports a post, comment, chat message, member or squad template to the squad's admins. */
export async function report(input: unknown): Promise<SquadResult> {
  const t = await getT();
  const parsed = reportInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const result = await call(t, "report_content", { p_type: parsed.data.target_type, p_id: parsed.data.target_id, p_reason: parsed.data.reason }, t("Your report could not be sent. Try again."));
  return result.ok ? { ok: true } : result;
}

/** An admin closes a report; with `remove`, the reported content is deleted too. */
export async function resolveReport(id: string, remove: boolean): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return notFound(t);
  const result = await call(t, "resolve_report", { p_report: id, p_remove: remove }, t("The report could not be resolved. Try again."));
  if (result.ok) revalidatePath("/challenges");
  return result.ok ? { ok: true } : result;
}

// ───────────────────────────── Duels ─────────────────────────────

const duelInput = z.object({
  opponent: z.uuid("Pick a squad mate."),
  title: z.string().trim().min(3, "Give the duel a title of at least 3 characters.").max(120),
  description: z.string().trim().max(1000),
  pillar: z.enum(PILLARS),
  target_value: z.number().positive("The target must be greater than zero.").max(1_000_000_000),
  unit: z.string().trim().min(1, "Add a unit, e.g. workouts.").max(40),
  duration_days: z.number().int().min(3, "A duel runs for at least 3 days.").max(90, "A duel runs for at most 90 days."),
  difficulty: z.number().int().min(1).max(3),
});

export async function createDuel(input: unknown): Promise<SquadResult> {
  const t = await getT();
  const parsed = duelInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t(parsed.error.issues[0].message) };
  const d = parsed.data;
  const result = await call(
    t,
    "create_duel",
    { p_opponent: d.opponent, p_title: d.title, p_description: d.description, p_pillar: d.pillar, p_target: d.target_value, p_unit: d.unit, p_days: d.duration_days, p_difficulty: d.difficulty },
    t("The duel could not be created. Try again."),
  );
  return result.ok ? { ok: true } : result;
}

export async function respondDuel(id: string, accept: boolean): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return notFound(t);
  const result = await call(t, "respond_duel", { p_duel: id, p_accept: accept }, t("That request could not be answered."));
  if (result.ok) revalidatePath("/challenges");
  return result.ok ? { ok: true } : result;
}

export async function cancelDuel(id: string): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return notFound(t);
  const result = await call(t, "cancel_duel", { p_duel: id }, t("The request could not be withdrawn."));
  return result.ok ? { ok: true } : result;
}

export async function setBlocked(userId: string, blocked: boolean): Promise<SquadResult> {
  const t = await getT();
  if (!uuid.safeParse(userId).success) return notFound(t);
  const { supabase, user } = await session();
  if (!user) return expired(t);
  if (userId === user.id) return notFound(t);
  const { error } = blocked
    ? await supabase.from("blocks").upsert({ blocker_id: user.id, blocked_id: userId }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true })
    : await supabase.from("blocks").delete().eq("blocker_id", user.id).eq("blocked_id", userId);
  if (error) return { ok: false, error: t("That could not be saved. Try again.") };
  refresh();
  return { ok: true };
}
