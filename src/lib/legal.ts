import type { T } from "./i18n/translate";

/** When the privacy policy and terms were last changed. Update it whenever their text changes. */
export const LEGAL_UPDATED = "16 December 2026";

/** The same date written for the reader's language. English keeps the wording above. */
export function legalUpdated(t: T): string {
  if (t.locale === "en") return LEGAL_UPDATED;
  const date = new Date(`${LEGAL_UPDATED} UTC`);
  return Number.isNaN(date.getTime()) ? LEGAL_UPDATED : t.date(date.toISOString(), { day: "numeric", month: "long", year: "numeric" });
}
/** The youngest age allowed to hold an account. */
export const MIN_AGE = 16;

/**
 * Who runs this copy of ASCEND. These are set per deployment so the legal pages name a
 * real, reachable operator; the launch check flags any that are missing.
 */
export function legalInfo() {
  const operator = process.env.LEGAL_OPERATOR_NAME?.trim() || null;
  const email = process.env.LEGAL_CONTACT_EMAIL?.trim() || null;
  const country = process.env.LEGAL_COUNTRY?.trim() || null;
  return { operator, email, country, complete: !!operator && !!email && !!country };
}
