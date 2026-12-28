"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { INVITE_COOKIE } from "@/lib/invite-link";
import { createClient } from "@/lib/supabase/server";

const input = z.object({
  code: z.string().regex(/^[a-f0-9]{16}$/).optional(),
  by: z.string().regex(/^[A-Za-z0-9_.-]{1,40}$/).optional(),
  token: z.string().regex(/^[a-f0-9]{20}$/).optional(),
  name: z.string().trim().max(40).optional(),
});

function dbMessage(error: { code?: string; message: string }, fallback: string): string {
  if (error.code === "P0001") {
    const text = error.message.trim();
    return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
  }
  return fallback;
}

/** Takes an invite: the squad, the challenge, or both. Someone new only gives a name. */
export async function acceptInvite(raw: unknown): Promise<{ ok: false; error: string }> {
  const t = await getT();
  const parsed = input.safeParse(raw);
  if (!parsed.success || (!parsed.data.code && !parsed.data.token)) return { ok: false, error: t("This invite link is not valid any more.") };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
  const { data, error } = await supabase.rpc("accept_invite", {
    p_code: parsed.data.code ?? null,
    p_by: parsed.data.by ?? null,
    p_token: parsed.data.token ?? null,
    p_name: parsed.data.name || null,
  });
  if (error) return { ok: false, error: t(dbMessage(error, "The invite could not be taken. Try again.")) };
  (await cookies()).delete(INVITE_COOKIE);
  revalidatePath("/", "layout");
  const result = data as { user_challenge_id: string | null; joined_squad: boolean };
  redirect(result.user_challenge_id ? `/challenges/${result.user_challenge_id}` : "/squad");
}

/** "Not now": forgets the invite and goes on as anyone else would. */
export async function declineInvite(): Promise<void> {
  (await cookies()).delete(INVITE_COOKIE);
  redirect("/dashboard");
}
