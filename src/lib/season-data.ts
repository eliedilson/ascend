import "server-only";

import { getSession } from "@/lib/data";
import { isPillar, type Pillar } from "@/lib/pillars";

export type Season = {
  id: string;
  title: string;
  description: string;
  pillar: Pillar | null;
  starts_on: string;
  ends_on: string;
  target: number;
  phase: "upcoming" | "running" | "ended";
  completed_at: string | null;
  progress: number;
  members: number;
  joined: boolean;
  mine: number;
  badge: { name: string; icon: string; earned: boolean } | null;
  squad: { joined: number; verified: number } | null;
};

export type SquadAchievement = { key: string; name: string; description: string; value: number; target: number };

export type AdminSeason = Pick<Season, "id" | "title" | "description" | "pillar" | "starts_on" | "ends_on" | "target" | "completed_at" | "members" | "progress">;

/** The season to show, with shared progress. Null when there is none, or before the database has seasons. */
export async function getSeason(): Promise<Season | null> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("current_season");
  if (error || !data) return null;
  const s = data as Season & { pillar: string | null };
  return { ...s, pillar: isPillar(s.pillar) ? s.pillar : null, progress: Number(s.progress), members: Number(s.members), mine: Number(s.mine) };
}

export async function getSquadAchievements(): Promise<SquadAchievement[]> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("squad_achievements");
  if (error || !Array.isArray(data)) return [];
  return data as SquadAchievement[];
}

/** Null when the database does not have seasons yet. */
export async function getAdminSeasons(): Promise<AdminSeason[] | null> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("admin_seasons");
  if (error || !Array.isArray(data)) return null;
  return (data as (AdminSeason & { pillar: string | null })[]).map((s) => ({ ...s, pillar: isPillar(s.pillar) ? s.pillar : null }));
}
