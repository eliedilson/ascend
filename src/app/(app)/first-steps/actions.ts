"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function hideFirstSteps(): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };
  const { error } = await supabase.rpc("hide_first_steps");
  if (error) return { ok: false, error: "The list could not be hidden. Try again." };
  revalidatePath("/dashboard");
  return { ok: true };
}
