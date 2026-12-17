"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { askWithInfo } from "@/lib/ai/starter-plan";
import { currentAiOrder } from "@/lib/ai/choice";
import { AI_PROVIDER_NAMES, aiKeys, describeAiError, rawAiError } from "@/lib/ai/client";
import { CHALLENGE_TAGS } from "@/lib/challenge-schema";
import { PILLARS } from "@/lib/pillars";
import { CADENCES, PROOF_TYPES } from "@/lib/plan";
import { sendTestEmail } from "@/lib/email";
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
