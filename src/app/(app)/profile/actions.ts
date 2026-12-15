"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type ProfileState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** What the user submitted, so the form keeps it after the round trip. */
  values?: Record<string, string>;
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .transform((v) => (v === "" ? null : v));

const visibility = z.enum(["private", "squad", "public"]);

const profileSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,24}$/, "Use 3–24 lowercase letters, numbers or underscores."),
  display_name: optionalText(60),
  bio: optionalText(500),
  mission_statement: optionalText(600),
  short_term_goals: optionalText(1000),
  long_term_goals: optionalText(1000),
  spiritual_path: optionalText(80),
  hours_per_week: z.coerce.number().int().min(1, "At least 1 hour.").max(80, "At most 80 hours."),
  money_visibility: visibility,
  profile_visibility: visibility,
});

export async function updateProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData) {
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  }
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] ??= issue.message;
    }
    return { error: "Check the highlighted fields.", fieldErrors, values };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const { error } = await supabase.from("profiles").update(parsed.data).eq("id", user.id);
  if (error) {
    if (error.code === "23505") return { error: "Check the highlighted fields.", fieldErrors: { username: "That username is taken." }, values };
    return { error: "Your profile could not be saved. Try again.", values };
  }

  revalidatePath("/", "layout");
  return { ok: true, values };
}

export async function setAvatarUrl(url: string | null): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };

  // Only accept URLs inside this user's own folder of the avatars bucket.
  const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${user.id}/`;
  if (url !== null && !url.startsWith(prefix)) return { ok: false, error: "That image could not be used." };

  const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", user.id);
  if (error) return { ok: false, error: "Your photo could not be saved. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Wears one of the frames the person has unlocked. The database refuses a frame above their level. */
export async function setFrame(frame: number): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isInteger(frame) || frame < 1 || frame > 10) return { ok: false, error: "That frame was not found." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };
  const { error } = await supabase.from("profiles").update({ frame }).eq("id", user.id);
  if (error) return { ok: false, error: error.code === "P0001" ? `That frame unlocks at level ${frame}.` : "The frame could not be saved. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}
