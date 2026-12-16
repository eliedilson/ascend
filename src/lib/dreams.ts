import { z } from "zod";
import type { T } from "./i18n/translate";
import { planChallengeSchema } from "./plan";

export const DREAM_CATEGORIES = ["car", "home", "business", "travel", "skill", "financial", "project", "other"] as const;
export type DreamCategory = (typeof DREAM_CATEGORIES)[number];

export const DREAM_CATEGORY_LABELS: Record<DreamCategory, string> = {
  car: "Car or vehicle",
  home: "Home",
  business: "Company or business",
  travel: "Travel or experience",
  skill: "Skill or language",
  financial: "Financial independence",
  project: "Creative or personal project",
  other: "Something else",
};

export const MILESTONE_PERCENTS = [25, 50, 75, 100] as const;
export const VISIBILITIES = ["private", "squad", "public"] as const;

const optionalMoney = z.number().min(0, "Amounts cannot be negative.").max(999_999_999_999).nullable();

export const dreamFormSchema = z.object({
  title: z.string().trim().min(3, "Give your dream a name.").max(120),
  description: z.string().trim().max(2000),
  category: z.enum(DREAM_CATEGORIES),
  target_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.")
    .nullable(),
  visibility: z.enum(VISIBILITIES),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter currency code, e.g. USD."),
  estimated_cost: optionalMoney,
  saved_amount: z.number().min(0, "Amounts cannot be negative.").max(999_999_999_999),
  monthly_saving: optionalMoney,
});
export type DreamForm = z.infer<typeof dreamFormSchema>;

const line = z.string().trim().min(1).max(400);
const amount = z.number().min(0).max(999_999_999_999);

/** The roadmap as stored on a dream. Everything the page shows comes from this shape. */
export const roadmapSchema = z.object({
  feasibility: z.object({
    summary: z.string().trim().min(1).max(1500),
    strengths: z.array(line).max(6),
    challenges: z.array(line).max(6),
  }),
  skills: z.array(line).max(10),
  cost: z.object({
    one_time_items: z.array(z.object({ label: z.string().trim().min(1).max(120), amount })).max(12),
    ongoing_items: z.array(z.object({ label: z.string().trim().min(1).max(120), amount_per_year: amount })).max(12),
    notes: z.string().trim().max(1000),
  }),
  money_plan: z.object({
    applies: z.boolean(),
    monthly_saving_suggestion: amount,
    income_ideas: z.array(line).max(6),
    summary: z.string().trim().max(1500),
  }),
  scenarios: z
    .array(
      z.object({
        key: z.enum(["conservative", "realistic", "ambitious"]),
        months: z.number().int().min(1).max(600),
        summary: z.string().trim().min(1).max(500),
      }),
    )
    .length(3),
  milestones: z
    .array(
      z.object({
        percent: z.union([z.literal(25), z.literal(50), z.literal(75), z.literal(100)]),
        title: z.string().trim().min(3).max(160),
        description: z.string().trim().max(1000),
        challenges: z.array(planChallengeSchema).max(3),
      }),
    )
    .length(4),
});
export type Roadmap = z.infer<typeof roadmapSchema>;

export const SCENARIO_LABELS = { conservative: "Conservative", realistic: "Realistic", ambitious: "Ambitious" } as const;

/** Pass `t` to format the amount for the person's language. */
export function formatMoney(value: number, currency: string, t?: T): string {
  const intl = !t || t.locale === "en" ? "en" : t.intl;
  try {
    return new Intl.NumberFormat(intl, { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${Math.round(value).toLocaleString(intl)} ${currency}`;
  }
}

/** Pass `t` to get the length in the person's language. */
export function formatMonths(months: number, t?: T): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (!t) {
    if (months < 12) return `${months} month${months === 1 ? "" : "s"}`;
    return `${years} year${years === 1 ? "" : "s"}${rest ? ` ${rest} mo` : ""}`;
  }
  if (months < 12) return t.n(months, "{n} month", "{n} months");
  return rest ? t.n(years, "{n} year {rest} mo", "{n} years {rest} mo", { rest }) : t.n(years, "{n} year", "{n} years");
}
