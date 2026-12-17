import "server-only";

import { challengeText } from "./challenge-text";
import { getSession } from "./data";
import { getT } from "./i18n/server";
import { roadmapSchema, type DreamCategory, type Roadmap } from "./dreams";

export type Dream = {
  id: string;
  title: string;
  description: string;
  category: DreamCategory;
  target_date: string | null;
  visibility: "private" | "squad" | "public";
  vision_image_path: string | null;
  currency: string;
  estimated_cost: number | null;
  saved_amount: number;
  monthly_saving: number | null;
  roadmap: Roadmap | null;
  roadmap_source: "ai" | "library" | null;
  roadmap_generated_at: string | null;
  status: "active" | "achieved" | "archived";
  progress: number;
  achieved_at: string | null;
  created_at: string;
  imageUrl: string | null;
};

export type LinkedChallenge = { user_challenge_id: string; title: string; status: string };
export type Milestone = {
  id: string;
  percent: number;
  title: string;
  description: string;
  completed_at: string | null;
  linked: LinkedChallenge[];
};

const COLUMNS =
  "id, title, description, category, target_date, visibility, vision_image_path, currency, estimated_cost, saved_amount, monthly_saving, roadmap, roadmap_source, roadmap_generated_at, status, progress, achieved_at, created_at";

type Raw = Omit<Dream, "imageUrl" | "roadmap" | "estimated_cost" | "saved_amount" | "monthly_saving"> & {
  roadmap: unknown;
  estimated_cost: number | string | null;
  saved_amount: number | string;
  monthly_saving: number | string | null;
};

function shape(row: Raw, imageUrl: string | null): Dream {
  const roadmap = row.roadmap ? roadmapSchema.safeParse(row.roadmap) : null;
  return {
    ...row,
    estimated_cost: row.estimated_cost === null ? null : Number(row.estimated_cost),
    saved_amount: Number(row.saved_amount),
    monthly_saving: row.monthly_saving === null ? null : Number(row.monthly_saving),
    roadmap: roadmap?.success ? roadmap.data : null,
    imageUrl,
  };
}

/** The caller's dreams, newest first, each with a short-lived link to its private vision image. */
export async function getDreams(): Promise<Dream[]> {
  const { supabase, user } = await getSession();
  const { data, error } = await supabase.from("dreams").select(COLUMNS).eq("user_id", user.id).order("created_at", { ascending: false });
  if (error) throw new Error("Your dreams could not be loaded.");
  const rows = (data ?? []) as unknown as Raw[];

  const paths = rows.map((r) => r.vision_image_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("dreams").createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  return rows.map((r) => shape(r, r.vision_image_path ? (urls.get(r.vision_image_path) ?? null) : null));
}

export type DreamDetail = { dream: Dream; milestones: Milestone[]; linkable: { id: string; title: string; status: string }[] };

export async function getDream(id: string): Promise<DreamDetail | null> {
  const [{ supabase, user }, t] = await Promise.all([getSession(), getT()]);
  const { data } = await supabase.from("dreams").select(COLUMNS).eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!data) return null;
  const row = data as unknown as Raw;

  const [{ data: milestoneRows }, { data: linkRows }, { data: challengeRows }, signed] = await Promise.all([
    supabase.from("dream_milestones").select("id, percent, title, description, completed_at").eq("dream_id", id).order("percent"),
    supabase
      .from("dream_milestone_challenges")
      .select("milestone_id, user_challenge_id, milestone:dream_milestones!inner(dream_id), uc:user_challenges!inner(status, challenge:challenges!inner(title, source))")
      .eq("milestone.dream_id", id),
    supabase.from("user_challenges").select("id, status, challenge:challenges!inner(title, source)").eq("user_id", user.id).in("status", ["draft", "active"]).order("created_at", { ascending: false }),
    row.vision_image_path ? supabase.storage.from("dreams").createSignedUrl(row.vision_image_path, 3600) : null,
  ]);

  const links = (linkRows ?? []) as unknown as { milestone_id: string; user_challenge_id: string; uc: { status: string; challenge: { title: string; source: string } } }[];
  const linkedIds = new Set(links.map((l) => l.user_challenge_id));
  const milestones: Milestone[] = (milestoneRows ?? []).map((m) => ({
    ...m,
    linked: links.filter((l) => l.milestone_id === m.id).map((l) => ({ user_challenge_id: l.user_challenge_id, title: challengeText(l.uc.challenge, l.uc.challenge.title, t), status: l.uc.status })),
  }));
  const linkable = ((challengeRows ?? []) as unknown as { id: string; status: string; challenge: { title: string; source: string } }[])
    .filter((c) => !linkedIds.has(c.id))
    .map((c) => ({ id: c.id, title: challengeText(c.challenge, c.challenge.title, t), status: c.status }));

  return { dream: shape(row, signed?.data?.signedUrl ?? null), milestones, linkable };
}

export type SharedDream = { id: string; user_id: string; title: string; category: string; progress: number; status: string };

/** Dreams squad mates chose to share: title and progress only, never money. */
export async function getSquadDreams(): Promise<SharedDream[]> {
  const { supabase, user } = await getSession();
  const { data } = await supabase.from("squad_dreams").select("id, user_id, title, category, progress, status").neq("user_id", user.id).order("progress", { ascending: false });
  return (data ?? []) as SharedDream[];
}
