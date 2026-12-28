import "server-only";

import { getSession } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import type { T } from "@/lib/i18n/translate";

export type RecordKey = "streak" | "week_xp" | "week_sessions" | "week_days" | "month_verified" | "longest";
export type PersonalRecord = { key: RecordKey; value: number; on: string; title?: string; periods?: number };
export type Moment = { user_challenge_id: string; percent: 25 | 50 | 75; reached_on: string };

export const RECORD_LABEL: Record<RecordKey, { label: string; unit: (n: number) => string }> = {
  streak: { label: "Longest streak", unit: (n) => `week${n === 1 ? "" : "s"} in a row` },
  week_xp: { label: "Most XP in a week", unit: () => "XP" },
  week_sessions: { label: "Most sessions in a week", unit: (n) => `session${n === 1 ? "" : "s"}` },
  week_days: { label: "Most active days in a week", unit: (n) => `day${n === 1 ? "" : "s"}` },
  month_verified: { label: "Most verified in a month", unit: (n) => `challenge${n === 1 ? "" : "s"}` },
  longest: { label: "Longest challenge finished", unit: (n) => `day${n === 1 ? "" : "s"}` },
};

/** The unit of a record in the person's language. In English it is exactly `RECORD_LABEL[key].unit(n)`. */
export function recordUnit(key: RecordKey, n: number, t: T): string {
  switch (key) {
    case "streak":
      return t.n(n, "week in a row", "weeks in a row");
    case "week_xp":
      return t("XP");
    case "week_sessions":
      return t.n(n, "session", "sessions");
    case "month_verified":
      return t.n(n, "challenge", "challenges");
    case "week_days":
    case "longest":
      return t.n(n, "day", "days");
  }
}

/** The person's own bests. Empty until the database has this part. */
export async function getRecords(): Promise<PersonalRecord[]> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("my_records");
  if (error || !Array.isArray(data)) return [];
  return data as PersonalRecord[];
}

/**
 * Records that the verification just made were set by it: a best week or month that is the
 * current one and beats at least one earlier period, or a streak of two weeks or more that
 * runs through this week.
 */
export function freshRecords(records: PersonalRecord[], today = todayIso()): PersonalRecord[] {
  return records.filter((r) => {
    if (r.on < today) return false;
    if (r.key === "streak") return r.value >= 2;
    if (r.key === "week_xp" || r.key === "month_verified") return (r.periods ?? 1) >= 2;
    return false;
  });
}

/** The 25/50/75% marks reached on challenges, newest first. Empty until the database has this part. */
export async function getMoments(filter?: { userChallengeId?: string; since?: string }): Promise<Moment[]> {
  const { supabase, user } = await getSession();
  let query = supabase.from("challenge_moments").select("user_challenge_id, percent, reached_on").eq("user_id", user.id).order("reached_on", { ascending: false }).limit(50);
  if (filter?.userChallengeId) query = query.eq("user_challenge_id", filter.userChallengeId);
  if (filter?.since) query = query.gte("reached_on", filter.since);
  const { data, error } = await query;
  if (error) return [];
  return (data ?? []) as Moment[];
}
