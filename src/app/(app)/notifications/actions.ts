"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prefsSchema } from "@/lib/coach";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };
const EXPIRED: Result = { ok: false, error: "Your session has expired. Sign in again." };

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function markNotificationsRead(ids: string[] | null): Promise<Result> {
  if (ids && !z.array(z.uuid()).max(100).safeParse(ids).success) return { ok: false, error: "That notification was not found." };
  const { supabase, user } = await session();
  if (!user) return EXPIRED;
  const { error } = await supabase.rpc("mark_notifications_read", { p_ids: ids });
  if (error) return { ok: false, error: "Notifications could not be updated. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteNotification(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "That notification was not found." };
  const { supabase, user } = await session();
  if (!user) return EXPIRED;
  const { error } = await supabase.from("notifications").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, error: "The notification could not be removed. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveNotificationPrefs(input: unknown): Promise<Result> {
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those settings were not valid." };
  const { supabase, user } = await session();
  if (!user) return EXPIRED;
  const { error } = await supabase.from("notification_prefs").upsert(
    parsed.data.map((p) => ({ ...p, user_id: user.id })),
    { onConflict: "user_id,type" },
  );
  if (error) return { ok: false, error: "Your settings could not be saved. Try again." };
  revalidatePath("/profile");
  return { ok: true };
}

export async function markCelebrated(): Promise<Result> {
  const { supabase, user } = await session();
  if (!user) return EXPIRED;
  const { error } = await supabase.rpc("mark_celebrated");
  if (error) return { ok: false, error: "That could not be saved." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function shareBadge(badgeId: string): Promise<Result> {
  if (!/^[a-z0-9_]{1,40}$/.test(badgeId)) return { ok: false, error: "That badge was not found." };
  const { supabase, user } = await session();
  if (!user) return EXPIRED;
  const { error } = await supabase.rpc("share_badge", { p_badge: badgeId });
  if (error) {
    const text = error.code === "P0001" ? error.message.charAt(0).toUpperCase() + error.message.slice(1) + "." : "The badge could not be shared. Try again.";
    return { ok: false, error: text };
  }
  revalidatePath("/squad");
  return { ok: true };
}
