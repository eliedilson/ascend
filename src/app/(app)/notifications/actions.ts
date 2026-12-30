"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prefsSchema } from "@/lib/coach";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };
const expired = async (): Promise<Result> => ({ ok: false, error: (await getT())("Your session has expired. Sign in again.") });

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function markNotificationsRead(ids: string[] | null): Promise<Result> {
  const t = await getT();
  if (ids && !z.array(z.uuid()).max(100).safeParse(ids).success) return { ok: false, error: t("That notification was not found.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { error } = await supabase.rpc("mark_notifications_read", { p_ids: ids });
  if (error) return { ok: false, error: t("Notifications could not be updated. Try again.") };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteNotification(id: string): Promise<Result> {
  const t = await getT();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: t("That notification was not found.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { error } = await supabase.from("notifications").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, error: t("The notification could not be removed. Try again.") };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveNotificationPrefs(input: unknown): Promise<Result> {
  const t = await getT();
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("Those settings were not valid.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const save = (rows: typeof parsed.data) => supabase.from("notification_prefs").upsert(rows.map((p) => ({ ...p, user_id: user.id })), { onConflict: "user_id,type" });
  let { error } = await save(parsed.data);
  // Before the first-week database file is run, that one kind cannot be stored: save the rest.
  if (error?.code === "23514") ({ error } = await save(parsed.data.filter((p) => p.type !== "first_week")));
  if (error) return { ok: false, error: t("Your settings could not be saved. Try again.") };
  revalidatePath("/profile");
  return { ok: true };
}

export async function markCelebrated(): Promise<Result> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return expired();
  const { error } = await supabase.rpc("mark_celebrated");
  if (error) return { ok: false, error: t("That could not be saved.") };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function shareBadge(badgeId: string): Promise<Result> {
  const t = await getT();
  if (!/^[a-z0-9_]{1,40}$/.test(badgeId)) return { ok: false, error: t("That badge was not found.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { error } = await supabase.rpc("share_badge", { p_badge: badgeId });
  if (error) {
    const text = error.code === "P0001" ? error.message.charAt(0).toUpperCase() + error.message.slice(1) + "." : "The badge could not be shared. Try again.";
    return { ok: false, error: t(text) };
  }
  revalidatePath("/squad");
  return { ok: true };
}
