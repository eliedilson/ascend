"use server";

import { PAY_KINDS } from "@/lib/premium-limits";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { askWithInfo } from "@/lib/ai/starter-plan";
import { currentAiOrder } from "@/lib/ai/choice";
import { AI_PROVIDER_NAMES, aiKeys, describeAiError, rawAiError } from "@/lib/ai/client";
import { CHALLENGE_TAGS } from "@/lib/challenge-schema";
import { PILLARS } from "@/lib/pillars";
import { CADENCES, PROOF_TYPES } from "@/lib/plan";
import { emailConfigured, sendOnboardingReminder, sendTestEmail, type ReminderWording } from "@/lib/email";
import { isLocale } from "@/lib/i18n/config";
import { runDailyJob } from "@/lib/jobs";
import { siteOrigin } from "@/lib/origin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };
export type AdminResult<T = object> = ({ ok: true } & T) | Fail;

const uuid = z.uuid();
const NOT_FOUND: Fail = { ok: false, error: "That was not found." };

/** The database decides who is an admin; every function below refuses anyone else. */
async function call<T = unknown>(fn: string, args: Record<string, unknown>, fallback: string): Promise<AdminResult<{ data: T }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (error.code === "P0001") {
      const text = error.message.trim();
      return { ok: false, error: text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".") };
    }
    if (error.code === "42501") return { ok: false, error: "Only ASCEND admins can do that." };
    return { ok: false, error: fallback };
  }
  revalidatePath("/admin", "layout");
  return { ok: true, data: data as T };
}
const done = (r: AdminResult<{ data: unknown }>): AdminResult => (r.ok ? { ok: true } : r);

export async function setSuspended(userId: string, suspend: boolean, reason: string): Promise<AdminResult> {
  if (!uuid.safeParse(userId).success) return NOT_FOUND;
  const text = z.string().trim().max(300).safeParse(reason);
  if (!text.success) return { ok: false, error: "Keep the reason under 300 characters." };
  return done(await call("admin_set_suspended", { p_user: userId, p_suspend: suspend, p_reason: text.data }, "The account could not be updated. Try again."));
}

export async function setCommunityHidden(userId: string, hide: boolean, reason: string): Promise<AdminResult> {
  if (!uuid.safeParse(userId).success) return NOT_FOUND;
  const text = z.string().trim().max(300).safeParse(reason);
  if (!text.success) return { ok: false, error: "Keep the reason under 300 characters." };
  const result = await call("admin_set_community_hidden", { p_user: userId, p_hide: hide, p_reason: text.data }, "The account could not be updated. Try again.");
  if (result.ok) revalidatePath("/community", "layout");
  return done(result);
}

export async function setAdmin(userId: string, grant: boolean): Promise<AdminResult> {
  if (!uuid.safeParse(userId).success) return NOT_FOUND;
  return done(await call("admin_set_admin", { p_user: userId, p_grant: grant }, "Admin access could not be changed. Try again."));
}

export async function resolveReport(id: string, remove: boolean): Promise<AdminResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  const result = await call("admin_resolve_report", { p_report: id, p_remove: remove }, "The report could not be closed. Try again.");
  if (result.ok) revalidatePath("/squad");
  return done(result);
}

const templateInput = z
  .object({
    id: z.uuid().nullable(),
    title: z.string().trim().min(3, "Give the template a title of at least 3 characters.").max(120),
    description: z.string().trim().max(2000),
    pillars: z.array(z.enum(PILLARS)).min(1, "Pick at least one pillar.").max(3, "Pick at most three pillars."),
    difficulty: z.number().int().min(1).max(5),
    cadence: z.enum(CADENCES),
    target_value: z.number().positive("The target must be greater than zero.").max(1_000_000_000),
    unit: z.string().trim().min(1, "Add a unit, e.g. workouts.").max(40),
    duration_days: z.number().int().min(1, "Give it at least one day.").max(3650),
    proof_type: z.enum(PROOF_TYPES),
    verification_level: z.enum(["self", "proof", "peer"]),
    min_level: z.number().int().min(1).max(10),
    tag: z.enum(["auto", ...CHALLENGE_TAGS, "none"]),
  })
  .refine((t) => t.verification_level !== "self" || t.difficulty <= 2, { message: "Self-verification is only available up to difficulty 2." });

