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
 */
export function weeklyStreak(completedAt: string[], now: Date = new Date()): number {
  const weeks = new Set(completedAt.map((iso) => weekStart(new Date(iso))));
  let cursor = weekStart(now);
  if (!weeks.has(cursor)) cursor -= WEEK_MS;
  let streak = 0;
  while (weeks.has(cursor)) {
    streak += 1;
    cursor -= WEEK_MS;
  }
  return streak;
}
