/**
 * Premium: the numbers and small helpers the server and the pages share. Nothing here
 * decides who has premium: the database does, through premium_state().
 */

/** Messages to ASCEND AI in 24 hours, with and without premium. */
export const PREMIUM_COACH_DAILY = 60;
export const FREE_COACH_DAILY = 10;
/** Books of their own one person may keep. Books already added are never removed. */
export const PREMIUM_USER_BOOKS = 50;
export const FREE_USER_BOOKS = 5;

/** A receipt: a photo or a PDF, up to 5 MB. */
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" } as const;
export type ReceiptType = keyof typeof RECEIPT_TYPES;
export const RECEIPT_EXTENSIONS = ["jpg", "png", "webp", "pdf"] as const;
export const RECEIPT_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
export const RECEIPT_BUCKET = "receipts";
export const PAYMENT_NOTE_MAX = 500;

export type PremiumState = {
  /** Subscriptions are switched on, and there is a plan to choose. */
  enabled: boolean;
  /** May use what premium adds. Always true while subscriptions are off. */
  premium: boolean;
  /** Has paid time left. */
  member: boolean;
  until: string | null;
  /** The person's own payment reference, e.g. ASC-1A2B3C. */
  reference: string | null;
  /** The id of their receipt that is waiting for review, if there is one. */
  pending: string | null;
};
/** What everything falls back to: subscriptions off, nothing locked. */
export const PREMIUM_OFF: PremiumState = { enabled: false, premium: true, member: false, until: null, reference: null, pending: null };
/** True only when subscriptions are on and this person has no premium. */
export const isFree = (state: PremiumState) => state.enabled && !state.premium;

export type PremiumPlan = { id: string; name: string; months: number; price: number; currency: string };
export type PaymentStatus = "pending" | "approved" | "rejected" | "voided";

/** "€9.99" where the currency is one the browser knows, otherwise "9.99 XYZ". */
export function formatMoney(amount: number, currency: string, locale: string): string {
  const value = Number(amount);
  try {
    const known = typeof Intl.supportedValuesOf !== "function" || Intl.supportedValuesOf("currency").includes(currency);
    if (known) return new Intl.NumberFormat(locale, { style: "currency", currency }).format(value);
  } catch {
    // An unknown code: written out below.
  }
  return `${value.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

/** ASC-2027-000042: the year the payment was approved and its number. */
export function confirmationNumber(number: number, approvedAt: string | null): string {
  const year = approvedAt ? new Date(approvedAt).getUTCFullYear() : new Date().getUTCFullYear();
  return `ASC-${year}-${String(number).padStart(6, "0")}`;
}
