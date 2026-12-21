"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/** Stops the onboarding reminders for whoever holds this link. True when the link was recognised. */
export async function stopReminders(token: string): Promise<boolean> {
  if (!z.uuid().safeParse(token).success) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stop_onboarding_reminders", { p_token: token });
  return !error && data === true;
}
