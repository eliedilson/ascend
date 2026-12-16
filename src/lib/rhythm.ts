import "server-only";

import { cache } from "react";
import { getSession } from "@/lib/data";

export type HeldRange = { from: string; to: string };

export type Rhythm = {
  /** False until the rhythm migration has been run; the controls stay hidden until then. */
  ready: boolean;
  onBreak: { startedOn: string; untilOn: string } | null;
  /** Days since anything was logged, verified or created. 0 while on a break. */
  awayDays: number;
  /** Running challenges that are not paused. */
  open: number;
  /** Planned breaks, which hold the streak for the weeks they cover. */
  held: HeldRange[];
  /** Paused challenges: id → when the pause began. */
  paused: Record<string, string>;
  quiet: { start: number | null; end: number | null; timezone: string };
};

const EMPTY: Rhythm = { ready: false, onBreak: null, awayDays: 0, open: 0, held: [], paused: {}, quiet: { start: null, end: null, timezone: "UTC" } };

type Raw = { break: { started_on: string; until_on: string } | null; away_days: number; open: number; held: HeldRange[] };

/**
 * Break, pauses, days away and quiet hours for the signed-in person. Loaded apart from the
 * main queries so that the app keeps working if this part of the database is not there yet.
 */
export const getRhythm = cache(async (): Promise<Rhythm> => {
  const { supabase, user } = await getSession();
  const [state, paused, quiet] = await Promise.all([
    supabase.rpc("my_rhythm"),
    supabase.from("user_challenges").select("id, paused_at").eq("user_id", user.id).eq("status", "active").not("paused_at", "is", null),
    supabase.from("profiles").select("quiet_start, quiet_end, timezone").eq("id", user.id).maybeSingle(),
  ]);
  if (state.error || paused.error || quiet.error || !state.data) return EMPTY;
  const raw = state.data as Raw;
  const q = quiet.data as { quiet_start: number | null; quiet_end: number | null; timezone: string } | null;
  return {
    ready: true,
    onBreak: raw.break ? { startedOn: raw.break.started_on, untilOn: raw.break.until_on } : null,
    awayDays: Number(raw.away_days ?? 0),
    open: Number(raw.open ?? 0),
    held: raw.held ?? [],
    paused: Object.fromEntries(((paused.data ?? []) as { id: string; paused_at: string }[]).map((p) => [p.id, p.paused_at])),
    quiet: { start: q?.quiet_start ?? null, end: q?.quiet_end ?? null, timezone: q?.timezone ?? "UTC" },
  };
});

/** A week or more away, with something still running, and not on a break. */
export function isReturning(r: Rhythm): boolean {
  return r.ready && !r.onBreak && r.awayDays >= 7 && r.open > 0;
}
