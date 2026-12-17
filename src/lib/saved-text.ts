import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { T } from "./i18n/translate";

/**
 * The text a member wrote, or ASCEND AI wrote for them, that is stored in the language it
 * was written in: their own challenges, their dreams and milestones, and the mission and
 * goals on their profile. Library challenges are not here: those are shown in the member's
 * language already. Nothing another person wrote is here either.
 */
export type SavedGroup = "challenges" | "dreams" | "mission";
export type SavedField = { key: string; label: string; kind: string; text: string; min: number; max: number };
export type SavedEntity = { key: string; group: SavedGroup; heading: string; fields: SavedField[] };

/** kind → field → the lengths the column accepts (the same limits the edit forms use). */
export const SAVED_FIELDS = {
  challenge: { title: [3, 120], description: [1, 2000], unit: [1, 40] },
  plan: { goal_link: [1, 300] },
  dream: { title: [3, 120], description: [1, 2000] },
  milestone: { title: [3, 160], description: [1, 1000] },
  profile: { mission_statement: [1, 600], short_term_goals: [1, 1000], long_term_goals: [1, 1000] },
} as const satisfies Record<string, Record<string, readonly [number, number]>>;
export type SavedKind = keyof typeof SAVED_FIELDS;

const uuid = z.uuid();

/** "challenge:<id>:title" → its parts, or null when it is not one of the texts above. */
export function parseSavedKey(key: string): { kind: SavedKind; id: string; field: string; min: number; max: number } | null {
  const [kind, id, field, ...rest] = key.split(":");
  if (rest.length || !Object.prototype.hasOwnProperty.call(SAVED_FIELDS, kind)) return null;
  const fields = SAVED_FIELDS[kind as SavedKind] as Record<string, readonly [number, number]>;
  if (!Object.prototype.hasOwnProperty.call(fields, field) || !uuid.safeParse(id).success) return null;
  return { kind: kind as SavedKind, id, field, min: fields[field][0], max: fields[field][1] };
}

type ChallengeRow = {
  id: string;
  status: string;
  goal_link: string | null;
  created_at: string;
  challenge: { id: string; title: string; description: string; unit: string; source: string; mode: string; creator_id: string | null; is_template: boolean };
};
type DreamRow = { id: string; title: string; description: string; created_at: string };
type MilestoneRow = { id: string; dream_id: string; percent: number; title: string; description: string };

/** Every piece of the member's saved text, in a steady order: open challenges first, then the rest, dreams, mission. */
export async function loadSavedText(supabase: SupabaseClient, userId: string, t: T): Promise<SavedEntity[] | null> {
  const [challenges, dreams, milestones, profile] = await Promise.all([
    supabase
      .from("user_challenges")
      .select("id, status, goal_link, created_at, challenge:challenges!inner(id, title, description, unit, source, mode, creator_id, is_template)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id"),
    supabase.from("dreams").select("id, title, description, created_at").eq("user_id", userId).order("created_at", { ascending: false }).order("id"),
    supabase.from("dream_milestones").select("id, dream_id, percent, title, description").eq("user_id", userId).order("percent"),
    supabase.from("profiles").select("mission_statement, short_term_goals, long_term_goals").eq("id", userId).single(),
  ]);
  if (challenges.error || dreams.error || milestones.error || profile.error) return null;

  const out: SavedEntity[] = [];
  const field = (kind: SavedKind, id: string, name: string, label: string, hint: string, text: string | null): SavedField[] => {
    const [min, max] = (SAVED_FIELDS[kind] as Record<string, readonly [number, number]>)[name];
    return text && text.trim() ? [{ key: `${kind}:${id}:${name}`, label, kind: hint, text: text.trim(), min, max }] : [];
  };

  const open = (r: ChallengeRow) => (r.status === "active" ? 0 : r.status === "draft" ? 1 : 2);
  const rows = ((challenges.data ?? []) as unknown as ChallengeRow[])
    // Only what the member or ASCEND AI wrote for them. A library challenge keeps the library's text.
    // A duel or a group challenge is shared: the other people accepted those words, so they stay.
    .filter((r) => r.challenge.source !== "template" && !r.challenge.is_template && r.challenge.creator_id === userId && r.challenge.mode === "individual")
    .sort((a, b) => open(a) - open(b));
  for (const r of rows) {
    const c = r.challenge;
    out.push({
      key: `challenge:${c.id}`,
      group: "challenges",
      heading: c.title,
      fields: [
        ...field("challenge", c.id, "title", t("Title"), "challenge title", c.title),
        ...field("challenge", c.id, "description", t("Description"), "challenge description", c.description),
        ...field("challenge", c.id, "unit", t("Unit"), "unit of measure, a word or two", c.unit),
        // Why it matters can be edited while the challenge is open; a duel's line is ASCEND's own.
        ...(c.mode !== "duel" && (r.status === "draft" || r.status === "active") ? field("plan", r.id, "goal_link", t("Why it matters"), "why this challenge matters to the person", r.goal_link) : []),
      ],
    });
  }

  const steps = (milestones.data ?? []) as MilestoneRow[];
  for (const d of (dreams.data ?? []) as DreamRow[]) {
    out.push({
      key: `dream:${d.id}`,
      group: "dreams",
      heading: d.title,
      fields: [
        ...field("dream", d.id, "title", t("Title"), "dream title", d.title),
        ...field("dream", d.id, "description", t("Description"), "dream description", d.description),
        ...steps
          .filter((m) => m.dream_id === d.id)
          .flatMap((m) => [
            ...field("milestone", m.id, "title", t("Milestone at {percent}%", { percent: m.percent }), "milestone title", m.title),
            ...field("milestone", m.id, "description", t("Milestone at {percent}%, description", { percent: m.percent }), "milestone description", m.description),
          ]),
      ],
    });
  }

  const p = profile.data;
  const mine = (name: "mission_statement" | "short_term_goals" | "long_term_goals", heading: string, hint: string) => {
    const fields = field("profile", userId, name, "", hint, p[name]);
    if (fields.length) out.push({ key: `profile:${name}`, group: "mission", heading, fields });
  };
  mine("mission_statement", t("Personal mission statement"), "personal mission statement, first person");
  mine("short_term_goals", t("Short-term goals"), "the person's short-term goals");
  mine("long_term_goals", t("Long-term goals"), "the person's long-term goals");

  return out.filter((e) => e.fields.length);
}
