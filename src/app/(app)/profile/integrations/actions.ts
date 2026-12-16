"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { fitbitRevoke } from "@/lib/integrations/fitbit";
import { checkShelf, OL_USERNAME, ShelfError } from "@/lib/integrations/openlibrary";
import { isProvider, providerReady } from "@/lib/integrations/providers";
import { stravaRevoke } from "@/lib/integrations/strava";
import { syncProvider } from "@/lib/integrations/sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };
export type IntegrationResult<T = object> = ({ ok: true } & T) | Fail;
const expired = async (): Promise<Fail> => ({ ok: false, error: (await getT())("Your session has expired. Sign in again.") });

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

function dbMessage(error: { code?: string; message: string }, fallback: string): string {
  if (error.code !== "P0001") return fallback;
  const text = error.message.trim();
  return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
}

function refresh() {
  revalidatePath("/profile/integrations");
  revalidatePath("/challenges", "layout");
  revalidatePath("/dashboard");
}

/** Open Library needs no sign-in: the person gives the username of their public reading log. */
export async function connectOpenLibrary(username: string): Promise<IntegrationResult<{ logged: number }>> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return expired();
  const name = username.trim().replace(/^.*\/people\//, "").replace(/\/.*$/, "");
  if (!OL_USERNAME.test(name)) return { ok: false, error: t("Enter your Open Library username, as it appears in your profile address (openlibrary.org/people/username).") };
  // Checked with the person's own session first, so a suspended account stops here.
  const { error: sessionError } = await supabase.from("integrations").select("id").limit(1);
  if (sessionError) return { ok: false, error: t("Your account cannot connect apps right now.") };
  const admin = createAdminClient();
  if (!admin || !providerReady("openlibrary")) return { ok: false, error: t("Importing is not set up on this server yet.") };
  try {
    await checkShelf(name);
  } catch (e) {
    return { ok: false, error: e instanceof ShelfError ? t(e.message) : t("Open Library could not be reached. Try again in a moment.") };
  }
  const { error } = await admin.rpc("save_integration", { p_user: user.id, p_provider: "openlibrary", p_external_id: name.toLowerCase(), p_name: name, p_access: null, p_refresh: null, p_expires: null });
  if (error) return { ok: false, error: t(dbMessage(error, "The connection could not be saved. Try again.")) };
  const outcome = await syncProvider(admin, user.id, "openlibrary");
  refresh();
  return { ok: true, logged: outcome.logged ?? 0 };
}

export async function disconnect(provider: string): Promise<IntegrationResult> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return expired();
  if (!isProvider(provider)) return { ok: false, error: t("That app is not known.") };
  // Ask the provider to drop ASCEND's access too. The local connection goes either way.
  const admin = createAdminClient();
  if (admin && provider !== "openlibrary") {
    const { data: own } = await supabase.from("integrations").select("id").eq("provider", provider).maybeSingle();
    if (own) {
      const { data: token } = await admin.from("integration_tokens").select("access_token").eq("integration_id", own.id).maybeSingle();
      if (token?.access_token) await (provider === "strava" ? stravaRevoke(token.access_token) : fitbitRevoke(token.access_token));
    }
  }
  const { error } = await supabase.rpc("disconnect_integration", { p_provider: provider });
  if (error) return { ok: false, error: t(dbMessage(error, "The app could not be disconnected. Try again.")) };
  refresh();
  return { ok: true };
}

export async function forgetImported(provider: string): Promise<IntegrationResult<{ removed: number }>> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return expired();
  if (!isProvider(provider)) return { ok: false, error: t("That app is not known.") };
  const { data, error } = await supabase.rpc("forget_imported_activities", { p_provider: provider });
  if (error) return { ok: false, error: t(dbMessage(error, "The imported data could not be deleted. Try again.")) };
  refresh();
  return { ok: true, removed: Number(data ?? 0) };
}

export async function setAutoImport(userChallengeId: string, on: boolean): Promise<IntegrationResult> {
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return expired();
  if (!z.uuid().safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { error } = await supabase.rpc("set_auto_import", { p_user_challenge_id: userChallengeId, p_on: on });
  if (error) return { ok: false, error: t(dbMessage(error, "The setting could not be saved. Try again.")) };
  refresh();
  return { ok: true };
}