export async function saveTemplate(input: unknown): Promise<AdminResult> {
  const parsed = templateInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const t = parsed.data;
  const result = await call(
    "admin_save_template",
    {
      p_id: t.id,
      p_title: t.title,
      p_description: t.description,
      p_pillars: t.pillars,
      p_difficulty: t.difficulty,
      p_cadence: t.cadence,
      p_target: t.target_value,
      p_unit: t.unit,
      p_days: t.duration_days,
      p_proof: t.proof_type,
      p_verification: t.verification_level,
      p_min_level: t.min_level,
      p_tag: t.tag === "auto" ? null : t.tag,
    },
    "The template could not be saved. Try again.",
  );
  if (result.ok) revalidatePath("/challenges");
  return done(result);
}

export async function retireTemplate(id: string, retire: boolean): Promise<AdminResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  const result = await call("admin_retire_template", { p_id: id, p_retire: retire }, "The template could not be updated. Try again.");
  if (result.ok) revalidatePath("/challenges");
  return done(result);
}

export async function removeTemplate(id: string): Promise<AdminResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  const result = await call("admin_remove_template", { p_id: id }, "The template could not be removed. Try again.");
  if (result.ok) revalidatePath("/challenges");
  return done(result);
}

const announcement = z.object({
  title: z.string().trim().min(3, "Give the announcement a title of at least 3 characters.").max(120),
  body: z.string().trim().min(10, "Write a message of at least 10 characters.").max(500),
  link: z.string().trim().max(200),
});

export async function announce(input: unknown): Promise<AdminResult<{ sent: number }>> {
  const parsed = announcement.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const result = await call<number>("admin_announce", { p_title: parsed.data.title, p_body: parsed.data.body, p_link: parsed.data.link || null }, "The announcement could not be sent. Try again.");
  return result.ok ? { ok: true, sent: Number(result.data) } : result;
}

/** Picks which provider answers ASCEND AI. The keys stay in the server's settings; only the choice is stored. */
export async function setAiProvider(choice: unknown): Promise<AdminResult> {
  const parsed = z.enum(["auto", "anthropic", "openai", "gemini"]).safeParse(choice);
  if (!parsed.success) return { ok: false, error: "Choose automatic, Anthropic, OpenAI or Gemini." };
  if (parsed.data !== "auto" && !aiKeys()[parsed.data]) {
    return { ok: false, error: `This server has no ${AI_PROVIDER_NAMES[parsed.data]} key yet. Add it in the hosting settings and redeploy first.` };
  }
  const result = await call("set_ai_provider", { p_provider: parsed.data }, "The AI provider could not be changed. If the newest database file has not been run yet, run it first.");
  if (!result.ok) return result;
  revalidatePath("/admin/system");
  return { ok: true };
}

/** Sends one tiny request to the AI provider so an admin can see whether it answers. */
export async function testAi(): Promise<AdminResult<{ provider: string; ms: number; instead: string | null; failed: string[] }>> {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (isAdmin !== true) return { ok: false, error: "Only ASCEND admins can do that." };
  const started = Date.now();
  try {
    const { info } = await askWithInfo(z.object({ ok: z.boolean() }), "Reply with ok set to true.", "You are a health check. Answer exactly as asked.", { fresh: true });
    // When the chosen provider failed and the other one answered, say so, with the provider's own words.
    const instead = info.failed.length ? rawAiError(info.failed[0].error) : null;
    if (instead) console.error("[admin/test-ai] first provider failed:", instead);
    return { ok: true, provider: AI_PROVIDER_NAMES[info.provider], ms: Date.now() - started, instead, failed: info.failed.map((f) => AI_PROVIDER_NAMES[f.provider]) };
  } catch (error) {
    const { status, message } = describeAiError(error);
    const raw = rawAiError(error);
    console.error("[admin/test-ai]", raw);
    // Admins see the provider's own words: that is what tells a missing credit from a bad key or model.
    const others = (await currentAiOrder().catch(() => [])).length - 1;
    return { ok: false, error: `${status === 500 ? "The AI provider answered, but not in the expected form. Try again." : message} Provider said: ${raw}${others === 1 ? " The other provider was tried too and also failed." : others > 1 ? " The other providers were tried too and also failed." : ""}` };
  }
}

async function adminSession() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.rpc("is_platform_admin");
  return data === true ? user : null;
}

