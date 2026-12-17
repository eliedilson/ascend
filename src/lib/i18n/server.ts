import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, localeFromHeader, type Locale } from "./config";
import { messagesFor } from "./messages";
import { makeT, type T } from "./translate";

/**
 * The language for this request: the person's choice if they made one, otherwise the site's
 * default (Portuguese). Two server settings can change that: ASCEND_DEFAULT_LOCALE names
 * another default, and LOCALE_FROM_BROWSER=1 follows the browser's language first.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(chosen)) return chosen;
  const configured = process.env.ASCEND_DEFAULT_LOCALE?.trim().toLowerCase();
  const fallback = isLocale(configured) ? configured : DEFAULT_LOCALE;
  if (process.env.LOCALE_FROM_BROWSER === "1") return localeFromHeader((await headers()).get("accept-language"), fallback);
  return fallback;
});

export const getT = cache(async (): Promise<T> => {
  const locale = await getLocale();
  return makeT(locale, messagesFor(locale));
});

/** For text sent to someone who is not the one making the request (email, push). */
export function tFor(locale: Locale): T {
  return makeT(locale, messagesFor(locale));
}
