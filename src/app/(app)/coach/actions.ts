"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

export async function deleteConversation(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "That conversation was not found." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };
  const { error } = await supabase.from("ai_conversations").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, error: "The conversation could not be deleted. Try again." };
  revalidatePath("/coach");
  return { ok: true };
}
