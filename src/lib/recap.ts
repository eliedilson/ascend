import "server-only";

import { getSession } from "@/lib/data";
import type { T } from "@/lib/i18n/translate";
import { isPillar, type Pillar } from "@/lib/pillars";
import { signProofFiles } from "@/lib/squad-data";

export type WeekRecap = {
  week_start: string;
  current: boolean;
  on_break: boolean;
  verified: number;
  xp: number;
  logs: number;
  streak: number;
  pillars: { pillar: Pillar; points: number; verified: number }[];
  challenges: { id: string; title: string; source: string }[];
  photo: { id: string; url: string; user_challenge_id: string; title: string; source: string } | null;
};

/** A Monday as YYYY-MM-DD, or undefined: only what we would have written ourselves. */
export function weekParam(value: string | undefined): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : undefined;
}

export function shiftWeek(week: string, weeks: number): string {
  const d = new Date(`${week}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7 * weeks);
  return d.toISOString().slice(0, 10);
}

/** One person's week. Null before the recap's database file has been run. */
export async function getWeekRecap(week?: string, withPhoto = true): Promise<WeekRecap | null> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("week_recap", { p_week: week ?? null });
  if (error || !data) return null;
  const raw = data as Omit<WeekRecap, "photo" | "pillars"> & { pillars: { pillar: string; points: number; verified: number }[]; photo: { id: string; file_path: string; user_challenge_id: string; title: string; source: string } | null };
  let photo: WeekRecap["photo"] = null;
  if (withPhoto && raw.photo) {
    const url = (await signProofFiles([raw.photo]))[raw.photo.id]?.url;
    if (url) photo = { id: raw.photo.id, url, user_challenge_id: raw.photo.user_challenge_id, title: raw.photo.title, source: raw.photo.source };
  }
  return {
    ...raw,
    verified: Number(raw.verified),
    xp: Number(raw.xp),
    logs: Number(raw.logs),
    streak: Number(raw.streak),
    pillars: raw.pillars.filter((p): p is { pillar: Pillar; points: number; verified: number } => isPillar(p.pillar)),
    photo,
  };
}

/** "22 – 28 December 2026", the reader's way. */
export function weekLabel(week: string, t: T, month: "long" | "short" = "long"): string {
  const end = shiftWeek(week, 1);
  const last = new Date(`${end}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() - 1);
  const sunday = last.toISOString().slice(0, 10);
  const sameMonth = week.slice(0, 7) === sunday.slice(0, 7);
  return `${t.date(week, sameMonth ? { day: "numeric" } : { day: "numeric", month })} – ${t.date(sunday, { day: "numeric", month, year: "numeric" })}`;
}

/**
 * One line about the week, written from its numbers alone. No AI call: it reads the same
 * with or without credit, and it never says more than the numbers do.
 */
export function coachLine(r: WeekRecap, t: T): string {
  if (r.on_break) return t("You are on a break and your streak is held. Rest is part of the plan.");
  if (r.verified === 0 && r.logs > 0) return t.n(r.logs, "You logged progress once this week. Nothing is closed yet, but the work is moving.", "You logged progress {n} times this week. Nothing is closed yet, but the work is moving.", { n: String(r.logs) });
  if (r.verified === 0) return t("A quiet week. Nothing is lost. Pick one small thing for the next one.");
  if (r.streak >= 2) return t("{n} weeks in a row with something verified. That is consistency.", { n: String(r.streak) });
  if (r.verified >= 3) return t("{n} challenges verified in one week. A strong week.", { n: String(r.verified) });
  if (r.verified === 2) return t("Two challenges verified this week. Steady, real progress.");
  return t("One verified challenge makes a real week. Keep the next one small enough to finish.");
}
