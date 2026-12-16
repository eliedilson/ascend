import "server-only";

import { z } from "zod";
import { MILESTONE_PERCENTS, roadmapSchema, type DreamCategory, type Roadmap } from "../dreams";
import type { T } from "../i18n/translate";
import { planChallengeSchema, type PlanChallenge } from "../plan";
import type { Pillar } from "../pillars";
import { ASCEND_GUARDRAILS } from "./client";
import { PlanGenerationError, aiChallenge, ask } from "./starter-plan";
import { enforce } from "./suggestions";

export type DreamInput = {
  title: string;
  description: string;
  category: DreamCategory;
  target_date: string | null;
  currency: string;
  estimated_cost: number | null;
  saved_amount: number;
  monthly_saving: number | null;
};

export type DreamContext = {
  mission: string | null;
  hoursPerWeek: number | null;
  level: number;
  active: string[];
};

// ───────────────────────────── ASCEND AI ─────────────────────────────

const aiRoadmap = z.object({
  feasibility: z.object({
    summary: z.string().describe("3-5 honest sentences: what makes this realistic, what makes it hard, and what it depends on. Never discouraging, never a guarantee."),
    strengths: z.array(z.string()).describe("2-4 things already working in the person's favour."),
    challenges: z.array(z.string()).describe("2-4 real obstacles to plan for."),
  }),
  skills: z.array(z.string()).describe("4-8 skills or areas of knowledge the dream requires, each one short line."),
  cost: z.object({
    one_time_items: z.array(z.object({ label: z.string(), amount: z.number() })).describe("One-time costs in the person's currency. Empty if the dream costs nothing."),
    ongoing_items: z
      .array(z.object({ label: z.string(), amount_per_year: z.number() }))
      .describe("Costs that continue after the dream is reached, per year: insurance, maintenance, fuel, taxes, subscriptions, hosting, etc."),
    notes: z.string().describe("1-2 sentences on what the estimate assumes and what the person should check locally."),
  }),
  money_plan: z.object({
    applies: z.boolean().describe("False when the dream needs no meaningful money."),
    monthly_saving_suggestion: z.number().describe("A monthly amount to set aside, in the person's currency. 0 when it does not apply."),
    income_ideas: z.array(z.string()).describe("0-4 legitimate ways to raise income or free up money: skills, services, selling work, cutting specific costs."),
    summary: z.string().describe("2-4 sentences: save first, buy after. How the monthly amount reaches the total and by when."),
  }),
  scenarios: z
    .array(z.object({ key: z.enum(["conservative", "realistic", "ambitious"]), months: z.number(), summary: z.string() }))
    .describe("Exactly three timelines: conservative, realistic, ambitious. months is the total number of months from today."),
  milestones: z
    .array(
      z.object({
        percent: z.number().describe("25, 50, 75 or 100."),
        title: z.string().describe("What is true when this milestone is reached. At most 100 characters."),
        description: z.string().describe("1-2 sentences on what reaching it involves."),
        challenges: z.array(aiChallenge).describe("1 or 2 measurable challenges that move the person to this milestone."),
      }),
    )
    .describe("Exactly four milestones at 25, 50, 75 and 100 percent, in order."),
});

const SYSTEM = `You are ASCEND AI, the coach inside ASCEND, a platform where a group of friends turn their dreams into structured challenges across six pillars of life (wealth, body, mind, spirit, heart, freedom).

A member has registered a big dream. Build their roadmap.

Feasibility: be honest and respectful. Say what makes it achievable and what makes it hard. Do not flatter, do not discourage, and never promise an outcome.

Cost: give a realistic estimate in the member's own currency, using the figure they gave when they gave one. Always include the costs that continue after the dream is reached (for a car: insurance, maintenance, fuel, taxes). Say what the estimate assumes. These are estimates, not quotes.

Money plan: the plan is to save and earn first, then buy. Never suggest loans, credit cards, financing, leasing beyond their means, borrowing from friends or family, or any debt to fund a lifestyle purchase. Never suggest gambling, leveraged or speculative trading, get-rich-quick schemes or multi-level marketing. If the dream cannot be funded on their numbers in the time they want, say so plainly and offer a longer timeline or a smaller first version instead.

Timelines: three scenarios from today. Base them on the member's saving rate, hours per week and target date. If their target date is not realistic, the realistic scenario should say so.

Milestones: exactly four, at 25, 50, 75 and 100 percent. Each has 1 or 2 challenges that are specific, measurable and provable (a number, a unit, a duration in days). Challenges for early milestones should be difficulty 1-3. Use verification_level "proof" for anything above difficulty 2. Do not repeat challenges the member is already doing.

${ASCEND_GUARDRAILS}`;

