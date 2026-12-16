"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const expired = async () => ({ ok: false as const, error: (await getT())("Your session has expired. Sign in again.") });
const uuid = z.uuid();

/** Database rules raise readable messages (errcode P0001); pass those through, hide the rest. */
function dbMessage(error: { code?: string; message: string }, fallback: string): string {
  if (error.code === "P0001") {
    const text = error.message.trim();
    return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
  }
  return fallback;
}

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

function refresh(id?: string) {
  for (const path of ["/dashboard", "/challenges", "/journey", "/profile"]) revalidatePath(path);
  if (id) revalidatePath(`/challenges/${id}`);
}

export async function pauseChallenge(id: string): Promise<Result> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { error } = await supabase.rpc("pause_challenge", { p_user_challenge_id: id });
  if (error) return { ok: false, error: t(dbMessage(error, "The challenge could not be paused. Try again.")) };
  refresh(id);
  return { ok: true };
}

export async function resumeChallenge(id: string): Promise<Result<{ deadline: string | null }>> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { data, error } = await supabase.rpc("resume_challenge", { p_user_challenge_id: id });
  if (error) return { ok: false, error: t(dbMessage(error, "The challenge could not be resumed. Try again.")) };
  refresh(id);
  return { ok: true, deadline: (data as string | null) ?? null };
}

export async function startBreak(days: number): Promise<Result<{ until: string }>> {
  const t = await getT();
  if (!Number.isInteger(days) || days < 1 || days > 60) return { ok: false, error: t("A break lasts between 1 and 60 days.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { data, error } = await supabase.rpc("start_break", { p_days: days });
  if (error) return { ok: false, error: t(dbMessage(error, "The break could not be started. Try again.")) };
  refresh();
  return { ok: true, until: data as string };
}

export async function endBreak(): Promise<Result<{ days: number }>> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return expired();
  const { data, error } = await supabase.rpc("end_break");
  if (error) return { ok: false, error: t(dbMessage(error, "The break could not be ended. Try again.")) };
  refresh();
  return { ok: true, days: Number(data ?? 0) };
}

/** Back after time away: move every running date forward by the days away, or keep them. */
export async function welcomeBack(move: boolean): Promise<Result<{ days: number }>> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return expired();
  const { data, error } = await supabase.rpc("welcome_back", { p_move: move });
  if (error) return { ok: false, error: t(dbMessage(error, "Your dates could not be moved. Try again.")) };
  refresh();
  return { ok: true, days: Number(data ?? 0) };
}

const quietSchema = z.object({
  start: z.number().int().min(0).max(23).nullable(),
  end: z.number().int().min(0).max(23).nullable(),
  timezone: z.string().min(1).max(64),
});

export async function setQuietHours(input: unknown): Promise<Result> {
  const t = await getT();
  const parsed = quietSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("Choose a start and an end hour.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { start, end, timezone } = parsed.data;
  const { error } = await supabase.rpc("set_quiet_hours", { p_start: start, p_end: end, p_timezone: timezone });
  if (error) return { ok: false, error: t(dbMessage(error, "Quiet hours could not be saved. Try again.")) };
  refresh();
  return { ok: true };
}
