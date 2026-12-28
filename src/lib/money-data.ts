import "server-only";

import { challengeText } from "@/lib/challenge-text";
import { getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { todayIso } from "@/lib/dates";
import { isCurrency, daysInMonth, moneyCountsOn, shiftMonth, type Currency } from "@/lib/money";
import { summarize, type MoneyEntry, type MonthSummary } from "@/lib/money-report";

export type MoneySettings = { currency: Currency; month_budget: number | null };
export type MoneyMonth = {
  month: string;
  today: string;
  settings: MoneySettings;
  categoryBudgets: Record<string, number>;
  entries: MoneyEntry[];
  quietDays: string[];
  summary: MonthSummary;
  /** Whether the person has ever written anything down. */
  started: boolean;
};

/** Before the database file for the money log is run, its tables do not exist. */
const missing = (code: string | undefined) => code === "42P01" || code === "PGRST205";
const ENTRY = "id, kind, amount, category, method, note, spent_on, created_at";

/** One month of a person's money log, or null when the money log is not set up in the database yet. */
export async function getMoneyMonth(month: string): Promise<MoneyMonth | null> {
  const { supabase, user } = await getSession();
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const before = shiftMonth(month, -1);
  const [settings, budgets, entries, quiet, previous, any] = await Promise.all([
    supabase.from("money_settings").select("currency, month_budget").eq("user_id", user.id).maybeSingle(),
    supabase.from("money_category_budgets").select("category, amount").eq("user_id", user.id),
    supabase.from("money_entries").select(ENTRY).eq("user_id", user.id).gte("spent_on", first).lte("spent_on", last).order("spent_on", { ascending: false }).order("created_at", { ascending: false }).limit(2000),
    supabase.from("money_quiet_days").select("day").eq("user_id", user.id).gte("day", first).lte("day", last),
    supabase.from("money_entries").select("kind, amount, category").eq("user_id", user.id).gte("spent_on", `${before}-01`).lt("spent_on", first).limit(2000),
    supabase.from("money_entries").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  if (missing(entries.error?.code) || missing(settings.error?.code)) return null;
  const failed = settings.error ?? budgets.error ?? entries.error ?? quiet.error ?? previous.error;
  if (failed) throw new Error("Your money log could not be loaded.");

  const rows = ((entries.data ?? []) as unknown as (Omit<MoneyEntry, "amount"> & { amount: number | string })[]).map((e) => ({ ...e, amount: Number(e.amount) }));
  const prior = ((previous.data ?? []) as { kind: MoneyEntry["kind"]; amount: number | string; category: string }[]).map((e) => ({ ...e, amount: Number(e.amount) }));
  const categoryBudgets = Object.fromEntries(((budgets.data ?? []) as { category: string; amount: number | string }[]).map((b) => [b.category, Number(b.amount)]));
  const currency = isCurrency(settings.data?.currency) ? settings.data.currency : "AOA";
  const budget = settings.data?.month_budget == null ? null : Number(settings.data.month_budget);
  const quietDays = ((quiet.data ?? []) as { day: string }[]).map((q) => q.day);
  const today = todayIso();
  return {
    month,
    today,
    settings: { currency, month_budget: budget },
    categoryBudgets,
    entries: rows,
    quietDays,
    summary: summarize(month, rows, quietDays, today, budget, categoryBudgets, prior.length ? prior : null),
    started: (any.count ?? 0) > 0 || quietDays.length > 0,
  };
}

export type LinkedChallenge = { id: string; title: string; unit: string; progress: number; target: number; deadline: string | null; counts: boolean; auto: boolean; source: string; tag: string | null };

/** The person's running Financial challenges, and whether the money log counts days on each. */
export async function getMoneyChallenges(): Promise<LinkedChallenge[]> {
  const { supabase, user } = await getSession();
  const t = await getT();
  const { data } = await supabase
    .from("user_challenges")
    .select("id, progress, deadline, auto_import, challenge:challenges!inner(title, unit, target_value, pillars, tag, source)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("deadline", { ascending: true });
  type Row = { id: string; progress: number | string; deadline: string | null; auto_import: boolean; challenge: { title: string; unit: string; target_value: number | string; pillars: string[]; tag: string | null; source: string } };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.challenge.pillars.includes("wealth"))
    .map((r) => ({
      id: r.id,
      title: challengeText(r.challenge, r.challenge.title, t),
      unit: challengeText(r.challenge, r.challenge.unit, t),
      progress: Number(r.progress),
      target: Number(r.challenge.target_value),
      deadline: r.deadline,
      counts: moneyCountsOn(r.challenge.tag, r.challenge.unit),
      auto: r.auto_import,
      source: r.challenge.source,
      tag: r.challenge.tag,
    }));
}

/** This month's spending for the Financial pillar page: a number and nothing else. Null when unused or not set up. */
export async function getMoneyGlance(): Promise<{ currency: Currency; spent: number; daysTracked: number; month: string } | null> {
  const month = todayIso().slice(0, 7);
  const data = await getMoneyMonth(month).catch(() => null);
  if (!data) return null;
  return { currency: data.settings.currency, spent: data.summary.spent, daysTracked: data.summary.daysTracked, month };
}
