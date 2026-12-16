import type { T } from "@/lib/i18n/translate";

const DAY_MS = 86_400_000;

/** Today's date as YYYY-MM-DD in UTC (dates are stored as calendar days). */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return new Date(date.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from today until the given date; negative when overdue. */
export function daysUntil(isoDate: string, now: Date = new Date()): number {
  const target = new Date(`${isoDate}T00:00:00Z`).getTime();
  const today = new Date(`${todayIso(now)}T00:00:00Z`).getTime();
  return Math.round((target - today) / DAY_MS);
}

/** In translated screens prefer `t.date(iso)`, which follows the person's language. */
export function formatDate(isoDate: string, intl: string = "en-US"): string {
  return new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString(intl, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Pass `t` to get the label in the person's language. */
export function countdownLabel(isoDeadline: string, t?: T, now: Date = new Date()): string {
  const days = daysUntil(isoDeadline, now);
  if (!t) {
    if (days < 0) return `${Math.abs(days)} day${days === -1 ? "" : "s"} overdue`;
    if (days === 0) return "Due today";
    if (days === 1) return "1 day left";
    return `${days} days left`;
  }
  // The count is passed as written so that English stays exactly as it was (no thousands separator).
  if (days < 0) return t.n(Math.abs(days), "{n} day overdue", "{n} days overdue", { n: Math.abs(days) });
  if (days === 0) return t("Due today");
  return t.n(days, "{n} day left", "{n} days left", { n: days });
}
