import "server-only";

import { createClient } from "@supabase/supabase-js";

/**
 * A client with the service role, for the scheduled job only. It bypasses row-level
 * security, so it is never used on behalf of a signed-in person and never reaches the browser.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
