"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isLocale, LOCALE_COOKIE } from "./config";

/** Remembers the language on this device and, when signed in, on the account (for emails and notifications). */
export async function setLocale(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    // Quietly does nothing until the language column exists in the database.
    if (user) await supabase.rpc("set_locale", { p_locale: locale });
  } catch {}
  revalidatePath("/", "layout");
}

/** Keeps the account's language in step with the one this device is showing. True when someone is signed in. */
export async function rememberLocale(locale: string): Promise<boolean> {
  if (!isLocale(locale)) return false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    await supabase.rpc("set_locale", { p_locale: locale });
    return true;
  } catch {
    return false;
  }
}
