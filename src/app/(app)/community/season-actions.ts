"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function setSeasonMembership(seasonId: string, join: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(seasonId).success) return { ok: false, error: "That season was not found." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };
  const { error } = await supabase.rpc(join ? "join_season" : "leave_season", { p_season: seasonId });
  if (error) {
    if (error.code !== "P0001") return { ok: false, error: "That could not be saved. Try again." };
    const text = error.message.trim();
    return { ok: false, error: text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".") };
  }
  revalidatePath("/community");
  revalidatePath("/dashboard");
  return { ok: true };
}
