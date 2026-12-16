import type { Locale } from "./config";
import pt from "./pt";
import type { Messages } from "./translate";

/** English is the source text, so it needs no dictionary. */
export function messagesFor(locale: Locale): Messages | null {
  return locale === "pt" ? pt : null;
}
