import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { isLocale, type Locale } from "./config";

/**
 * The language of each notification's recipient, for emails and pushes. Everyone counts as
 * English until the language column exists in the database.
 */
export async function recipientLocales(admin: SupabaseClient, ids: string[]): Promise<Map<string, Locale>> {
  const out = new Map<string, Locale>();
  if (!ids.length) return out;
  const { data, error } = await admin.rpc("notification_locales", { p_ids: ids });
  if (error || !data) return out;
  for (const row of data as { id: string; locale: string }[]) if (isLocale(row.locale)) out.set(row.id, row.locale);
  return out;
}
