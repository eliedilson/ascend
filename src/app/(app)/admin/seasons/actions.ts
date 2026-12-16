"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PILLARS } from "@/lib/pillars";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const schema = z.object({
  title: z.string().trim().min(3, "Give the season a title of at least 3 characters.").max(80),
  description: z.string().trim().max(400),
  pillar: z.enum(PILLARS).nullable(),
  starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date."),
  ends_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick an end date."),
  target: z.number().int().min(5, "The shared target is at least 5.").max(100000),
});

function message(error: { code?: string; message: string }, fallback: string): string {
  if (error.code === "42501") return "Only ASCEND admins can do that.";
  if (error.code !== "P0001") return fallback;
  const text = error.message.trim();
  return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
}

export async function createSeason(input: unknown): Promise<Result> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const d = parsed.data;
  const { error } = await supabase.rpc("admin_create_season", { p_title: d.title, p_description: d.description, p_pillar: d.pillar, p_starts_on: d.starts_on, p_ends_on: d.ends_on, p_target: d.target });
  if (error) return { ok: false, error: message(error, "The season could not be created. Try again.") };
  revalidatePath("/admin", "layout");
  revalidatePath("/community");
  return { ok: true };
}

export async function removeSeason(id: string): Promise<Result<{ outcome: string }>> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "That season was not found." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_remove_season", { p_season: id });
  if (error) return { ok: false, error: message(error, "The season could not be removed. Try again.") };
  revalidatePath("/admin", "layout");
  revalidatePath("/community");
  return { ok: true, outcome: String(data) };
}
