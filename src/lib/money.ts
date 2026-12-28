/** The money log: what its entries can be and how its numbers are written. Safe to import in the browser. */
export const MONEY_KINDS = ["expense", "income", "saving"] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number];
export const KIND_LABELS: Record<MoneyKind, string> = { expense: "Spent", income: "Came in", saving: "Set aside" };

export const EXPENSE_CATEGORIES = ["food", "transport", "housing", "bills", "phone", "health", "education", "family", "giving", "leisure", "clothing", "business", "debt", "other"] as const;
export const INCOME_CATEGORIES = ["salary", "business_income", "side_work", "support", "kixikila", "other_income"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const CATEGORIES: Record<MoneyKind, readonly string[]> = { expense: EXPENSE_CATEGORIES, income: INCOME_CATEGORIES, saving: ["savings"] };
export const CATEGORY_LABELS: Record<string, string> = {
  food: "Food",
  transport: "Transport",
  housing: "Home and rent",
  bills: "Water, power and internet",
  phone: "Phone and data",
  health: "Health",
  education: "Education",
  family: "Family and support",
  giving: "Giving",
  leisure: "Leisure",
  clothing: "Clothing",
  business: "Business costs",
  debt: "Debt repayments",
  other: "Other",
  salary: "Salary",
  business_income: "Business",
  side_work: "Side work",
  support: "Support received",
  kixikila: "Kixikila",
  other_income: "Other",
  savings: "Savings",
};

/** A few words under the chosen category, in the words people use for it. */
export const CATEGORY_HINTS: Record<string, string> = {
  food: "Market, canteen, supermarket, eating out.",
  transport: "Taxi, candongueiro, kupapata, fuel.",
  phone: "Airtime (saldo) and data plans.",
  bills: "Water, power (pre-paid too), internet, TV.",
  family: "Help sent to family, school fees for a relative.",
  kixikila: "Your turn to receive from the group. What you put in goes under Set aside.",
  savings: "Bank, kixikila, or cash kept apart.",
};

export const MONEY_METHODS = ["cash", "card", "transfer", "mobile"] as const;
export type MoneyMethod = (typeof MONEY_METHODS)[number];
export const METHOD_LABELS: Record<MoneyMethod, string> = { cash: "Cash", card: "Card", transfer: "Bank transfer", mobile: "Mobile payment" };

export const CURRENCIES = ["AOA", "USD", "EUR", "BRL", "MZN", "CVE", "STN", "ZAR", "NAD", "GBP"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const CURRENCY_NAMES: Record<Currency, string> = {
  AOA: "Kwanza (Kz)",
  USD: "US dollar ($)",
  EUR: "Euro (€)",
  BRL: "Brazilian real (R$)",
  MZN: "Metical (MT)",
  CVE: "Cape Verdean escudo",
  STN: "Dobra (Db)",
  ZAR: "Rand (R)",
  NAD: "Namibian dollar (N$)",
  GBP: "Pound sterling (£)",
};
export const isCurrency = (v: unknown): v is Currency => (CURRENCIES as readonly unknown[]).includes(v);

export const MAX_AMOUNT = 999_999_999_999;

/** 1 500,00 Kz / Kz 1,500.00. Whole amounts are written without cents. */
export function formatMoney(amount: number, currency: Currency, intl: string): string {
  const whole = Math.abs(amount - Math.round(amount)) < 0.005;
  try {
    return new Intl.NumberFormat(intl, { style: "currency", currency, currencyDisplay: "narrowSymbol", useGrouping: "always", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount.toLocaleString(intl, { maximumFractionDigits: 2 })} ${currency}`;
  }
}

/**
 * What a person typed as a number, or null when it is not an amount. In Portuguese "1.500" is
 * one thousand five hundred and "1,5" is one and a half; in English it is the other way round.
 */
export function parseAmount(raw: string, locale: "en" | "pt"): number | null {
  let text = raw.replace(/[\s\u00a0\u202f]/g, "");
  if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return null;
  const comma = text.lastIndexOf(",");
  const dot = text.lastIndexOf(".");
  const grouped = (mark: string) => new RegExp(`^\\d{1,3}(\\${mark}\\d{3})+$`).test(text);
  if (comma >= 0 && dot >= 0) {
    // Both appear: the one written last is the decimal mark.
    text = comma > dot ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  } else if (comma >= 0) {
    const thousands = grouped(",") && (locale === "en" || text.split(",").length > 2);
    text = thousands ? text.replace(/,/g, "") : text.replace(",", ".");
  } else if (dot >= 0) {
    const thousands = grouped(".") && (locale === "pt" || text.split(".").length > 2);
    if (thousands) text = text.replace(/\./g, "");
  }
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const n = Math.round(Number(text) * 100) / 100;
  return Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT ? n : null;
}

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (v: unknown): v is string => typeof v === "string" && MONTH_PATTERN.test(v);
/** "2026-12" → "2026-11" (delta -1). */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export const daysInMonth = (month: string): number => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
/** "December 2026" / "dezembro de 2026". */
export function monthLabel(month: string, intl: string): string {
  const [y, m] = month.split("-").map(Number);
  const text = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(intl, { month: "long", year: "numeric", timeZone: "UTC" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Is this challenge one the money log counts days on? Mirrors money_counts_on() in the database. */
export const moneyCountsOn = (tag: string | null, unit: string): boolean => tag === "budget" && /(^|[^a-z])(day|days|dia|dias)([^a-z]|$)/.test(unit.toLowerCase());
export const needsBudget = (unit: string): boolean => /(budget|orçamento|orcamento)/.test(unit.toLowerCase());
