import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { libraryReport, writeReport } from "@/lib/ai/coach";
import { monthStart, periodEnd, shiftDays, shiftMonths, weekStart, type MonthlyNarrative, type WeeklyNarrative } from "@/lib/coach";
import { computeReportStats, getSnapshot } from "@/lib/coach-data";
import { getT } from "@/lib/i18n/server";
import { getPremium } from "@/lib/premium";
import { isFree } from "@/lib/premium-limits";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 120;

const DAILY_LIMIT = 60;
const body = z.object({ kind: z.enum(["weekly", "monthly"]), period: z.enum(["current", "previous"]) });

/** Builds (or refreshes) a weekly or monthly report. The numbers come from the database; the AI only writes the commentary. */
export async function POST(request: NextRequest) {
  const t = await getT();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: t("That request was not valid.") }, { status: 400 });
  const { kind, period } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });

  const today = new Date().toISOString().slice(0, 10);
  const start =
    kind === "weekly" ? (period === "current" ? weekStart(today) : shiftDays(weekStart(today), -7)) : period === "current" ? monthStart(today) : shiftMonths(monthStart(today), -1);
  const end = periodEnd(kind, start);

  const [stats, snapshot] = await Promise.all([computeReportStats(kind, start), getSnapshot()]);
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await supabase.from("ai_requests").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);

  // Where subscriptions are on, the AI-written commentary is part of premium: a free member
  // gets the built-in report, the same one everybody gets when the AI is unavailable.
  const free = isFree(await getPremium());
  let narrative: WeeklyNarrative | MonthlyNarrative | null = null;
  if (!free && (count ?? 0) < DAILY_LIMIT) {
    await supabase.from("ai_requests").insert({ user_id: user.id, kind: "report" });
    try {
      narrative = await writeReport(kind, stats, snapshot, `${start} to ${end}`);
    } catch (error) {
      console.error("[coach/report] ASCEND AI unavailable, using the built-in report:", error instanceof Error ? error.message : error);
    }
  }
  const fallback = narrative === null;
  narrative ??= libraryReport(kind, stats, snapshot, t);

  const { data, error } = await supabase
    .from("ai_reports")
    .upsert(
      { user_id: user.id, kind, period_start: start, period_end: end, stats, narrative, source: fallback ? "library" : "ai", created_at: new Date().toISOString() },
      { onConflict: "user_id,kind,period_start" },
    )
    .select("id")
    .single();
  if (error || !data) {
    console.error("[coach/report]", error);
    return NextResponse.json({ error: t("The report could not be saved. Try again.") }, { status: 500 });
  }
  revalidatePath("/coach");
  return NextResponse.json({ ok: true, id: data.id, fallback, ...(free ? { premium: false } : {}) });
}
