import type { T } from "@/lib/i18n/translate";

/**
 * A challenge started from the library carries the library's English text (title, description, unit):
 * show it in the person's language. What a person or ASCEND AI wrote is shown as it was written.
 */
export function challengeText(challenge: { source: string }, text: string, t: T): string {
  return challenge.source === "template" ? t(text) : text;
}
