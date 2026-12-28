import "server-only";

import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { AI_PROOF_TYPES, CADENCES, PLAN_VERIFICATION_LEVELS, planChallengeSchema, planSchema, distinctPillars } from "../plan";
import type { Answers, Plan, PlanChallenge } from "../plan";
import { getLocale } from "../i18n/server";
import { PILLARS } from "../pillars";
import { currentAiOrder } from "./choice";
import { AI_MODEL, ASCEND_GUARDRAILS, AiHttpError, GEMINI_MODEL, OPENAI_MODEL, anthropic, geminiKey, isLastingFailure, isProviderFailure, rawAiError, type AiProvider } from "./client";

export class PlanGenerationError extends Error {}

// What the model returns. Ranges are stated in the descriptions and enforced by
// planSchema afterwards, so a response outside them is rejected, never trusted.
export const aiChallenge = z.object({
  title: z.string().describe("Short, concrete and motivating. At most 80 characters."),
  description: z.string().describe("2-3 sentences: exactly what to do and how progress is counted."),
  pillars: z.array(z.enum(PILLARS)).describe("1 or 2 pillars this challenge develops."),
  difficulty: z.number().describe("Integer 1-5. Starter challenges should be 1-3."),
  cadence: z.enum(CADENCES),
  target_value: z.number().describe("The measurable target as a positive number, e.g. 12, 500, 20."),
  unit: z.string().describe("Unit of the target, e.g. 'workouts', 'pages', 'USD revenue', 'days'."),
  duration_days: z.number().describe("Integer number of days from start to deadline, 7-90 for starter challenges."),
  proof_type: z.enum(AI_PROOF_TYPES),
  verification_level: z.enum(PLAN_VERIFICATION_LEVELS).describe("'self' only when difficulty is 1 or 2."),
  goal_link: z.string().describe("One sentence linking this challenge to something the person said they want."),
});

const aiPlan = z.object({
  mission_statement: z
    .string()
    .describe("First-person personal mission statement, 2-3 sentences, built from the person's own words."),
  starting_scores: z
    .object({
      wealth: z.number(),
      body: z.number(),
      mind: z.number(),
      spirit: z.number(),
      heart: z.number(),
      freedom: z.number(),
    })
    .describe("Starting baseline per pillar, integers from 0 to 9."),
  challenges: z.array(aiChallenge).describe("3 to 5 starter challenges covering at least 3 different pillars."),
});

const SYSTEM = `You are ASCEND AI, the coach inside ASCEND, a platform where a group of friends turn their dreams into structured challenges across six pillars of life:
- wealth: financial literacy, budgeting, saving, investing education, sales, entrepreneurship
- body: exercise, mobility, nutrition education, hydration, sleep
- mind: books, languages, programming, critical thinking, public speaking, creativity
- spirit: prayer, meditation, gratitude, reflection, values, purpose, serving others
- heart: communication, emotional intelligence, journaling, family, friendships, leadership
- freedom: dreams and lifestyle goals broken into milestones and steps

A new member has just answered the onboarding questions. Produce their starting plan. Only what they want most, their self-ratings and their hours are always given; other answers are optional and are simply absent when skipped. Work from what is there and do not invent details about them.

Mission statement: write it in the first person, in plain language, from what they actually said. No slogans, no promises of outcomes.

Starting scores (0-9 per pillar): an honest baseline, not a grade. Use their self-ratings (body, spirit, heart and finances, each 1-10) and what their answers show for mind and freedom. A self-rating of 10 maps to about 9, a 5 to about 4, a 1 to 0 or 1. These are deliberately low: scores above 9 are only earned through verified challenges.

Starter challenges (3 to 5, covering at least 3 different pillars):
- Every challenge must connect to something they said they want; state that connection in goal_link.
- Make each one measurable: a number, a unit and a deadline.
- Size the whole set to fit the hours per week they said they can commit, with room to spare. Sustainable beats impressive. Prefer difficulty 1-3.
- If they said what stopped them before, take it seriously: design at least one challenge so that obstacle is less likely to derail it.
- Include their weakest area gently, with a small challenge rather than a heavy one.
- Choose a proof type that genuinely fits (a book gets a book_summary, a workout streak a photo or reflection, revenue a screenshot with sensitive details hidden).

${ASCEND_GUARDRAILS}`;

