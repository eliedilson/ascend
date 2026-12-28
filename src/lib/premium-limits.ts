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
    // Kwanza is written "15 000,00 Kz", the way it is on a receipt, not with its three-letter code.
    if (known) return new Intl.NumberFormat(locale, currency === "AOA" ? { style: "currency", currency, currencyDisplay: "narrowSymbol", useGrouping: "always" } : { style: "currency", currency }).format(value);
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

/** The ways to pay an admin can list, each with its own details. English names; shown through t(). */
export const PAY_KINDS = ["multicaixa_express", "bank_transfer", "unitel_money", "afrimoney", "other"] as const;
export type PayKind = (typeof PAY_KINDS)[number];
export const PAY_KIND_LABELS: Record<PayKind, string> = {
  multicaixa_express: "Multicaixa Express",
  bank_transfer: "Bank transfer",
  unitel_money: "Unitel Money",
  afrimoney: "Afrimoney",
  other: "Another way",
};
/** What the number is, for each kind. */
export const PAY_NUMBER_LABELS: Record<PayKind, string> = {
  multicaixa_express: "Phone number",
  bank_transfer: "IBAN",
  unitel_money: "Phone number",
  afrimoney: "Phone number",
  other: "Number",
};
export type PayMethod = { id: string; kind: PayKind; label: string | null; holder: string; number: string; note: string | null; active: boolean; sort: number };

/** "AO06 0040 0000 1234 5678 9012 3" for an IBAN, "923 456 789" for a nine-digit phone; anything else as it is. */
export function formatPayNumber(kind: PayKind, number: string): string {
  if (kind === "bank_transfer" && /^[A-Z]{2}/.test(number)) return number.replace(/(.{4})(?=.)/g, "$1 ");
  if (kind !== "bank_transfer" && /^[0-9]{9}$/.test(number)) return number.replace(/(\d{3})(?=\d)/g, "$1 ");
  return number;
}
