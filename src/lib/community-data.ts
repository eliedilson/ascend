import "server-only";
import { getSession } from "@/lib/data";

type Person = { username: string; display_name: string | null; avatar_url: string | null; frame: number; level: number };

export type CommunityPost = Person & {
  id: string;
  kind: "update" | "challenge_completed" | "level_up" | "badge";
  body: string;
  meta: { title?: string; pillars?: string[]; xp?: number; level?: number | string; name?: string; icon?: string };
  created_at: string;
  author_id: string;
  respects: number;
  respected: boolean;
  comments: number;
  mine: boolean;
};

export type CommunityComment = Person & {
  id: string;
  body: string;
  created_at: string;
  author_id: string;
  mine: boolean;
  can_delete: boolean;
};

export type CommunityMember = Person & {
  id: string;
  about: string;
  level_title: string | null;
  verified_30d: number;
  following: boolean;
  is_self: boolean;
};

export type LeaderEntry = Person & { id: string; xp: number; rank: number; is_self: boolean; streak_weeks: number };
export type Leaderboard = { rows: LeaderEntry[]; me: { rank: number; xp: number } | null; members: number };

export type PublicProfile = Person & {
  id: string;
  bio: string | null;
  mission_statement: string | null;
  xp: number;
  created_at: string;
  level_title: string | null;
  is_self: boolean;
  is_public: boolean;
  following: boolean;
  followers: number;
  streak_weeks: number;
  pillars: Record<string, number>;
  badges: { id: string; name: string; icon: string; description: string }[];
  completed: { title: string; pillars: string[]; completed_at: string; xp: number }[];
  running: { title: string; pillars: string[]; pct: number; deadline: string | null }[];
  dreams: { title: string; category: string; progress: number; status: string }[];
  verified_total: number;
};

export const PERIODS = ["week", "month", "all"] as const;
export type Period = (typeof PERIODS)[number];
export const SORTS = ["active", "level", "new"] as const;
export type Sort = (typeof SORTS)[number];

async function load<T>(fn: string, args: Record<string, unknown>, what: string): Promise<T> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(`${what} could not be loaded.`);
  return data as T;
}

export const getCommunityFeed = (scope: "all" | "following") => load<CommunityPost[]>("community_feed", { p_scope: scope, p_before: null, p_limit: 40 }, "The community feed");
export const getMembers = (query: string, sort: Sort) => load<{ total: number; rows: CommunityMember[] }>("community_members", { p_query: query, p_sort: sort, p_limit: 60, p_offset: 0 }, "The member list");
export const getCommunityLeaderboard = (period: Period) => load<Leaderboard>("community_leaderboard", { p_period: period }, "The leaderboard");
export const getPublicProfile = (username: string) => load<PublicProfile | null>("public_profile", { p_username: username }, "That profile");

/** Whether the signed-in person is in the community, and whether an admin has removed them from it. */
export async function getMembership(): Promise<{ joined: boolean; hidden: boolean; username: string }> {
  const { supabase, profile } = await getSession();
  const { data } = await supabase.rpc("is_public_member", { p_user: profile.id });
  return { joined: data === true, hidden: profile.profile_visibility === "public" && data !== true, username: profile.username };
}

export async function getMyBlocks(): Promise<{ id: string; username: string; display_name: string | null }[]> {
  const { supabase } = await getSession();
  const { data } = await supabase.rpc("my_blocks");
  return (data ?? []) as { id: string; username: string; display_name: string | null }[];
}
