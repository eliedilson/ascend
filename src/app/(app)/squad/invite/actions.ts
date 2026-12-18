"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import type { InviteCandidate } from "@/lib/invite-data";
import { createClient } from "@/lib/supabase/server";

export type InviteResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const NOT_READY = ["PGRST202", "PGRST205", "42883", "42P01", "42703"];

/** The database raises short English sentences (P0001); they are shown in the person's language. */
function sentence(t: Awaited<ReturnType<typeof getT>>, error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === "P0001" && error.message) {
    const text = error.message.trim();
    return t(text.charAt(0).toUpperCase() + text.slice(1) + ".");
  }
  // The invites database file has not been run on this site yet.
  if (NOT_READY.includes(error.code ?? "")) return t("Squad invites are not available yet.");
  return fallback;
}

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

const invite = z.object({ userId: z.uuid(), reason: z.string().trim().min(10).max(200) });

/** Sends one invite to the caller's squad. Every rule is checked again by the database. */
export async function sendInvite(input: unknown): Promise<InviteResult> {
  const t = await getT();
  const parsed = invite.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path[0];
    return { ok: false, error: field === "reason" ? t("Write a reason of 10 to 200 characters.") : t("Choose someone to invite first.") };
  }
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { error } = await supabase.rpc("send_squad_invite", { p_user: parsed.data.userId, p_reason: parsed.data.reason });
  if (error) return { ok: false, error: sentence(t, error, t("The invite could not be sent. Try again.")) };
  revalidatePath("/squad");
  return { ok: true };
}

export async function cancelInvite(id: string): Promise<InviteResult> {
  const t = await getT();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: t("That was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { error } = await supabase.rpc("cancel_squad_invite", { p_invite: id });
  if (error) return { ok: false, error: sentence(t, error, t("The invite could not be cancelled. Try again.")) };
  revalidatePath("/squad");
  return { ok: true };
}

export async function setInvitePolicy(policy: string): Promise<InviteResult> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { error } = await supabase.rpc("set_squad_invite_policy", { p_policy: policy });
  if (error) return { ok: false, error: sentence(t, error, t("That could not be saved. Try again.")) };
  // No refresh here: it would redraw the card and wipe the "Saved." the admin is waiting for. The page is read fresh on the next visit.
  return { ok: true };
}

/** People whose username or name starts with the text. Only members with a public profile, eight at most. */
export async function findPeople(query: string): Promise<InviteResult<{ people: InviteCandidate[] }>> {
  const t = await getT();
  const q = String(query ?? "").trim().slice(0, 40);
  if (q.replace(/^@/, "").length < 2) return { ok: true, people: [] };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { data, error } = await supabase.rpc("squad_invite_candidates", { p_query: q });
  if (error) return { ok: false, error: sentence(t, error, t("The search did not work. Try again.")) };
  return { ok: true, people: (data ?? []) as InviteCandidate[] };
}
