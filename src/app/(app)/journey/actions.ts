"use server";

import { revalidatePath } from "next/cache";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function unlockSkill(skillId: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const t = await getT();
  if (!/^[a-z0-9_]{3,60}$/.test(skillId)) return { ok: false, error: t("That skill was not found.") };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { data, error } = await supabase.rpc("unlock_skill", { p_skill: skillId });
  if (error) {
    if (error.code !== "P0001") return { ok: false, error: t("The skill could not be unlocked. Try again.") };
    const text = error.message.trim();
    // The one database message with a number in it; the rest are fixed sentences.
    const needs = /^this skill needs (\d+) skill points?; verify more challenges in this pillar to earn them\.?$/i.exec(text);
    if (needs && t.locale !== "en") {
      return {
        ok: false,
        error: t.n(
          Number(needs[1]),
          "This skill needs {n} skill point; verify more challenges in this pillar to earn them.",
          "This skill needs {n} skill points; verify more challenges in this pillar to earn them.",
        ),
      };
    }
    return { ok: false, error: t(text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".")) };
  }
  revalidatePath("/journey", "layout");
  return { ok: true, name: (data as { name: string }).name };
}