/** Runs the daily job now, exactly as the schedule would, and records it as started by an admin. */
export async function runJobNow(): Promise<AdminResult<{ summary: string }>> {
  if (!(await adminSession())) return { ok: false, error: "Only ASCEND admins can do that." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not set on the server, so the job cannot run." };
  const { ok, summary } = await runDailyJob(admin, await siteOrigin(), "admin");
  revalidatePath("/admin", "layout");
  if (!ok) return { ok: false, error: summary.error ?? "The job failed." };
  const parts = [`reminders checked for ${summary.people ?? 0} ${summary.people === 1 ? "person" : "people"}`, `${summary.imported ?? 0} app imports`];
  parts.push(summary.pushed === "not configured" ? "push not set up" : `${summary.pushed ?? 0} pushes`);
  parts.push(summary.emails === "not configured" ? "email not set up" : `${summary.sent ?? 0} emails sent, ${summary.failed ?? 0} failed`);
  return { ok: true, summary: parts.join(" · ") };
}

/** Sends a test email to the admin's own sign-in address. */
export async function sendTestEmailToMe(): Promise<AdminResult<{ detail: string }>> {
  const user = await adminSession();
  if (!user) return { ok: false, error: "Only ASCEND admins can do that." };
  if (!user.email) return { ok: false, error: "Your account has no email address." };
  const result = await sendTestEmail(user.email, await siteOrigin());
  return result.ok ? { ok: true, detail: `${result.detail} Check the inbox for ${user.email}.` } : { ok: false, error: result.detail };
}

export async function resolveError(id: string, resolved: boolean): Promise<AdminResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  return done(await call("admin_resolve_error", { p_error: id, p_resolved: resolved }, "The error could not be updated. Try again."));
}

/** Answers a piece of feedback: the person is notified and the feedback is marked done. */
export async function replyFeedback(id: string, reply: string): Promise<AdminResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  const text = z.string().trim().min(2, "Write the answer first.").max(1000, "Keep the answer under 1000 characters.").safeParse(reply);
  if (!text.success) return { ok: false, error: text.error.issues[0]?.message ?? "That was not valid." };
  return done(await call("admin_reply_feedback", { p_id: id, p_reply: text.data }, "The answer could not be sent. If the answering database file has not been run yet, run it first."));
}

export async function resolveFeedback(id: string, isDone: boolean): Promise<AdminResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  return done(await call("admin_resolve_feedback", { p_id: id, p_done: isDone }, "The feedback could not be updated. Try again."));
}

// ───────────────────────────── Premium (manual payments) ─────────────────────────────
const reason = z.string().trim().min(3, "Give a reason of at least 3 characters.").max(500, "Keep the reason under 500 characters.");

/** Approves a waiting receipt for the given number of months, or rejects it with a reason the member sees. */
export async function decidePayment(input: unknown): Promise<AdminResult> {
  const parsed = z
    .discriminatedUnion("approve", [
      z.object({ id: z.uuid(), approve: z.literal(true), months: z.number().int().min(1, "Premium is given for 1 to 36 months.").max(36, "Premium is given for 1 to 36 months.") }),
      z.object({ id: z.uuid(), approve: z.literal(false), reason }),
    ])
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message?.startsWith("Invalid") ? "That was not valid." : (parsed.error.issues[0]?.message ?? "That was not valid.") };
  const d = parsed.data;
  const result = await call(
    "admin_decide_payment",
    d.approve ? { p_id: d.id, p_approve: true, p_reason: null, p_months: d.months } : { p_id: d.id, p_approve: false, p_reason: d.reason, p_months: null },
    "The payment could not be updated. Try again.",
  );
  if (result.ok) revalidatePath("/premium", "layout");
  return done(result);
}

/** Takes back an approval. The time it added is removed from the member's premium. */
export async function voidPayment(id: string, why: string): Promise<AdminResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  const text = reason.safeParse(why);
  if (!text.success) return { ok: false, error: text.error.issues[0].message };
  const result = await call("admin_void_payment", { p_id: id, p_reason: text.data }, "The payment could not be voided. Try again.");
  if (result.ok) revalidatePath("/premium", "layout");
  return done(result);
}

