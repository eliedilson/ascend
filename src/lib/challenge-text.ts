import type { T } from "@/lib/i18n/translate";

/**
 * A challenge started from the library carries the library's English text (title, description, unit):
 * show it in the person's language. What a person or ASCEND AI wrote is shown as it was written.
 */
export function challengeText(challenge: { source: string }, text: string, t: T): string {
  return challenge.source === "template" ? t(text) : text;
}

/**
 * For places that hold only a title (a stored report, a notification, a feed post, another member's
 * profile): a title that is one of the library's is shown in the person's language, and any other
 * title is not in the dictionary, so it comes back exactly as it was written.
 */
export function libraryTitle(title: string, t: T): string {
  return t(title);
}
