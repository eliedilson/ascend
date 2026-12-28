import { z } from "zod";
import type { T } from "./i18n/translate";
import { PILLARS } from "./pillars";

export const CADENCES = ["daily", "weekly", "monthly", "quarterly", "annual", "life"] as const;
export const PROOF_TYPES = ["reflection", "photo", "document", "screenshot", "book_summary", "quiz", "link"] as const;
/** Proof types ASCEND AI may choose. The AI quiz is not offered until the coach can run quizzes. */
export const AI_PROOF_TYPES = ["reflection", "photo", "document", "screenshot", "book_summary", "link"] as const;
// Peer verification needs a squad (Phase 3), so plans use self or proof for now.
export const PLAN_VERIFICATION_LEVELS = ["self", "proof"] as const;

export const PROOF_LABELS: Record<(typeof PROOF_TYPES)[number] | "voice", string> = {
  reflection: "Written reflection",
  photo: "Photo",
  document: "Document",
  screenshot: "Screenshot",
  book_summary: "Book summary",
  quiz: "AI quiz",
  link: "Deliverable link",
  // Recorded with one button on a challenge, never chosen as a challenge's kind of proof.
  voice: "Voice note",
};

/** The longest voice note, in seconds. */
export const VOICE_MAX_SECONDS = 60;
/** How long a recording is kept after its challenge is closed, in days. */
export const VOICE_KEPT_DAYS = 30;

/** The length of a voice note, read from the name it was stored under ("voice-note-42s.webm"). */
export function voiceSeconds(fileName: string | null): number | null {
  const m = fileName?.match(/-(\d{1,2})s\./);
  return m ? Number(m[1]) : null;
}
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** How many squad mates must confirm a squad-verified challenge: one, or two when it is hard. */
export const approvalsNeeded = (difficulty: number): number => (difficulty >= 4 ? 2 : 1);

/** What a stored proof file is, from its name. */
export function mediaType(path: string): "image" | "audio" | "file" {
  if (/\.(jpe?g|png|webp)$/i.test(path)) return "image";
  if (/\.(webm|m4a|mp4|ogg|mp3)$/i.test(path)) return "audio";
  return "file";
}

export const DIFFICULTY_LABELS = ["", "Gentle", "Steady", "Demanding", "Hard", "Extreme"] as const;
export const BASE_XP: Record<number, number> = { 1: 50, 2: 100, 3: 200, 4: 400, 5: 800 };

/** A challenge's length, e.g. "30 days". English has always said "days" here, even for one; other languages get their singular. */
export function daysLabel(days: number, t: T): string {
  return t.locale === "en" ? `${days} days` : t.n(days, "{n} day", "{n} days", { n: String(days) });
}

/**
 * A word that means different things in different places ("Home" the page and "Home" the kind of dream).
 * English shows the word itself; other languages look up their own entry, written "word (hint)".
 */
export function tx(t: T, text: string, hint: string): string {
  return t.locale === "en" ? text : t(`${text} (${hint})`);
}

/** A starter challenge as the user sees and edits it before accepting. */
export const planChallengeSchema = z
  .object({
    title: z.string().trim().min(3, "Give the challenge a title.").max(120),
    description: z.string().trim().max(2000),
    pillars: z.array(z.enum(PILLARS)).min(1, "Pick at least one pillar.").max(3),
    difficulty: z.number().int().min(1).max(5),
    cadence: z.enum(CADENCES),
    target_value: z.number().positive("The target must be greater than zero.").max(1_000_000_000),
    unit: z.string().trim().min(1, "Add a unit, e.g. workouts.").max(40),
    duration_days: z.number().int().min(1).max(3650),
    proof_type: z.enum(PROOF_TYPES),
    verification_level: z.enum(PLAN_VERIFICATION_LEVELS),
    goal_link: z.string().trim().max(300),
    tag: z.enum(["revenue", "budget", "workout", "sleep", "gratitude", "service", "book", "none"]).nullish(),
  })
  .transform((c) => ({
    ...c,
    pillars: [...new Set(c.pillars)],
    // Self-verification is only available on low-difficulty challenges.
    verification_level: c.difficulty > 2 ? ("proof" as const) : c.verification_level,
  }));
export type PlanChallenge = z.infer<typeof planChallengeSchema>;

const score = z.number().min(0).max(9).transform((n) => Math.round(n));

export const planSchema = z.object({
  mission_statement: z.string().trim().min(10).max(600),
  starting_scores: z.object({
    wealth: score,
    body: score,
    mind: score,
    spirit: score,
    heart: score,
    freedom: score,
  }),
  challenges: z.array(planChallengeSchema).min(1).max(5),
});
export type Plan = z.infer<typeof planSchema>;

/** A question the person may skip: stored empty, read back as an empty string. */
const optionalAnswer = z
  .string()
  .trim()
  .max(2000)
  .nullish()
  .transform((v) => v ?? "");

/** What a starting plan needs: what the person wants, how things are now and their hours. The rest is optional. */
export const answersSchema = z.object({
  who_am_i: optionalAnswer,
  who_i_become: optionalAnswer,
  financial_freedom: optionalAnswer,
  biggest_dreams: z.string().trim().min(1).max(2000),
  skills_to_develop: optionalAnswer,
  habits_to_build: optionalAnswer,
  rating_body: z.number().int().min(1).max(10),
  rating_spirit: z.number().int().min(1).max(10),
  rating_heart: z.number().int().min(1).max(10),
  rating_finances: z.number().int().min(1).max(10),
  hours_per_week: z.number().int().min(1).max(80),
  past_obstacles: optionalAnswer,
});
export type Answers = z.infer<typeof answersSchema>;

export function distinctPillars(challenges: Pick<PlanChallenge, "pillars">[]): number {
  return new Set(challenges.flatMap((c) => c.pillars)).size;
}
