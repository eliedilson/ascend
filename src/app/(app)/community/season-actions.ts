"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function setSeasonMembership(seasonId: string, join: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getT();
  if (!z.uuid().safeParse(seasonId).success) return { ok: false, error: t("That season was not found.") };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { error } = await supabase.rpc(join ? "join_season" : "leave_season", { p_season: seasonId });
  if (error) {
    if (error.code !== "P0001") return { ok: false, error: t("That could not be saved. Try again.") };
    const text = error.message.trim();
    return { ok: false, error: t(text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".")) };
  }
  revalidatePath("/community");
  revalidatePath("/dashboard");
  return { ok: true };
}