export type PremiumMember = { id: string; username: string; display_name: string | null; until: string | null; /** Their premium date is still ahead. */ active: boolean };
/** Finds one member by their exact username, with their premium date. */
export async function findPremiumMember(username: string): Promise<AdminResult<{ member: PremiumMember }>> {
  const name = z.string().trim().min(1).max(60).safeParse(username);
  if (!name.success) return { ok: false, error: "Type a username." };
  const result = await call<Omit<PremiumMember, "active"> | null>("admin_premium_member", { p_username: name.data }, "The member could not be looked up. Try again.");
  if (!result.ok) return result;
  if (!result.data) return { ok: false, error: "Nobody has that username. Type it exactly, without the @." };
  return { ok: true, member: { ...result.data, active: !!result.data.until && new Date(result.data.until).getTime() > Date.now() } };
}

/**
 * Gives or extends one member's premium until the end of the given day (UTC). An empty
 * day, or one that has passed, ends it. The member is found by their exact username.
 */
export async function setPremium(input: unknown): Promise<AdminResult<{ username: string; until: string | null }>> {
  const parsed = z
    .object({ username: z.string().trim().min(1, "Type a username.").max(60), day: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")]), reason })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message?.startsWith("Invalid") ? "That was not valid." : (parsed.error.issues[0]?.message ?? "That was not valid.") };
  const d = parsed.data;
  let until: string | null = null;
  if (d.day) {
    const end = new Date(`${d.day}T23:59:59Z`);
    if (Number.isNaN(end.getTime())) return { ok: false, error: "Pick a date." };
    if (end.getTime() > Date.now()) until = end.toISOString();
  }
  const found = await findPremiumMember(d.username);
  if (!found.ok) return found;
  const result = await call("admin_set_premium", { p_user: found.member.id, p_until: until, p_reason: d.reason }, "Premium could not be changed. Try again.");
  if (!result.ok) return result;
  revalidatePath("/premium", "layout");
  return { ok: true, username: found.member.username, until };
}

const planInput = z.object({
  id: z.uuid().nullable(),
  name: z.string().trim().min(1, "Give the plan a name.").max(60, "Keep the name under 60 characters."),
  months: z.number().int().min(1, "A plan lasts 1 to 36 months.").max(36, "A plan lasts 1 to 36 months."),
  price: z.number().positive("The price must be greater than zero.").max(9_999_999_999, "That price is too large."),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Write the currency as three letters, such as EUR."),
  active: z.boolean(),
  sort: z.number().int().min(-1000).max(1000),
});

export async function savePlan(input: unknown): Promise<AdminResult> {
  const parsed = planInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message?.startsWith("Invalid") ? "Fill in the name, the months, the price and the currency." : (parsed.error.issues[0]?.message ?? "That was not valid.") };
  const p = parsed.data;
  const result = await call(
    "admin_save_plan",
    { p_id: p.id, p_name: p.name, p_months: p.months, p_price: p.price, p_currency: p.currency, p_active: p.active, p_sort: p.sort },
    "The plan could not be saved. Try again.",
  );
  if (result.ok) revalidatePath("/premium", "layout");
  return done(result);
}

const payMethodInput = z.object({
  id: z.uuid().nullable(),
  kind: z.enum(PAY_KINDS, "Choose the kind of payment."),
  label: z.string().trim().max(60, "Keep the name under 60 characters."),
  holder: z.string().trim().min(2, "Write the name the account is in.").max(80, "Keep the account name under 80 characters."),
  number: z.string().trim().min(5, "Write the number.").max(60, "That number is too long."),
  note: z.string().trim().max(200, "Keep the note under 200 characters."),
  active: z.boolean(),
  sort: z.number().int().min(-1000).max(1000),
});

export async function savePayMethod(input: unknown): Promise<AdminResult> {
  const parsed = payMethodInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message?.startsWith("Invalid") ? "Fill in the kind, the account name and the number." : (parsed.error.issues[0]?.message ?? "That was not valid.") };
  const m = parsed.data;
  const result = await call(
    "admin_save_pay_method",
    { p_id: m.id, p_kind: m.kind, p_label: m.label, p_holder: m.holder, p_number: m.number, p_note: m.note, p_active: m.active, p_sort: m.sort },
    "The way to pay could not be saved. Has its database file been run?",
  );
  if (result.ok) revalidatePath("/premium", "layout");
  return done(result);
}

export async function deletePayMethod(id: string): Promise<AdminResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  const result = await call("admin_delete_pay_method", { p_id: id }, "The way to pay could not be removed. Try again.");
  if (result.ok) revalidatePath("/premium", "layout");
  return done(result);
}

