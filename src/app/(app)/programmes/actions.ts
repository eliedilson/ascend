"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { PACES } from "@/lib/programmes";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** Database rules raise readable messages (errcode P0001); pass those through, hide the rest. */
function dbMessage(error: { code?: string; message: string }, fallback: string): string {
  if (error.code !== "P0001") return fallback;
  const text = error.message.trim();
  return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
}

function refresh(id?: string) {
  revalidatePath("/challenges");
  revalidatePath("/dashboard");
  revalidatePath("/programmes");
  if (id) revalidatePath(`/programmes/${id}`);
}

const startInput = z.object({
  programme: z.string().regex(/^[a-z0-9_]{3,40}$/),
  pace: z.enum(PACES),
  skip: z.array(z.uuid()).max(40),
});

/** Starts a programme: the person has seen every step, chosen a pace and left out what they do not want. */
export async function startProgramme(input: unknown): Promise<Result> {
  const t = await getT();
  const parsed = startInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("That programme is not available.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { error } = await supabase.rpc("start_programme", { p_programme: parsed.data.programme, p_pace: parsed.data.pace, p_skip: parsed.data.skip });
  if (error) return { ok: false, error: t(dbMessage(error, "The programme could not be started. Try again.")) };
  refresh(parsed.data.programme);
  return { ok: true };
}

export async function leaveProgramme(programme: string): Promise<Result> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { error } = await supabase.rpc("leave_programme");
  if (error) return { ok: false, error: t(dbMessage(error, "That could not be done. Try again.")) };
  refresh(programme);
  return { ok: true };
}

export async function retryProgrammeStep(programme: string, step: string): Promise<Result> {
  const t = await getT();
  if (!z.uuid().safeParse(step).success) return { ok: false, error: t("That step was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { error } = await supabase.rpc("retry_programme_step", { p_step: step });
  if (error) return { ok: false, error: t(dbMessage(error, "That could not be done. Try again.")) };
  refresh(programme);
  return { ok: true };
}

/** Tells squad mates who are not on a programme that this one has begun. */
export async function inviteSquadToProgramme(programme: string): Promise<Result<{ sent: number }>> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { data, error } = await supabase.rpc("invite_squad_to_programme");
  if (error) return { ok: false, error: t(dbMessage(error, "That could not be done. Try again.")) };
  refresh(programme);
  return { ok: true, sent: Number(data ?? 0) };
}