export function describeAnswers(answers: Answers, spiritualPath: string | null): string {
  // Optional questions the person skipped are left out, so nothing is read into an empty answer.
  const said = Object.fromEntries(
    Object.entries({
      what_i_want_most: answers.biggest_dreams,
      who_i_want_to_become: answers.who_i_become,
      who_i_am_today: answers.who_am_i,
      what_financial_freedom_means_to_me: answers.financial_freedom,
      skills_i_want_to_develop: answers.skills_to_develop,
      habits_i_want_to_build: answers.habits_to_build,
      what_has_stopped_me_before: answers.past_obstacles,
    }).filter(([, value]) => value.trim() !== ""),
  );
  return JSON.stringify(
    {
      ...said,
      self_ratings_1_to_10: {
        fitness_and_health: answers.rating_body,
        spiritual_life: answers.rating_spirit,
        emotional_life: answers.rating_heart,
        finances: answers.rating_finances,
      },
      hours_per_week_i_can_commit: answers.hours_per_week,
      my_spiritual_path: spiritualPath || "not specified",
    },
    null,
    2,
  );
}

const REFUSED = "ASCEND AI could not build a plan from these answers. Try rewording them and generate again.";
const INCOMPLETE = "ASCEND AI returned an incomplete plan. Try again.";

/** OpenAI strict structured outputs: every property required, no extras, no length keywords. */
function strictSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strictSchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "$schema" || key === "minLength" || key === "maxLength") continue;
    out[key] = strictSchema(value);
  }
  if (out.type === "object" && out.properties && typeof out.properties === "object") {
    out.required = Object.keys(out.properties);
    out.additionalProperties = false;
  }
  return out;
}

/** A picture sent along with a question: base64 data and its type. Used for that one answer and not kept. */
export type AiImage = { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string };

async function askOpenAi<T extends z.ZodType>(schema: T, user: string, system: string, timeoutMs: number, images: AiImage[] = []): Promise<z.infer<T>> {
  const response = await fetch(`${(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      max_completion_tokens: 16000,
      messages: [
        { role: "system", content: system },
        { role: "user", content: images.length ? [{ type: "text", text: user }, ...images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mediaType};base64,${i.data}` } }))] : user },
      ],
      response_format: { type: "json_schema", json_schema: { name: "ascend_response", strict: true, schema: strictSchema(z.toJSONSchema(schema)) } },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const failure = (await response.json().catch(() => null)) as { error?: { type?: string } } | null;
    throw new AiHttpError(response.status, failure?.error?.type ?? null);
  }

  const data = (await response.json()) as { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[] };
  const choice = data.choices?.[0];
  if (choice?.message?.refusal || choice?.finish_reason === "content_filter") throw new PlanGenerationError(REFUSED);
  if (choice?.finish_reason !== "stop" || !choice.message?.content) throw new PlanGenerationError(INCOMPLETE);
  try {
    return schema.parse(JSON.parse(choice.message.content));
  } catch {
    throw new PlanGenerationError(INCOMPLETE);
  }
}

/** Gemini reads standard JSON Schema; the length keywords are left out, as for OpenAI. */
function plainSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(plainSchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "$schema" || key === "minLength" || key === "maxLength") continue;
    out[key] = plainSchema(value);
  }
  return out;
}

