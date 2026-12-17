export const LOCALES = ["en", "pt"] as const;
export type Locale = (typeof LOCALES)[number];
/** What a first-time visitor sees until they pick a language themselves. */
export const DEFAULT_LOCALE: Locale = "pt";
export const LOCALE_COOKIE = "ascend_locale";
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", pt: "Português" };
/** What dates and numbers are formatted with. */
export const INTL_LOCALE: Record<Locale, string> = { en: "en-US", pt: "pt-PT" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** The first supported language in a browser's Accept-Language header. */
export function localeFromHeader(header: string | null | undefined, fallback: Locale = DEFAULT_LOCALE): Locale {
  for (const part of (header ?? "").split(",")) {
    const tag = part.split(";")[0].trim().toLowerCase().slice(0, 2);
    if (isLocale(tag)) return tag;
  }
  return fallback;
}