function describeDream(dream: DreamInput, ctx: DreamContext): string {
  return JSON.stringify(
    {
      today: new Date().toISOString().slice(0, 10),
      dream: {
        title: dream.title,
        why_and_details: dream.description || "(not given)",
        category: dream.category,
        target_date: dream.target_date ?? "(none set)",
        currency: dream.currency,
        my_estimate_of_the_cost: dream.estimated_cost ?? "(not given: estimate it)",
        already_saved: dream.saved_amount,
        i_can_set_aside_per_month: dream.monthly_saving ?? "(not given)",
      },
      about_me: {
        my_mission: ctx.mission ?? "(not written yet)",
        hours_per_week_for_growth: ctx.hoursPerWeek ?? "(unknown)",
        level: ctx.level,
        challenges_i_am_already_doing: ctx.active,
      },
    },
    null,
    2,
  );
}

const money = (n: number) => Math.min(999_999_999_999, Math.max(0, Math.round(n)));

export async function generateRoadmap(dream: DreamInput, ctx: DreamContext): Promise<Roadmap> {
  const raw = await ask(aiRoadmap, `${describeDream(dream, ctx)}\n\nBuild the roadmap for this dream.`, SYSTEM);

  const byPercent = new Map(raw.milestones.map((m) => [Math.round(m.percent), m]));
  const ordered = [...raw.milestones].sort((a, b) => a.percent - b.percent);
  const scenario = (key: "conservative" | "realistic" | "ambitious") => raw.scenarios.find((s) => s.key === key);

  const parsed = roadmapSchema.safeParse({
    feasibility: {
      summary: raw.feasibility.summary.slice(0, 1500),
      strengths: raw.feasibility.strengths.slice(0, 6).map((s) => s.slice(0, 400)),
      challenges: raw.feasibility.challenges.slice(0, 6).map((s) => s.slice(0, 400)),
    },
    skills: raw.skills.slice(0, 10).map((s) => s.slice(0, 400)),
    cost: {
      one_time_items: raw.cost.one_time_items.slice(0, 12).map((i) => ({ label: i.label.slice(0, 120), amount: money(i.amount) })),
      ongoing_items: raw.cost.ongoing_items.slice(0, 12).map((i) => ({ label: i.label.slice(0, 120), amount_per_year: money(i.amount_per_year) })),
      notes: raw.cost.notes.slice(0, 1000),
    },
    money_plan: {
      applies: raw.money_plan.applies,
      monthly_saving_suggestion: money(raw.money_plan.monthly_saving_suggestion),
      income_ideas: raw.money_plan.income_ideas.slice(0, 6).map((s) => s.slice(0, 400)),
      summary: raw.money_plan.summary.slice(0, 1500),
    },
    scenarios: (["conservative", "realistic", "ambitious"] as const).map((key) => ({
      key,
      months: Math.min(600, Math.max(1, Math.round(scenario(key)?.months ?? 0))),
      summary: (scenario(key)?.summary ?? "").slice(0, 500),
    })),
    milestones: MILESTONE_PERCENTS.map((percent, i) => {
      const m = byPercent.get(percent) ?? ordered[i];
      return {
        percent,
        title: (m?.title ?? "").slice(0, 160),
        description: (m?.description ?? "").slice(0, 1000),
        challenges: (m?.challenges ?? [])
          .slice(0, 3)
          .map((c) => enforce(c, []))
          .filter((c): c is PlanChallenge => c !== null),
      };
    }),
  });
  if (!parsed.success) throw new PlanGenerationError("ASCEND AI returned a roadmap that did not meet ASCEND's rules.");
  return parsed.data;
}

// ───────────────────────────── Without AI ─────────────────────────────
// A roadmap built from the member's own numbers and a fixed structure per kind of dream.
// It makes no estimate it cannot stand behind: costs it does not know are left for the member.

