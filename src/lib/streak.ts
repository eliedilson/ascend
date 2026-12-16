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
