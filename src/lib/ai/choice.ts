import "server-only";

import { createClient } from "@/lib/supabase/server";
import { aiProvider, aiProviderOrder, type AiChoice, type AiProvider } from "./client";

/**
 * The provider an admin picked in Admin, System. "auto" when nothing was picked, when the
 * database file for it has not been run yet, or outside a request: the server's own
 * settings decide then, exactly as before this option existed.
 */
export async function aiChoice(): Promise<AiChoice> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("ai_provider_choice");
    if (error) return "auto";
    return data === "anthropic" || data === "openai" || data === "gemini" ? data : "auto";
  } catch {
    return "auto";
  }
}

/** The provider that will answer the next request. Throws AiUnavailableError when no key is set. */
export async function currentAiProvider(): Promise<AiProvider> {
  return aiProvider(await aiChoice());
}

/** The providers the next request may use, in order. Throws AiUnavailableError when no key is set. */
export async function currentAiOrder(): Promise<AiProvider[]> {
  return aiProviderOrder(await aiChoice());
}