type Shape = "money" | "business" | "skill";
const SHAPE: Record<DreamCategory, Shape> = {
  car: "money",
  home: "money",
  travel: "money",
  financial: "money",
  other: "money",
  business: "business",
  skill: "skill",
  project: "skill",
};

const SKILLS: Record<DreamCategory, string[]> = {
  car: ["Budgeting and tracking your spending", "Comparing total cost of ownership, not just the price", "Inspecting and negotiating a purchase", "Basic maintenance knowledge"],
  home: ["Budgeting and steady saving", "Understanding the full cost of owning a home", "Reading contracts and asking for professional advice", "Comparing areas, prices and running costs"],
  travel: ["Budgeting for a fixed goal", "Planning an itinerary and booking early", "Basic phrases of the local language", "Travel documents and insurance"],
  financial: ["Tracking income and expenses", "Building an emergency fund first", "Understanding low-cost, diversified, long-term investing (education, not advice)", "Growing your income through skills"],
  business: ["Talking to customers and understanding their problem", "Selling and pricing", "Basic bookkeeping and cash-flow", "The legal steps to register and run a company where you live", "Building a first simple version"],
  skill: ["A regular practice routine", "Finding good learning material or a teacher", "Getting feedback from people better than you", "Measuring your level honestly"],
  project: ["Breaking a large project into small deliverables", "A weekly work routine", "Getting early feedback", "Finishing and publishing"],
  other: ["Defining exactly what “done” looks like", "Budgeting and steady saving", "Planning in small steps", "Reviewing progress every month"],
};

const ONGOING: Partial<Record<DreamCategory, { label: string; share: number }[]>> = {
  car: [
    { label: "Insurance", share: 0.04 },
    { label: "Maintenance, tyres and repairs", share: 0.03 },
    { label: "Fuel or charging, tax and parking", share: 0.05 },
  ],
  home: [
    { label: "Maintenance and repairs", share: 0.01 },
    { label: "Insurance and property taxes", share: 0.015 },
  ],
};

function challenge(c: {
  title: string;
  description: string;
  pillars: Pillar[];
  difficulty: number;
  target_value: number;
  unit: string;
  duration_days: number;
  proof_type: PlanChallenge["proof_type"];
  cadence?: PlanChallenge["cadence"];
  goal_link: string;
}): PlanChallenge {
  return planChallengeSchema.parse({ cadence: "monthly", verification_level: c.difficulty > 2 ? "proof" : "self", ...c, title: c.title.slice(0, 120) });
}

