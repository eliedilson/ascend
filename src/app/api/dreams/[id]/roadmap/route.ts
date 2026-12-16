import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { generateRoadmap, libraryRoadmap, type DreamInput } from "@/lib/ai/dreams";
import type { DreamCategory, Roadmap } from "@/lib/dreams";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 120;

const DAILY_LIMIT = 30;

/**
 * Builds (or rebuilds) the roadmap of one of the caller's dreams. ASCEND AI writes it when it
 * is available; otherwise it is built from the member's own numbers, so this never blocks.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getT();
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: t("That dream was not found.") }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });

  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [{ data: row }, { data: profile }, { data: active }, { count }] = await Promise.all([
    supabase.from("dreams").select("title, description, category, target_date, currency, estimated_cost, saved_amount, monthly_saving").eq("id", id).maybeSingle(),
    supabase.from("profiles").select("mission_statement, hours_per_week, level").eq("id", user.id).single(),
    supabase.from("user_challenges").select("challenge:challenges!inner(title)").eq("user_id", user.id).eq("status", "active"),
    supabase.from("ai_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since),
  ]);
  if (!row) return NextResponse.json({ error: t("That dream was not found.") }, { status: 404 });

  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const dream: DreamInput = {
    title: row.title,
    description: row.description,
    category: row.category as DreamCategory,
    target_date: row.target_date,
    currency: row.currency,
    estimated_cost: num(row.estimated_cost),
    saved_amount: Number(row.saved_amount),
    monthly_saving: num(row.monthly_saving),
  };

  let roadmap: Roadmap | null = null;
  if ((count ?? 0) < DAILY_LIMIT) {
    await supabase.from("ai_requests").insert({ user_id: user.id, kind: "dream" });
    try {
      roadmap = await generateRoadmap(dream, {
        mission: profile?.mission_statement ?? null,
        hoursPerWeek: profile?.hours_per_week ?? null,
        level: profile?.level ?? 1,
        active: ((active ?? []) as unknown as { challenge: { title: string } }[]).map((r) => r.challenge.title),
      });
    } catch (error) {
      console.error("[dreams/roadmap] ASCEND AI unavailable, using the built-in roadmap:", error instanceof Error ? error.message : error);
    }
  }
  const fallback = roadmap === null;
  roadmap ??= libraryRoadmap(dream, t);

  const { error } = await supabase.rpc("apply_roadmap", {
    p_dream: id,
    p_roadmap: roadmap,
    p_source: fallback ? "library" : "ai",
    p_milestones: roadmap.milestones.map((m) => ({ percent: m.percent, title: m.title, description: m.description })),
  });
  if (error) {
    console.error("[dreams/roadmap]", error);
    return NextResponse.json({ error: t("The roadmap could not be saved. Try again.") }, { status: 500 });
  }

  revalidatePath(`/dreams/${id}`);
  revalidatePath("/dreams");
  return NextResponse.json({ ok: true, fallback });
}
