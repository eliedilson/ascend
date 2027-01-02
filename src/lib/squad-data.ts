import "server-only";

import { cache } from "react";
import { getSession } from "./data";
import type { T } from "./i18n/translate";
import { isPillar, type Pillar } from "./pillars";
import { mediaType } from "./plan";

export type MemberProfile = { id: string; username: string; display_name: string | null; avatar_url: string | null; bio: string | null; level: number; xp: number; frame: number };
export type SquadMember = { user_id: string; role: "admin" | "member"; joined_at: string; profile: MemberProfile | null };
export type Squad = { id: string; name: string; description: string; invite_code: string; created_at: string };
export type SquadContext = { squad: Squad; role: "admin" | "member"; members: SquadMember[]; profiles: Record<string, MemberProfile>; blocked: string[] };

/** Pass `t` to get the placeholder for someone who left in the person's language. */
export function memberName(profile: MemberProfile | null | undefined, t?: T): string {
  return profile ? profile.display_name || profile.username : t ? t("Former member") : "Former member";
}

/** The signed-in person's squad with its members, or null when they are not in one. */
export const getSquad = cache(async (): Promise<SquadContext | null> => {
  const { supabase, user } = await getSession();
  const { data: memberRows, error } = await supabase.from("squad_members").select("squad_id, user_id, role, joined_at").order("joined_at");
  if (error) throw new Error("Your squad could not be loaded.");
  const mine = memberRows?.find((m) => m.user_id === user.id);
  if (!mine) return null;

  const [{ data: squad }, { data: profileRows }, { data: blockRows }] = await Promise.all([
    supabase.from("squads").select("id, name, description, invite_code, created_at").eq("id", mine.squad_id).single<Squad>(),
    supabase.from("squad_profiles").select("id, username, display_name, avatar_url, bio, level, xp, frame"),
    supabase.from("blocks").select("blocked_id"),
  ]);
  if (!squad) throw new Error("Your squad could not be loaded.");

  const profiles: Record<string, MemberProfile> = {};
  for (const p of (profileRows ?? []) as MemberProfile[]) profiles[p.id] = p;
  return {
    squad,
    role: mine.role as "admin" | "member",
    members: memberRows!.map((m) => ({ user_id: m.user_id, role: m.role as "admin" | "member", joined_at: m.joined_at, profile: profiles[m.user_id] ?? null })),
    profiles,
    blocked: (blockRows ?? []).map((b) => b.blocked_id as string),
  };
});

export type SquadToday = {
  /** Whether the viewer has logged today. */
  logged: boolean;
  /** Names of the mates who cheered the viewer today. */
  cheered_by: string[];
  mates: { user_id: string; logged: boolean; on_break: boolean; cheered: boolean; nudged_by: string | null }[];
};

/** Today in the viewer's squad. Null before the cheers-and-nudges database file is run. */
export async function getSquadToday(): Promise<SquadToday | null> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("squad_today");
  if (error || !data || typeof data !== "object") return null;
  return data as SquadToday;
}

export type FeedComment = { id: string; post_id: string; author_id: string | null; body: string; created_at: string };
export type FeedPost = {
  id: string;
  author_id: string | null;
  kind: "update" | "challenge_completed" | "level_up" | "verification_request" | "mission_completed" | "badge" | "duel" | "joined";
  body: string;
  user_challenge_id: string | null;
  meta: { title?: string; pillars?: string[]; pillar?: string; xp?: number; level?: number | string; name?: string; description?: string; outcome?: string; other?: string };
  created_at: string;
  comments: FeedComment[];
  respects: number;
  respected: boolean;
  /** For verification requests: whether the viewer can still review it. */
  reviewable: boolean;
};

export async function getFeed(ctx: SquadContext, limit = 40): Promise<FeedPost[]> {
  const { supabase, user } = await getSession();
  const { data: posts, error } = await supabase
    .from("posts")
    .select("id, author_id, kind, body, user_challenge_id, meta, created_at")
    .eq("squad_id", ctx.squad.id)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("The feed could not be loaded.");
  const visible = (posts ?? []).filter((p) => !p.author_id || !ctx.blocked.includes(p.author_id));
  const ids = visible.map((p) => p.id);
  if (!ids.length) return [];

  const requests = visible.filter((p) => p.kind === "verification_request" && p.user_challenge_id && p.author_id !== user.id);
  const [{ data: comments }, { data: reactions }, ...details] = await Promise.all([
    supabase.from("comments").select("id, post_id, author_id, body, created_at").in("post_id", ids).order("created_at"),
    supabase.from("reactions").select("post_id, user_id").in("post_id", ids),
    ...requests.map((p) => supabase.rpc("peer_review_detail", { p_user_challenge_id: p.user_challenge_id })),
  ]);
  const open = new Set<string>();
  requests.forEach((p, i) => {
    const detail = details[i]?.data as { my_decision: boolean | null; requested_at: string } | null;
    // Only the newest request post for a challenge stays actionable.
    if (detail && detail.my_decision === null && new Date(p.created_at) >= new Date(detail.requested_at)) open.add(p.id);
  });

  return visible.map((p) => ({
    ...(p as Omit<FeedPost, "comments" | "respects" | "respected" | "reviewable">),
    comments: ((comments ?? []) as FeedComment[]).filter((c) => c.post_id === p.id && (!c.author_id || !ctx.blocked.includes(c.author_id))),
    respects: (reactions ?? []).filter((r) => r.post_id === p.id).length,
    respected: (reactions ?? []).some((r) => r.post_id === p.id && r.user_id === user.id),
    reviewable: open.has(p.id),
  }));
}