export async function savePremiumConfig(input: unknown): Promise<AdminResult> {
  const parsed = z
    .object({
      enabled: z.boolean(),
      instructions: z.string().trim().max(3000, "Keep the payment instructions under 3,000 characters."),
      whatsapp: z.string().trim().max(30, "Write the WhatsApp number with its country code, 8 to 15 digits."),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message?.startsWith("Invalid") ? "That was not valid." : (parsed.error.issues[0]?.message ?? "That was not valid.") };
  const c = parsed.data;
  const result = await call("admin_save_premium_config", { p_enabled: c.enabled, p_instructions: c.instructions, p_whatsapp: c.whatsapp }, "The settings could not be saved. Try again.");
  if (result.ok) revalidatePath("/", "layout");
  return done(result);
}

/**
 * Emails people who have not finished their first questions: everyone who can be reminded now,
 * or one person. The database decides who that is (at most two reminders each, a week apart).
 */
export async function sendOnboardingReminders(userId?: string): Promise<AdminResult<{ sent: number; failed: number }>> {
  const user = await adminSession();
  if (!user) return { ok: false, error: "Only ASCEND admins can do that." };
  if (userId !== undefined && !uuid.safeParse(userId).success) return NOT_FOUND;
  if (!emailConfigured()) return { ok: false, error: "Email is not set up: RESEND_API_KEY or EMAIL_FROM is missing on the server." };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not set on the server, so reminders cannot be sent." };
  const { data, error } = await admin.rpc("onboarding_reminder_batch", { p_user: userId ?? null, p_limit: 100 });
  if (error) {
    return { ok: false, error: ["PGRST202", "42883"].includes(error.code ?? "") ? "Run the onboarding reminders database file first." : "The list of people could not be read. Try again." };
  }
  const people = (data ?? []) as { user_id: string; email: string; locale: string; name: string; stop_token: string }[];
  if (!people.length) return { ok: false, error: userId ? "This person cannot be reminded right now." : "Nobody can be reminded right now." };
  const origin = await siteOrigin();
  // The wording an admin saved, per language. Before that database file is run there is none, and the built-in text is used.
  const { data: saved } = await admin.rpc("email_template_overrides", { p_key: "onboarding_reminder" });
  const wording = new Map(((saved ?? []) as ({ locale: string } & ReminderWording)[]).map((w) => [w.locale, w]));
  const sent: string[] = [];
  for (const p of people) {
    const locale = isLocale(p.locale) ? p.locale : "pt";
    if (await sendOnboardingReminder(p.email, { name: p.name, stopToken: p.stop_token }, origin, locale, wording.get(locale) ?? null)) sent.push(p.user_id);
  }
  if (sent.length) await admin.rpc("mark_onboarding_reminders", { p_admin: user.id, p_ids: sent });
  revalidatePath("/admin", "layout");
  if (!sent.length) return { ok: false, error: "The email provider refused every message. Check the email settings on the System page." };
  return { ok: true, sent: sent.length, failed: people.length - sent.length };
}

const wordingSchema = z.object({
  locale: z.enum(["en", "pt"]),
  subject: z.string().trim().min(5, "Write a subject of 5 to 120 characters.").max(120, "Write a subject of 5 to 120 characters."),
  greeting: z.string().trim().min(2, "Write a greeting of 2 to 80 characters.").max(80, "Write a greeting of 2 to 80 characters."),
  body: z.string().trim().min(20, "Write a message of 20 to 1200 characters.").max(1200, "Write a message of 20 to 1200 characters."),
  button: z.string().trim().min(2, "Write a button text of 2 to 40 characters.").max(40, "Write a button text of 2 to 40 characters."),
});

/** Saves an admin's own wording for the onboarding reminder in one language. */
export async function saveReminderWording(input: { locale: string; subject: string; greeting: string; body: string; button: string }): Promise<AdminResult> {
  const parsed = wordingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the text and try again." };
  const w = parsed.data;
  return done(
    await call(
      "admin_save_email_template",
      { p_key: "onboarding_reminder", p_locale: w.locale, p_subject: w.subject, p_greeting: w.greeting, p_body: w.body, p_button: w.button },
      "The email could not be saved. Try again.",
    ),
  );
}

/** Goes back to the built-in wording for one language. */
export async function resetReminderWording(locale: string): Promise<AdminResult> {
  if (locale !== "en" && locale !== "pt") return NOT_FOUND;
  return done(await call("admin_reset_email_template", { p_key: "onboarding_reminder", p_locale: locale }, "The email could not be reset. Try again."));
}
