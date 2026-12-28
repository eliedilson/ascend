import { z } from "zod";
import { PILLARS } from "./pillars";
import { CADENCES, PROOF_TYPES } from "./plan";

/** Proof types a user can pick today. The AI quiz arrives with the coach. */
export const SELECTABLE_PROOF_TYPES = PROOF_TYPES.filter((p) => p !== "quiz");
export const FILE_PROOF_TYPES = ["photo", "document", "screenshot"] as const;
export const VISIBILITIES = ["private", "squad", "public"] as const;

/** What a challenge counts toward. Badges are awarded from this, never from the wording. */
export const CHALLENGE_TAGS = ["revenue", "budget", "workout", "sleep", "gratitude", "service", "book"] as const;
export type ChallengeTag = (typeof CHALLENGE_TAGS)[number];
export const TAG_LABELS: Record<ChallengeTag, string> = {
  revenue: "Revenue earned",
  budget: "Following a budget",
  workout: "Workouts",
  sleep: "Sleep routine",
  gratitude: "Gratitude or reflection",
  service: "Serving others",
  book: "Books read",
};
/** "auto" lets ASCEND pick a starting tag from the title and unit; "none" means it counts toward no badge. */
export const TAG_CHOICES = ["auto", ...CHALLENGE_TAGS, "none"] as const;
export const isChallengeTag = (value: unknown): value is ChallengeTag => CHALLENGE_TAGS.includes(value as ChallengeTag);

export const CADENCE_LABELS: Record<(typeof CADENCES)[number], string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly mission",
  annual: "Annual mission",
  life: "Life mission",
};

export const challengeFormSchema = z
  .object({
    title: z.string().trim().min(3, "Give the challenge a title of at least 3 characters.").max(120),
    description: z.string().trim().max(2000),
    pillars: z.array(z.enum(PILLARS)).min(1, "Pick at least one pillar.").max(3, "Pick at most three pillars."),
    difficulty: z.number().int().min(1).max(5),
    cadence: z.enum(CADENCES),
    target_value: z.number().positive("The target must be greater than zero.").max(1_000_000_000),
    unit: z.string().trim().min(1, "Add a unit, e.g. workouts.").max(40),
    duration_days: z.number().int().min(1, "Give it at least one day.").max(3650),
    proof_type: z.enum(PROOF_TYPES),
    verification_level: z.enum(["self", "proof", "peer"]),
    visibility: z.enum(VISIBILITIES),
    goal_link: z.string().trim().max(300),
    tag: z.enum(TAG_CHOICES),
  })
  .refine((c) => c.verification_level !== "self" || c.difficulty <= 2, {
    path: ["verification_level"],
    message: "Self-verification is only available up to difficulty 2.",
  });
export type ChallengeFormValues = z.infer<typeof challengeFormSchema>;

export const logSchema = z.object({
  amount: z.number().positive("Enter an amount greater than zero.").max(1_000_000_000),
  note: z.string().trim().max(500),
  logged_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
});

const lesson = z.string().trim().min(3, "Write each lesson in at least a few words.").max(300);

export const proofSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("reflection"), body: z.string().trim().min(50, "Write at least 50 characters.").max(6000) }),
  z.object({
    kind: z.enum(["book_summary", "quiz"]),
    body: z.string().trim().min(100, "Write a summary of at least 100 characters.").max(6000),
    lessons: z.tuple([lesson, lesson, lesson]),
  }),
  z.object({
    kind: z.literal("link"),
    link_url: z.url("Enter a full link starting with https://").max(500).refine((u) => /^https?:\/\//i.test(u), "Enter a full link starting with https://"),
    body: z.string().trim().max(6000).optional(),
  }),
  z.object({
    kind: z.enum(FILE_PROOF_TYPES),
    file_path: z.string().min(1).max(300),
    file_name: z.string().min(1).max(200),
    body: z.string().trim().max(6000).optional(),
  }),
  // A recording of up to a minute. Its length travels in the file's name.
  z.object({
    kind: z.literal("voice"),
    file_path: z.string().min(1).max(300).regex(/\.(webm|m4a|ogg|mp3)$/),
    file_name: z.string().regex(/^voice-note-([1-9]|[1-5]\d|60)s\.(webm|m4a|ogg|mp3)$/),
  }),
]);
export type ProofInput = z.infer<typeof proofSchema>;

export type CompletionResult = {
  xp_awarded: number;
  base_xp: number;
  peer_bonus_pct?: number;
  streak_weeks: number;
  streak_bonus_pct: number;
  pillar_points: number;
  pillars: string[];
  new_xp: number;
  old_level: number;
  new_level: number;
  blocking_pillars: string[];
  /** Personal records this verification set, already worded for display. */
  records?: { label: string; text: string }[];
};