function monthsBetween(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00Z`);
  const to = new Date(`${toIso}T00:00:00Z`);
  return Math.round((to.getTime() - from.getTime()) / (30.44 * 86_400_000));
}

const clampMonths = (n: number) => Math.min(600, Math.max(1, Math.round(n)));

export function libraryRoadmap(dream: DreamInput, t: T, today: string = new Date().toISOString().slice(0, 10)): Roadmap {
  const shape = SHAPE[dream.category];
  const name = dream.title.length > 60 ? t("this dream") : `“${dream.title}”`;
  const link = t("A step toward {name}.", { name });
  const cost = dream.estimated_cost && dream.estimated_cost > 0 ? dream.estimated_cost : null;
  const remaining = cost === null ? null : Math.max(0, cost - dream.saved_amount);
  const monthly = dream.monthly_saving && dream.monthly_saving > 0 ? dream.monthly_saving : null;
  const monthsToTarget = dream.target_date ? monthsBetween(today, dream.target_date) : null;
  const monthsBySaving = remaining !== null && monthly ? Math.ceil(remaining / monthly) : null;

  // Timeline: from the member's own saving rate when there is one, else their target date, else a default.
  const realistic = clampMonths(monthsBySaving ?? (monthsToTarget && monthsToTarget > 0 ? monthsToTarget : shape === "skill" ? 12 : 24));
  const basis = monthsBySaving !== null
    ? t("At the monthly amount you entered.")
    : monthsToTarget && monthsToTarget > 0
      ? t("Based on your target date.")
      : t("A typical pace for a dream of this kind — adjust it once you have real numbers.");
  const scenarios: Roadmap["scenarios"] = [
    { key: "conservative", months: clampMonths(realistic * 1.4), summary: t("Leaves room for slow months, surprises and setbacks without giving up.") },
    { key: "realistic", months: realistic, summary: basis },
    { key: "ambitious", months: clampMonths(realistic * 0.75), summary: t("Needs extra income or extra hours every week, sustained the whole way.") },
  ];

  // Money plan.
  const neededPerMonth = remaining !== null && monthsToTarget && monthsToTarget > 0 ? Math.ceil(remaining / monthsToTarget) : null;
  const suggestion = Math.round(neededPerMonth ?? monthly ?? 0);
  const moneyApplies = shape === "money" || cost !== null;
  let moneySummary = t("This dream is mostly built with time and practice, not money.");
  if (moneyApplies) {
    if (remaining === null) {
      moneySummary = t("Add your estimated cost to this dream and ASCEND will work out how much to set aside each month. The plan is always the same: save first, buy after — never borrow for it.");
    } else if (remaining === 0) {
      moneySummary = t("You have already saved the full estimated cost. Keep an extra reserve for the running costs before you commit.");
    } else if (neededPerMonth !== null && monthly && neededPerMonth > monthly * 1.05) {
      moneySummary = t(
        "To reach your target date you would need about {needed} {currency} a month, more than the {monthly} you can set aside now. At your current pace it takes about {months} months. Move the date, raise your income, or start with a smaller version — do not borrow to close the gap.",
        { needed: t.num(neededPerMonth), currency: dream.currency, monthly: t.num(monthly), months: monthsBySaving ?? "" },
      );
    } else if (neededPerMonth !== null) {
      moneySummary = t("Setting aside about {needed} {currency} a month reaches the remaining {remaining} {currency} by your target date. Save first, buy after.", {
        needed: t.num(neededPerMonth),
        currency: dream.currency,
        remaining: t.num(remaining),
      });
    } else if (monthly) {
      moneySummary = t("At {monthly} {currency} a month, the remaining {remaining} {currency} takes about {months} months. Save first, buy after.", {
        monthly: t.num(monthly),
        currency: dream.currency,
        remaining: t.num(remaining),
        months: monthsBySaving ?? "",
      });
    } else {
      moneySummary = t("You still need {remaining} {currency}. Enter how much you can set aside each month, or a target date, to get a monthly figure. Save first, buy after.", {
        remaining: t.num(remaining),
        currency: dream.currency,
      });
    }
  }

  const ongoing = cost !== null ? (ONGOING[dream.category] ?? []).map((o) => ({ label: t("{label} (rule of thumb)", { label: t(o.label) }), amount_per_year: Math.round(cost * o.share) })) : [];

  const strengths = [t("You have written the dream down and given it a shape — most dreams never get that far.")];
  if (dream.saved_amount > 0) strengths.push(t("You have already started saving for it."));
  if (monthly) strengths.push(t("You know how much you can set aside each month."));
  if (dream.target_date) strengths.push(t("You have a target date to plan against."));
  const obstacles = [t("Staying consistent for months when progress feels slow.")];
  if (moneyApplies && cost === null) obstacles.push(t("The real cost is not known yet. Finding it out is the first step."));
  if (moneyApplies) obstacles.push(t("Running costs after you reach it, which are easy to underestimate."));
  if (monthsToTarget !== null && monthsToTarget <= 0) obstacles.push(t("Your target date has passed or is this month. Set a new one."));
  if (shape !== "money") obstacles.push(t("Protecting weekly time for it alongside everything else."));

  const save = (weeks: number) =>
    challenge({
      title: t("Set money aside for {name} every week for {weeks} weeks", { name, weeks }),
      description: t("Move a fixed amount into savings for this dream every week for {weeks} weeks. Log each transfer; the amount stays private.", { weeks }),
      pillars: ["wealth", "freedom"],
      difficulty: 2,
      cadence: "weekly",
      target_value: weeks,
      unit: t("weekly transfers"),
      duration_days: weeks * 7,
      proof_type: "reflection",
      goal_link: link,
    });

  const milestones: Roadmap["milestones"] =
    shape === "money"
      ? [
          {
            percent: 25,
            title: t("The real number is known and saving has started"),
            description: t("You know the full cost, including what it costs to keep, and a quarter of the way is behind you."),
            challenges: [
              challenge({
                title: t("Write the full cost breakdown for {name}", { name }),
                description: t("Research real prices from at least 3 sources and write down every one-time cost and every yearly running cost."),
                pillars: ["wealth", "freedom"],
                difficulty: 1,
                target_value: 3,
                unit: t("sources compared"),
                duration_days: 14,
                proof_type: "reflection",
                goal_link: link,
              }),
              save(8),
            ],
          },
          {
            percent: 50,
            title: t("Halfway funded"),
            description: t("Half of the amount is saved and the habit runs without effort."),
            challenges: [
              challenge({
                title: t("Track every expense for 30 days"),
                description: t("Write down everything you spend for 30 days, then pick one cost to cut and move that money to this dream."),
                pillars: ["wealth"],
                difficulty: 2,
                cadence: "daily",
                target_value: 30,
                unit: t("days tracked"),
                duration_days: 30,
                proof_type: "reflection",
                goal_link: link,
              }),
            ],
          },
          {
            percent: 75,
            title: t("Three quarters there and the options are compared"),
            description: t("Most of the money is saved and you know exactly which option you will choose."),
            challenges: [
              challenge({
                title: t("Compare 3 real options for {name}", { name }),
                description: t("Find 3 concrete options, compare price, running costs and trade-offs, and write down which one you would choose and why."),
                pillars: ["mind", "freedom"],
                difficulty: 2,
                target_value: 3,
                unit: t("options compared"),
                duration_days: 21,
                proof_type: "reflection",
                goal_link: link,
              }),
            ],
          },
          {
            percent: 100,
            title: t("Paid for in full — the dream is real"),
            description: t("The full amount is saved, a reserve for running costs is in place, and you have made it happen without debt."),
            challenges: [
              challenge({
                title: t("Complete the final checklist for {name}", { name }),
                description: t("List every last step (documents, checks, reserve for the first year of running costs) and tick each one off."),
                pillars: ["freedom"],
                difficulty: 3,
                target_value: 1,
                unit: t("checklist completed"),
                duration_days: 30,
                proof_type: "photo",
                goal_link: link,
              }),
            ],
          },
        ]
      : shape === "business"
        ? [
            {
              percent: 25,
              title: t("The idea is tested with real people"),
              description: t("You have spoken to potential customers and know which problem you solve and for whom."),
              challenges: [
                challenge({
                  title: t("Talk to 10 potential customers"),
                  description: t("Have 10 real conversations about the problem you want to solve. Write down what each person said in their own words."),
                  pillars: ["wealth", "heart"],
                  difficulty: 2,
                  target_value: 10,
                  unit: t("conversations"),
                  duration_days: 30,
                  proof_type: "reflection",
                  goal_link: link,
                }),
              ],
            },
            {
              percent: 50,
              title: t("A first version exists and someone has paid for it"),
              description: t("A simple version of the product or service is live and has its first paying customer."),
              challenges: [
                challenge({
                  title: t("Get your first paying customer"),
                  description: t("Build the simplest version someone would pay for and sell it once. Keep the costs low: spend only what you have."),
                  pillars: ["wealth", "freedom"],
                  difficulty: 3,
                  target_value: 1,
                  unit: t("paying customer"),
                  duration_days: 60,
                  proof_type: "screenshot",
                  goal_link: link,
                }),
              ],
            },
            {
              percent: 75,
              title: t("Customers come back and the numbers are tracked"),
              description: t("You have repeat revenue and you know your costs, prices and margins each month."),
              challenges: [
                challenge({
                  title: t("Keep the books for 3 months in a row"),
                  description: t("Record every sale and every cost each month for 3 months, and write one lesson per month."),
                  pillars: ["wealth", "mind"],
                  difficulty: 3,
                  target_value: 3,
                  unit: t("months of books"),
                  duration_days: 92,
                  proof_type: "document",
                  goal_link: link,
                }),
              ],
            },
            {
              percent: 100,
              title: t("The company is registered and running"),
              description: t("It is a real, legally registered business with customers, and it pays its own way."),
              challenges: [
                challenge({
                  title: t("Complete the registration and launch checklist"),
                  description: t("Finish the legal registration where you live and write down your first-year plan. Ask a qualified professional about the legal and tax steps."),
                  pillars: ["freedom", "wealth"],
                  difficulty: 4,
                  target_value: 1,
                  unit: t("checklist completed"),
                  duration_days: 60,
                  proof_type: "document",
                  goal_link: link,
                }),
              ],
            },
          ]
        : [
            {
              percent: 25,
              title: t("The foundation is in place"),
              description: t("You have a routine, good material and the basics under control."),
              challenges: [
                challenge({
                  title: t("Complete 20 focused sessions on {name}", { name }),
                  description: t("Do 20 sessions of at least 30 minutes each. Log every session with what you worked on."),
                  pillars: ["mind"],
                  difficulty: 2,
                  cadence: "weekly",
                  target_value: 20,
                  unit: t("sessions"),
                  duration_days: 42,
                  proof_type: "reflection",
                  goal_link: link,
                }),
              ],
            },
            {
              percent: 50,
              title: t("A first real result exists"),
              description: t("You have produced something concrete that shows your level: a conversation, a piece, a working draft."),
              challenges: [
                challenge({
                  title: t("Produce one real result and share it"),
                  description: t("Make one concrete piece of work that shows where you are now, and show it to at least one person."),
                  pillars: ["mind", "freedom"],
                  difficulty: 3,
                  target_value: 1,
                  unit: t("result shared"),
                  duration_days: 45,
                  proof_type: "link",
                  goal_link: link,
                }),
              ],
            },
            {
              percent: 75,
              title: t("Tested with people who know better"),
              description: t("Someone more experienced has given you feedback and you have acted on it."),
              challenges: [
                challenge({
                  title: t("Get feedback from 3 people and act on it"),
                  description: t("Ask 3 people who are further along for honest feedback. Write down what each said and what you changed."),
                  pillars: ["mind", "heart"],
                  difficulty: 3,
                  target_value: 3,
                  unit: t("feedback rounds"),
                  duration_days: 45,
                  proof_type: "reflection",
                  goal_link: link,
                }),
              ],
            },
            {
              percent: 100,
              title: t("Done — at the level you set out to reach"),
              description: t("You have reached the standard you defined at the start and can show it."),
              challenges: [
                challenge({
                  title: t("Pass your own final test for {name}", { name }),
                  description: t("Define the test that proves you have arrived (an exam, a performance, a finished and published work) and pass it."),
                  pillars: ["mind", "freedom"],
                  difficulty: 4,
                  target_value: 1,
                  unit: t("final test passed"),
                  duration_days: 60,
                  proof_type: "document",
                  goal_link: link,
                }),
              ],
            },
          ];

  return roadmapSchema.parse({
    feasibility: {
      summary:
        `${t("Whether {name} is realistic depends on time, consistency and — where money is involved — the gap between what it costs and what you can set aside.", { name })} ` +
        `${
          monthsBySaving !== null
            ? t.n(monthsBySaving, "On your own numbers it takes about {n} month of steady saving.", "On your own numbers it takes about {n} months of steady saving.", { n: String(monthsBySaving) })
            : t("With the numbers entered so far, a precise answer is not possible yet.")
        } ` +
        t("Nothing here is a guarantee. It is a structure to work through one milestone at a time."),
      strengths: strengths.slice(0, 4),
      challenges: obstacles.slice(0, 4),
    },
    skills: SKILLS[dream.category].map((skill) => t(skill)),
    cost: {
      one_time_items: cost !== null ? [{ label: t("Your estimate"), amount: cost }] : [],
      ongoing_items: ongoing,
      notes:
        cost === null
          ? t("No cost has been entered yet. Research real prices and add your estimate to this dream.")
          : ongoing.length
            ? t("The total is your own estimate. Running costs are rough rules of thumb as a share of the price — get real quotes where you live.")
            : t("The total is your own estimate. List any costs that continue after you reach the dream and plan for them too."),
    },
    money_plan: {
      applies: moneyApplies,
      monthly_saving_suggestion: moneyApplies ? suggestion : 0,
      income_ideas: moneyApplies
        ? [t("Sell a skill you already have as a small service"), t("Cut one recurring cost and redirect it to this dream"), t("Take on a challenge in the Financial pillar to grow your income")]
        : [],
      summary: moneySummary,
    },
    scenarios,
    milestones,
  });
}
