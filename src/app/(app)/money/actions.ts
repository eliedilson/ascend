"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { CATEGORIES, CURRENCIES, EXPENSE_CATEGORIES, MAX_AMOUNT, MONEY_KINDS, MONEY_METHODS } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

export type MoneyResult = { ok: true } | { ok: false; error: string };

const EXPIRED = "Your session has expired. Sign in again.";
const uuid = z.uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const amount = z.number().positive().max(MAX_AMOUNT);

const entrySchema = z
  .object({
    id: uuid.optional(),
    kind: z.enum(MONEY_KINDS),
    amount,
    category: z.string().max(40),
    method: z.enum(MONEY_METHODS),
    note: z.string().trim().max(200),
    spent_on: day,
  })
  .refine((e) => CATEGORIES[e.kind].includes(e.category));

const budgetSchema = z.object({
  currency: z.enum(CURRENCIES),
  month_budget: amount.nullable(),
  categories: z.partialRecord(z.enum(EXPENSE_CATEGORIES), amount.nullable()),
});

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** The database's own sentences (errcode P0001) are shown; anything else gets the fallback. */
function dbMessage(error: { code?: string; message: string }, fallback: string): string {
  if (error.code !== "P0001") return fallback;
  const text = error.message.trim();
  return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
}

function refresh() {
  revalidatePath("/money", "layout");
  revalidatePath("/journey/wealth");
  revalidatePath("/challenges", "layout");
  revalidatePath("/dashboard");
}

/** Adds a line to the money log, or changes one. */
export async function saveEntry(input: unknown): Promise<MoneyResult> {
  const t = await getT();
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("Check the amount, the category and the date, then try again.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { id, note, ...rest } = parsed.data;
  const row = { ...rest, note: note || null };
  const { error } = id
    ? await supabase.from("money_entries").update(row).eq("id", id).eq("user_id", user.id)
    : await supabase.from("money_entries").insert({ ...row, user_id: user.id });
  if (error) {
    // The only rule a careful person can meet here is the date: an entry cannot be for a day that has not come.
    if (error.code === "42501") return { ok: false, error: t("Pick a date that is not in the future.") };
    return { ok: false, error: t(dbMessage(error, "That could not be saved. Try again.")) };
  }
  refresh();
  return { ok: true };
}

export async function deleteEntry(id: string): Promise<MoneyResult> {
  const t = await getT();
  if (!uuid.safeParse(id).success) return { ok: false, error: t("That entry was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.from("money_entries").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, error: t("That could not be removed. Try again.") };
  refresh();
  return { ok: true };
}

/** Records that nothing was spent on a day, or takes that back. */
export async function setQuietDay(date: string, on: boolean): Promise<MoneyResult> {
  const t = await getT();
  if (!day.safeParse(date).success) return { ok: false, error: t("Pick a date.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = on
    ? await supabase.from("money_quiet_days").upsert({ user_id: user.id, day: date }, { onConflict: "user_id,day", ignoreDuplicates: true })
    : await supabase.from("money_quiet_days").delete().eq("user_id", user.id).eq("day", date);
  if (error) {
    if (error.code === "42501") return { ok: false, error: t("Pick a date that is not in the future.") };
    return { ok: false, error: t(dbMessage(error, "That could not be saved. Try again.")) };
  }
  refresh();
  return { ok: true };
}

/** The currency, the month's budget and the limit for each kind of spending. An empty limit removes it. */
export async function saveBudget(input: unknown): Promise<MoneyResult> {
  const t = await getT();
  const parsed = budgetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("Check the amounts, then try again.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { currency, month_budget, categories } = parsed.data;
  const { error } = await supabase.from("money_settings").upsert({ user_id: user.id, currency, month_budget }, { onConflict: "user_id" });
  if (error) return { ok: false, error: t("That could not be saved. Try again.") };
  const keep = Object.entries(categories).filter((c): c is [string, number] => c[1] !== null);
  const drop = Object.entries(categories).filter((c) => c[1] === null).map((c) => c[0]);
  if (drop.length) {
    const removed = await supabase.from("money_category_budgets").delete().eq("user_id", user.id).in("category", drop);
    if (removed.error) return { ok: false, error: t("That could not be saved. Try again.") };
  }
  if (keep.length) {
    const saved = await supabase.from("money_category_budgets").upsert(keep.map(([category, value]) => ({ user_id: user.id, category, amount: value })), { onConflict: "user_id,category" });
    if (saved.error) return { ok: false, error: t("That could not be saved. Try again.") };
  }
  refresh();
  return { ok: true };
}

/** Whether the money log counts days on one running challenge. */
export async function setMoneyLink(userChallengeId: string, on: boolean): Promise<MoneyResult> {
  const t = await getT();
  if (!uuid.safeParse(userChallengeId).success) return { ok: false, error: t("That challenge was not found.") };
  const { supabase, user } = await session();
  if (!user) return { ok: false, error: t(EXPIRED) };
  const { error } = await supabase.rpc("set_auto_import", { p_user_challenge_id: userChallengeId, p_on: on });
  if (error) return { ok: false, error: t(dbMessage(error, "That could not be saved. Try again.")) };
  refresh();
  revalidatePath(`/challenges/${userChallengeId}`);
  return { ok: true };
}
