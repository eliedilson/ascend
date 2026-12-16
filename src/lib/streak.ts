const WEEK_MS = 7 * 86_400_000;

/** Monday 00:00 UTC of the week containing the given date. */
function weekStart(date: Date): number {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getTime();
}

/**
 * Consecutive weeks with at least one verified challenge, counting back from this
 * week (or last week, so a streak isn't shown as broken before the week is over).
 * A week covered by a planned break neither adds to the streak nor ends it. This mirrors
 * `weekly_streak` in the database, which is the one that decides the XP bonus.
 */
export function weeklyStreak(completedAt: string[], now: Date = new Date(), held: { from: string; to: string }[] = []): number {
  const weeks = new Set(completedAt.map((iso) => weekStart(new Date(iso))));
  const ranges = held.map((h) => [Date.parse(`${h.from}T00:00:00Z`), Date.parse(`${h.to}T00:00:00Z`)] as const);
  const isHeld = (week: number) => ranges.some(([from, to]) => from <= week + 6 * 86_400_000 && to >= week);
  let cursor = weekStart(now);
  if (!weeks.has(cursor)) cursor -= WEEK_MS;
  let streak = 0;
  for (let guard = 0; guard < 600; guard++) {
    if (weeks.has(cursor)) streak += 1;
    else if (!isHeld(cursor)) break;
    cursor -= WEEK_MS;
  }
  return streak;
}

/**
 * The XP bonus the next verified challenge earns, in percent. A verified week raises it
 * one step (+10%, up to +50%), a week held by a planned break leaves it alone, and any
 * other week lowers it one step: a missed week never resets it. This mirrors
 * `streak_bonus_pct` in the database, which is the one that decides the XP.
 */
export function streakBonusPct(completedAt: string[], now: Date = new Date(), held: { from: string; to: string }[] = []): number {
  if (!completedAt.length) return 0;
  const weeks = new Set(completedAt.map((iso) => weekStart(new Date(iso))));
  const ranges = held.map((h) => [Date.parse(`${h.from}T00:00:00Z`), Date.parse(`${h.to}T00:00:00Z`)] as const);
  const isHeld = (week: number) => ranges.some(([from, to]) => from <= week + 6 * 86_400_000 && to >= week);
  let last = weekStart(now);
  if (!weeks.has(last)) last -= WEEK_MS;
  let steps = 0;
  for (let cursor = Math.max(Math.min(...weeks), last - 520 * WEEK_MS); cursor <= last; cursor += WEEK_MS) {
    if (weeks.has(cursor)) steps = Math.min(5, steps + 1);
    else if (!isHeld(cursor)) steps = Math.max(0, steps - 1);
  }
  return steps * 10;
}
