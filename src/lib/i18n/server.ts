import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";
import { isLocale, LOCALE_COOKIE, localeFromHeader, type Locale } from "./config";
import { messagesFor } from "./messages";
import { makeT, type T } from "./translate";

/** The language for this request: the person's choice if they made one, otherwise their browser's. */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(chosen)) return chosen;
  return localeFromHeader((await headers()).get("accept-language"));
});

export const getT = cache(async (): Promise<T> => {
  const locale = await getLocale();
  return makeT(locale, messagesFor(locale));
});

/** For text sent to someone who is not the one making the request (email, push). */
export function tFor(locale: Locale): T {
  return makeT(locale, messagesFor(locale));
}
