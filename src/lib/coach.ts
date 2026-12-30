import { z } from "zod";
import { PILLARS, type Pillar } from "./pillars";

// ───────────────────────────── Notifications ─────────────────────────────
export const NOTIFICATION_TYPES = [
  "deadline",
  "streak_risk",
  "verification_request",
  "verification_result",
  "partner",
  "ai_suggestion",
  "squad_activity",
  "report_ready",
  "achievement",
  "announcement",
  "first_week",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
/** Notifications about payments and premium dates. They have no setting of their own: always shown in the app, not emailed by default. */
export const PREMIUM_NOTIFICATION_TYPES = ["premium_receipt", "premium_approved", "premium_rejected", "premium_voided", "premium_changed", "premium_ending", "premium_ended"] as const;
/** Every kind a notification can be. */
export type AnyNotificationType = NotificationType | (typeof PREMIUM_NOTIFICATION_TYPES)[number];

export const NOTIFICATION_META: Record<NotificationType, { label: string; hint: string; emailDefault: boolean }> = {
  deadline: { label: "Deadline reminders", hint: "Three days before, one day before and on the day.", emailDefault: true },
  streak_risk: { label: "Streak at risk", hint: "When the week is nearly over and nothing is verified yet.", emailDefault: true },
  verification_request: { label: "Verification requests", hint: "A squad mate asks you to verify their challenge.", emailDefault: true },
  verification_result: { label: "Verification results", hint: "Your squad verified your challenge or sent it back.", emailDefault: false },
  partner: { label: "Accountability partner", hint: "Partner requests, a missed check-in or a missed deadline.", emailDefault: true },
  ai_suggestion: { label: "New AI suggestions", hint: "Next steps after you finish a challenge.", emailDefault: false },
  squad_activity: { label: "Squad activity", hint: "New posts, comments on your posts, new missions and squad invites.", emailDefault: false },
  report_ready: { label: "Reports ready", hint: "Your weekly and monthly reports.", emailDefault: true },
  achievement: { label: "Badges and level-ups", hint: "When you earn a badge or reach a new level.", emailDefault: false },
  announcement: { label: "ASCEND announcements", hint: "Occasional news from the ASCEND team.", emailDefault: false },
  first_week: { label: "First-week notes", hint: "One short note a day in your first week, only on a day you have not logged yet. They stop after day 7.", emailDefault: false },
};

export type Notification = {
  id: string;
  type: AnyNotificationType;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
};

export const prefsSchema = z
  .array(z.object({ type: z.enum(NOTIFICATION_TYPES), in_app: z.boolean(), email: z.boolean(), push: z.boolean() }))
  .max(NOTIFICATION_TYPES.length);
export type NotificationPref = z.infer<typeof prefsSchema>[number];

// ───────────────────────────── Badges ─────────────────────────────
export type Badge = { id: string; name: string; description: string; icon: string; pillar: Pillar | null; earned_at: string | null };
export type Celebration = { badges: Badge[]; level: { level: number; title: string; frame: string | null; mission: string | null } | null; inSquad: boolean };

// ───────────────────────────── Reports ─────────────────────────────
const pillarNumbers = z.object(Object.fromEntries(PILLARS.map((p) => [p, z.number()])) as Record<Pillar, z.ZodNumber>);

/** The facts of a report. Always computed from the database, never written by the AI. */
export const reportStatsSchema = z.object({
  completed: z.array(z.object({ title: z.string(), pillars: z.array(z.enum(PILLARS)), xp: z.number(), level: z.string() })),
  failed: z.array(z.object({ title: z.string(), pillars: z.array(z.enum(PILLARS)), note: z.string().nullable() })),
  xp: z.number(),
  pillar_gains: pillarNumbers,
  pillar_scores: pillarNumbers,
  streak_weeks: z.number(),
  active_days: z.number(),
  days: z.number(),
  logs: z.number(),
  books: z.array(z.string()),
  // Monthly only; private to the owner.
  money: z
    .object({ wealth_completed: z.number(), dreams: z.array(z.object({ title: z.string(), saved: z.number(), cost: z.number().nullable(), currency: z.string() })) })
    .nullable(),
  overdue: z.array(z.string()),
});
export type ReportStats = z.infer<typeof reportStatsSchema>;

const text = z.string().trim().min(1).max(700);
export const weeklyNarrativeSchema = z.object({
  summary: z.string().trim().min(1).max(1500),
  patterns: z.array(text).max(5),
  priorities: z.array(text).length(3),
});
export const monthlyNarrativeSchema = z.object({
  summary: z.string().trim().min(1).max(1500),
  pillars: z.array(z.object({ pillar: z.enum(PILLARS), note: text })).max(6),
  financial: z.string().trim().max(1000),
  learning: z.string().trim().max(1000),
  consistency: z.string().trim().max(1000),
  reconsider: z.array(text).max(5),
  roadmap: z.array(text).min(1).max(5),
});
export type WeeklyNarrative = z.infer<typeof weeklyNarrativeSchema>;
export type MonthlyNarrative = z.infer<typeof monthlyNarrativeSchema>;

export type Report = {
  id: string;
  kind: "weekly" | "monthly";
  period_start: string;
  period_end: string;
  stats: ReportStats;
  narrative: WeeklyNarrative | MonthlyNarrative;
  source: "ai" | "library";
  created_at: string;
};

/** Monday of the week containing the date, in UTC. */
export function weekStart(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}
export function shiftDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function shiftMonths(iso: string, months: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}
/** Last day of the period that starts on `start`. */
export function periodEnd(kind: "weekly" | "monthly", start: string): string {
  return kind === "weekly" ? shiftDays(start, 6) : shiftDays(shiftMonths(start, 1), -1);
}

// ───────────────────────────── Coach chat ─────────────────────────────
/** What is shown of an attachment afterwards: its name and whether it was a picture or a document. */
export type AttachmentInfo = { kind: "image" | "text"; name: string };
export type CoachMessage = { id: string; role: "user" | "assistant"; content: string; source: "user" | "ai" | "library"; created_at: string; attachments?: AttachmentInfo[] | null };

/** Limits for what can be attached to one message to ASCEND AI. */
export const MAX_ATTACHMENTS = 4;
export const MAX_ATTACHMENT_TEXT = 20_000;
/** Base64 characters of one picture after it was made smaller on the device (about 630 KB), so four fit in one request. */
export const MAX_IMAGE_BASE64 = 850_000;

/** Only the name and kind of each stored attachment: the text of a document stays on the server. */
export function attachmentInfo(value: unknown): AttachmentInfo[] | null {
  if (!Array.isArray(value)) return null;
  const list = value.flatMap((a) => (a && typeof a === "object" && typeof (a as { name?: unknown }).name === "string" && ((a as { kind?: unknown }).kind === "image" || (a as { kind?: unknown }).kind === "text") ? [{ kind: (a as AttachmentInfo).kind, name: (a as AttachmentInfo).name }] : []));
  return list.length ? list : null;
}
export type Conversation = { id: string; title: string; updated_at: string };

export const STARTER_QUESTIONS = [
  "What should I focus on this week?",
  "Am I making progress toward my financial goals?",
  "How can I turn my business idea into a real business?",
  "Which books should I read next?",
  "What keeps getting in my way?",
];

// ───────────────────────────── Quiz ─────────────────────────────
export type QuizQuestion = { question: string; options: string[] };

/** The built-in recall quiz, used when ASCEND AI cannot write one. The database stores the same wording on the proof. */
export const RECALL_QUESTIONS = [
  "What is the book’s central idea, in your own words?",
  "Which chapter, story or example stayed with you most, and why?",
  "Name one idea in the book you disagree with or doubt, and say why.",
  "What is one thing you will do differently because of this book?",
  "Who would you recommend it to, and what would you tell them first?",
] as const;