export type ChatMessage = { id: string; author_id: string | null; body: string; created_at: string };

export async function getMessages(ctx: SquadContext): Promise<ChatMessage[]> {
  const { supabase } = await getSession();
  const { data, error } = await supabase
    .from("messages")
    .select("id, author_id, body, created_at")
    .eq("squad_id", ctx.squad.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("The chat could not be loaded.");
  return ((data ?? []) as ChatMessage[]).reverse();
}

export type Contribution = { id: string; mission_id: string; user_id: string; amount: number; note: string | null; created_at: string };
export type Mission = {
  id: string;
  created_by: string | null;
  title: string;
  description: string;
  pillar: Pillar;
  target_value: number;
  unit: string;
  deadline: string;
  status: "active" | "completed" | "cancelled";
  progress: number;
  created_at: string;
  completed_at: string | null;
  contributions: Contribution[];
};

export async function getMissions(ctx: SquadContext): Promise<Mission[]> {
  const { supabase } = await getSession();
  const { data: missions, error } = await supabase
    .from("squad_missions")
    .select("id, created_by, title, description, pillar, target_value, unit, deadline, status, progress, created_at, completed_at")
    .eq("squad_id", ctx.squad.id)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Squad missions could not be loaded.");
  const ids = (missions ?? []).map((m) => m.id);
  const { data: contributions } = ids.length
    ? await supabase.from("mission_contributions").select("id, mission_id, user_id, amount, note, created_at").in("mission_id", ids).order("created_at", { ascending: false })
    : { data: [] };
  return (missions ?? [])
    .filter((m) => isPillar(m.pillar))
    .map((m) => ({
      ...(m as unknown as Omit<Mission, "contributions">),
      target_value: Number(m.target_value),
      progress: Number(m.progress),
      contributions: ((contributions ?? []) as Contribution[]).filter((c) => c.mission_id === m.id).map((c) => ({ ...c, amount: Number(c.amount) })),
    }));
}

export type LeaderRow = { user_id: string; xp_week: number; xp_month: number; xp_total: number; verified_month: number; level: number; streak_weeks: number };

export async function getLeaderboard(): Promise<LeaderRow[]> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("squad_leaderboard");
  if (error) throw new Error("The leaderboard could not be loaded.");
  return ((data ?? []) as LeaderRow[]).map((r) => ({ ...r, xp_week: Number(r.xp_week), xp_month: Number(r.xp_month), verified_month: Number(r.verified_month) }));
}

export type Pair = { id: string; user_a: string; user_b: string; requested_by: string; status: "pending" | "active" | "ended"; started_at: string | null; created_at: string };
export type CheckIn = { user_id: string; day: string; note: string };

export async function getPartnerState() {
  const { supabase, user } = await getSession();
  const since = new Date(Date.now() - 13 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: pairs }, { data: checkIns }, { data: deadlines }] = await Promise.all([
    supabase.from("accountability_pairs").select("id, user_a, user_b, requested_by, status, started_at, created_at").in("status", ["pending", "active"]),
    supabase.from("check_ins").select("user_id, day, note").gte("day", since).order("day", { ascending: false }),
    supabase.rpc("partner_deadlines"),
  ]);
  const pair = ((pairs ?? []) as Pair[])[0] ?? null;
  const partnerId = pair ? (pair.user_a === user.id ? pair.user_b : pair.user_a) : null;
  return {
    pair,
    partnerId,
    mine: ((checkIns ?? []) as CheckIn[]).filter((c) => c.user_id === user.id),
    theirs: ((checkIns ?? []) as CheckIn[]).filter((c) => c.user_id !== user.id),
    deadlines: (deadlines ?? { active: 0, overdue: 0, due_soon: 0 }) as { active: number; overdue: number; due_soon: number },
  };
}

export type Report = { id: string; reporter_id: string; target_type: string; target_id: string; target_user_id: string | null; excerpt: string | null; reason: string; status: string; created_at: string };

export async function getOpenReports(): Promise<Report[]> {
  const { supabase } = await getSession();
  const { data } = await supabase
    .from("reports_moderation")
    .select("id, reporter_id, target_type, target_id, target_user_id, excerpt, reason, status, created_at")
    .eq("status", "open")
    .not("squad_id", "is", null)
    .order("created_at", { ascending: false });
  return (data ?? []) as Report[];
}