async function askGemini<T extends z.ZodType>(schema: T, user: string, system: string, timeoutMs: number, images: AiImage[] = []): Promise<z.infer<T>> {
  const base = (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
  const jsonSchema = plainSchema(z.toJSONSchema(schema));
  const deadline = Date.now() + timeoutMs;
  // First with the schema enforced by the provider. If the provider rejects the request itself
  // (a schema feature it does not take), once more with the schema written into the instructions.
  const call = (enforced: boolean) =>
    fetch(`${base}/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: enforced ? system : `${system}\n\nReturn one JSON object only, matching this JSON Schema exactly:\n${JSON.stringify(jsonSchema)}` }] },
        contents: [{ role: "user", parts: [...images.map((i) => ({ inlineData: { mimeType: i.mediaType, data: i.data } })), { text: user }] }],
        generationConfig: { maxOutputTokens: 16000, responseMimeType: "application/json", ...(enforced ? { responseJsonSchema: jsonSchema } : {}) },
      }),
      signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
    });
  type Failure = { error?: { status?: string; message?: string } } | null;
  const failureOf = async (response: Response) => {
    const failure = (await response.json().catch(() => null)) as Failure;
    const message = failure?.error?.message ?? null;
    const code = /api key not valid|api_key_invalid/i.test(message ?? "") ? "invalid_key" : (failure?.error?.status ?? null);
    return new AiHttpError(response.status, code, "Gemini", message);
  };
  let response = await call(true);
  if (response.status === 400) {
    const failure = await failureOf(response);
    if (failure.code === "invalid_key") throw failure;
    response = await call(false);
  }
  if (!response.ok) throw await failureOf(response);

  const data = (await response.json()) as { promptFeedback?: { blockReason?: string }; candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  const candidate = data.candidates?.[0];
  const reason = candidate?.finishReason;
  if (data.promptFeedback?.blockReason || (reason && ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"].includes(reason))) throw new PlanGenerationError(REFUSED);
  const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
  if (reason !== "STOP" || !text) throw new PlanGenerationError(INCOMPLETE);
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    throw new PlanGenerationError(INCOMPLETE);
  }
}

/**
 * Added to every prompt for a Portuguese speaker, so that ASCEND AI answers in their language.
 * The prompts themselves stay in English; nothing is added for English speakers.
 */
const ANSWER_IN_PORTUGUESE = `Language: write everything you return for the person to read in European Portuguese as written in Portugal (not Brazilian Portuguese), addressing them as "tu", warmly and directly. This covers every text field: titles, descriptions, units, summaries, mission statements, notes, replies, quiz questions and options. Keep ids and fixed option values exactly as specified, in English (pillar ids, cadence, proof_type, verification_level, scenario keys and similar). Use the app's Portuguese words: Desafio (challenge), Sonho (dream), Equipa (squad), Missão (mission), Marco (milestone), Roteiro (roadmap), Prova (proof), Sequência (streak), Nível (level), Pilar (pillar), Construtor de Sonhos (Dream Builder), Pontos (XP: always write "pontos", never "XP"). When you name a pillar in text, use its Portuguese name: wealth is "Financeiro", body is "Físico", mind is "Intelectual", spirit is "Espiritual", heart is "Social e Emocional", freedom is "Estilo de Vida e Liberdade".`;

async function askAnthropic<T extends z.ZodType>(schema: T, user: string, system: string, timeoutMs: number, images: AiImage[] = []): Promise<z.infer<T>> {
  const response = await anthropic().messages.parse({
    model: AI_MODEL,
    max_tokens: 16000,
    output_config: { effort: "medium", format: zodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content: images.length ? [...images.map((i) => ({ type: "image" as const, source: { type: "base64" as const, media_type: i.mediaType, data: i.data } })), { type: "text" as const, text: user }] : user }],
  }, { signal: AbortSignal.timeout(timeoutMs), maxRetries: 1 });

  if (response.stop_reason === "refusal") {
    throw new PlanGenerationError(REFUSED);
  }
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new PlanGenerationError(INCOMPLETE);
  }
  return response.parsed_output;
}

/** The routes allow 120 s. Every attempt together must end before that, so the built-in answers can still run. */
const BUDGET_MS = 108_000;
/** A second provider is only tried while there is still time for a real answer. */
const SECOND_TRY_NEEDS_MS = 45_000;
/** After a failure that will not clear by itself (bad key, no credit), that provider is skipped for this long. */
const REST_MS = 60_000;
type Resting = Map<AiProvider, { until: number; error: unknown }>;
// Kept on globalThis: each route is bundled separately, and they must all share what was learned.
const resting: Resting = ((globalThis as { __ascendAiResting?: Resting }).__ascendAiResting ??= new Map());

export type AskInfo = { provider: AiProvider; failed: { provider: AiProvider; error: unknown }[] };

/**
 * Asks the chosen provider and, when that provider itself fails, the others this server
 * has a key for, one after another. A refusal or an unusable answer is never retried elsewhere.
 * `fresh` ignores what earlier requests learned, so the admin test always asks for real.
 */
export async function askWithInfo<T extends z.ZodType>(schema: T, user: string, system: string = SYSTEM, options: { fresh?: boolean; images?: AiImage[] } = {}): Promise<{ data: z.infer<T>; info: AskInfo }> {
  // Outside a request (no cookies to read) there is no language to follow: stay with English.
  const locale = await getLocale().catch(() => "en" as const);
  if (locale === "pt") system = `${system}\n\n${ANSWER_IN_PORTUGUESE}`;

  const started = Date.now();
  const failed: AskInfo["failed"] = [];
  for (const provider of await currentAiOrder()) {
    const rest = resting.get(provider);
    if (rest && !options.fresh && rest.until > Date.now()) {
      failed.push({ provider, error: rest.error });
      continue;
    }
    const left = BUDGET_MS - (Date.now() - started);
    if (failed.length && left < SECOND_TRY_NEEDS_MS) break;
    try {
      const data = provider === "openai" ? await askOpenAi(schema, user, system, left, options.images) : provider === "gemini" ? await askGemini(schema, user, system, left, options.images) : await askAnthropic(schema, user, system, Math.min(left, 100_000), options.images);
      resting.delete(provider);
      if (failed.length) console.warn(`[ai] ${failed.map((f) => f.provider).join(", ")} failed, ${provider} answered instead:`, rawAiError(failed[0].error));
      return { data, info: { provider, failed } };
    } catch (error) {
      if (!isProviderFailure(error)) throw error;
      if (isLastingFailure(error)) resting.set(provider, { until: Date.now() + REST_MS, error });
      failed.push({ provider, error });
    }
  }
  // Report the failure of the provider that was meant to answer.
  throw failed[0].error;
}

export async function ask<T extends z.ZodType>(schema: T, user: string, system: string = SYSTEM, options: { images?: AiImage[] } = {}): Promise<z.infer<T>> {
  return (await askWithInfo(schema, user, system, options)).data;
}

export function clampChallenge(raw: z.infer<typeof aiChallenge>) {
  return {
    ...raw,
    title: raw.title.slice(0, 120),
    pillars: raw.pillars.slice(0, 3),
    difficulty: Math.min(5, Math.max(1, Math.round(raw.difficulty))),
    duration_days: Math.min(3650, Math.max(1, Math.round(raw.duration_days))),
    unit: raw.unit.slice(0, 40),
    goal_link: raw.goal_link.slice(0, 300),
  };
}

export async function generateStarterPlan(answers: Answers, spiritualPath: string | null): Promise<Plan> {
  const raw = await ask(
    aiPlan,
    `Here are my onboarding answers:\n\n${describeAnswers(answers, spiritualPath)}\n\nBuild my starting plan.`,
  );

  const clamp = (n: number) => Math.min(9, Math.max(0, n));
  const parsed = planSchema.safeParse({
    mission_statement: raw.mission_statement.slice(0, 600),
    starting_scores: Object.fromEntries(PILLARS.map((p) => [p, clamp(raw.starting_scores[p])])),
    challenges: raw.challenges.slice(0, 5).map(clampChallenge),
  });

  if (!parsed.success || parsed.data.challenges.length < 3 || distinctPillars(parsed.data.challenges) < 3) {
    throw new PlanGenerationError("ASCEND AI returned a plan that did not meet ASCEND's rules. Try again.");
  }
  return parsed.data;
}

export async function generateReplacementChallenge(
  answers: Answers,
  spiritualPath: string | null,
  current: PlanChallenge[],
  replaceIndex: number,
): Promise<PlanChallenge> {
  const replaced = current[replaceIndex];
  const raw = await ask(
    z.object({ challenge: aiChallenge }),
    `Here are my onboarding answers:\n\n${describeAnswers(answers, spiritualPath)}\n\n` +
      `My current starter challenges are:\n${JSON.stringify(
        current.map((c) => ({ title: c.title, pillars: c.pillars })),
        null,
        2,
      )}\n\n` +
      `I do not want the challenge titled ${JSON.stringify(replaced.title)}. Suggest one different starter challenge ` +
      `to replace it, in the ${replaced.pillars.join(" / ")} pillar, that does not overlap with the others.`,
  );

  const parsed = planChallengeSchema.safeParse(clampChallenge(raw.challenge));
  if (!parsed.success) {
    throw new PlanGenerationError("ASCEND AI returned a challenge that did not meet ASCEND's rules. Try again.");
  }
  return parsed.data;
}
