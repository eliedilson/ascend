"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const programmeSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]{3,40}$/, "That programme was not found."),
  title: z.string().trim().min(3, "Give the programme a title of at least 3 characters.").max(80, "Keep the title to 80 characters."),
  summary: z.string().trim().min(10, "Write a summary of at least 10 characters.").max(300, "Keep the summary to 300 characters."),
  outcome: z.string().trim().min(10, "Write an outcome of at least 10 characters.").max(300, "Keep the outcome to 300 characters."),
  active: z.boolean(),
  premium: z.boolean(),
});

const stepSchema = z.object({
  id: z.uuid("That step was not found."),
  title: z.string().trim().min(3, "Give the step a title of at least 3 characters.").max(120, "Keep the title to 120 characters."),
  description: z.string().trim().max(600, "Keep the description to 600 characters."),
  target: z.number("Enter a target above 0.").positive("Enter a target above 0.").max(999999999999, "That target is too large."),
  unit: z.string().trim().min(1, "Say what the target is counted in.").max(40, "Keep the unit to 40 characters."),
  days: z.number("Enter 1 to 60 days.").int("Enter 1 to 60 days.").min(1, "Enter 1 to 60 days.").max(60, "Enter 1 to 60 days."),
});

function message(error: { code?: string; message: string }, fallback: string): string {
  if (error.code === "42501") return "Only ASCEND admins can do that.";
  if (error.code !== "P0001") return fallback;
  const text = error.message.trim();
  return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
}

function refresh() {
  revalidatePath("/admin/programmes");
  revalidatePath("/programmes");
}

export async function saveProgramme(input: unknown): Promise<Result> {
  const parsed = programmeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_programme", {
    p_id: d.id,
    p_title: d.title,
    p_summary: d.summary,
    p_outcome: d.outcome,
    p_active: d.active,
    p_premium: d.premium,
  });
  if (error) return { ok: false, error: message(error, "The programme could not be saved. Try again.") };
  refresh();
  return { ok: true };
}

export async function saveProgrammeStep(input: unknown): Promise<Result> {
  const parsed = stepSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_programme_step", {
    p_step: d.id,
    p_title: d.title,
    p_description: d.description,
    p_target: d.target,
    p_unit: d.unit,
    p_days: d.days,
  });
  if (error) return { ok: false, error: message(error, "The step could not be saved. Try again.") };
  refresh();
  return { ok: true };
}