export type ReviewDetail = {
  id: string;
  owner_id: string;
  requested_at: string;
  title: string;
  description: string;
  pillars: string[];
  difficulty: number;
  target_value: number;
  unit: string;
  progress: number;
  start_date: string | null;
  deadline: string | null;
  logs: number;
  proofs: { id: string; kind: string; body: string | null; lessons: string[] | null; link_url: string | null; file_path: string | null; file_name: string | null; created_at: string }[];
  approvals: number;
  /** How many squad mates must agree: one for difficulty 1 to 3, two above. */
  needed: number;
  owner_name: string;
  source: string;
  my_decision: boolean | null;
};

/** A proof file a reviewer may look at, by proof id. Addresses are short-lived. */
export type ProofMedia = Record<string, { url: string; type: "image" | "audio" | "file" }>;

/** Short-lived addresses for the files of some proofs, as the person asking is allowed to open them. */
export async function signProofFiles(proofs: { id: string; file_path: string | null }[]): Promise<ProofMedia> {
  const withFiles = proofs.filter((p): p is { id: string; file_path: string } => Boolean(p.file_path));
  if (!withFiles.length) return {};
  const { supabase } = await getSession();
  const { data } = await supabase.storage.from("proofs").createSignedUrls(withFiles.map((p) => p.file_path), 3600);
  const media: ProofMedia = {};
  withFiles.forEach((p, i) => {
    const url = data?.[i]?.signedUrl;
    if (url) media[p.id] = { url, type: mediaType(p.file_path) };
  });
  return media;
}

/** Every request in the squad that still waits for this person's answer, with the proof to look at. */
export async function getPendingReviews(): Promise<{ reviews: ReviewDetail[]; media: ProofMedia }> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("pending_reviews");
  // Before its database file is run there is nothing to answer from here; the review page still works.
  if (error || !Array.isArray(data)) return { reviews: [], media: {} };
  const reviews = data as ReviewDetail[];
  return { reviews, media: await signProofFiles(reviews.flatMap((r) => r.proofs)) };
}

export async function getReviewDetail(id: string): Promise<ReviewDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { supabase } = await getSession();
  const { data } = await supabase.rpc("peer_review_detail", { p_user_challenge_id: id });
  if (!data) return null;
  const detail = data as ReviewDetail;
  // Before the one-tap database file is run, a request needs two squad mates, as it always did.
  return { ...detail, needed: detail.needed ?? 2, owner_name: detail.owner_name ?? "", source: detail.source ?? "user" };
}

export type Duel = {
  id: string;
  challenger_id: string;
  opponent_id: string;
  title: string;
  description: string;
  pillar: Pillar;
  duration_days: number;
  difficulty: number;
  status: "pending" | "active" | "declined" | "cancelled" | "finished";
  start_date: string | null;
  deadline: string | null;
  winner_id: string | null;
  outcome: "first_to_finish" | "ahead_at_deadline" | "forfeit" | "draw" | null;
  finished_at: string | null;
  created_at: string;
  challenger_pct: number;
  opponent_pct: number;
  /** Only for the two people in the duel. */
  target_value: number | null;
  unit: string | null;
  my_challenge: string | null;
};

/** The squad's duels, newest first. Loading them also settles any that are past their deadline. */
export async function getDuels(ctx: SquadContext): Promise<Duel[]> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("squad_duels");
  if (error) throw new Error("Duels could not be loaded.");
  return ((data ?? []) as Duel[])
    .filter((d) => isPillar(d.pillar) && !ctx.blocked.includes(d.challenger_id) && !ctx.blocked.includes(d.opponent_id))
    .map((d) => ({ ...d, target_value: d.target_value === null ? null : Number(d.target_value) }));
}

export type ProofPicture = { id: string; url: string; challengeId: string; title: string; source: string; date: string };

/** The photos a person gave as proof for challenges they went on to verify, newest first. Only ever their own. */
export async function getProofPictures(limit = 12): Promise<ProofPicture[]> {
  const { supabase, user } = await getSession();
  const { data } = await supabase
    .from("proofs")
    .select("id, file_path, created_at, user_challenge:user_challenges!inner(id, status, challenge:challenges!inner(title, source))")
    .eq("user_id", user.id)
    .in("kind", ["photo", "screenshot"])
    .eq("user_challenge.status", "completed")
    .order("created_at", { ascending: false })
    .limit(limit * 2);
  const rows = ((data ?? []) as unknown as { id: string; file_path: string | null; created_at: string; user_challenge: { id: string; challenge: { title: string; source: string } } }[])
    .filter((r) => r.file_path && mediaType(r.file_path) === "image")
    .slice(0, limit);
  const media = await signProofFiles(rows);
  return rows.flatMap((r) => (media[r.id] ? [{ id: r.id, url: media[r.id].url, challengeId: r.user_challenge.id, title: r.user_challenge.challenge.title, source: r.user_challenge.challenge.source, date: r.created_at }] : []));
}
