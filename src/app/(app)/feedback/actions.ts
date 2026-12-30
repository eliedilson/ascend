"use server";

import { getLocale, getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export type FeedbackResult = { ok: true } | { ok: false; error: string };

/** Sends a few lines to the ASCEND team. The database checks the length and the daily limit. */
export async function sendFeedback(message: string, from: string | null): Promise<FeedbackResult> {
  const t = await getT();
  const text = typeof message === "string" ? message.trim() : "";
  if (text.length < 3) return { ok: false, error: t("Write a few words first.") };
  if (text.length > 1500) return { ok: false, error: t("Keep it under 1500 characters.") };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  // Only a page of the app is kept as "where this was written".
  const page = typeof from === "string" && /^\/[a-z0-9/_-]{0,120}$/i.test(from) ? from : null;
  const { error } = await supabase.rpc("send_feedback", { p_message: text, p_page: page, p_locale: await getLocale() });
  if (error) {
    if (error.code === "P0001") {
      const said = error.message.trim();
      return { ok: false, error: t(said.charAt(0).toUpperCase() + said.slice(1) + (said.endsWith(".") ? "" : ".")) };
    }
    return { ok: false, error: t("Your message could not be sent. Try again.") };
  }
  return { ok: true };
}
