import "server-only";

import { z } from "zod";
import { monthlyNarrativeSchema, weeklyNarrativeSchema, type MonthlyNarrative, type QuizQuestion, type ReportStats, type WeeklyNarrative } from "../coach";
import type { Snapshot } from "../coach-data";
import { PILLARS, PILLAR_META, type Pillar } from "../pillars";
import { ASCEND_GUARDRAILS } from "./client";
import { PlanGenerationError, ask } from "./starter-plan";

const label = (p: Pillar) => PILLAR_META[p].label;

function describeSnapshot(s: Snapshot): string {
  return JSON.stringify(
    {
      today: new Date().toISOString().slice(0, 10),
      name: s.name,
      mission: s.mission ?? "(not written)",
      hours_per_week_for_growth: s.hoursPerWeek ?? "(unknown)",
      level: `${s.level} (${s.levelTitle})`,
      xp: s.xp,
      next_level: s.next ? { title: s.next.title, xp_to_go: s.next.xpToGo, needs_every_pillar_at: s.next.minPillarScore, pillars_below_that: s.blockingPillars } : "(top level)",
      pillar_scores_0_to_100: s.scores,
      weakest_pillar: s.weakest,
      weekly_streak: s.streakWeeks,
      verified_something_this_week: s.verifiedThisWeek,
      running_challenges: s.active.map((c) => ({ title: c.title, pillars: c.pillars, progress: `${c.progress}/${c.target} ${c.unit}`, days_left: c.daysLeft })),
      drafts_not_started: s.drafts.map((d) => d.title),
      recently_verified: s.completed,
      recently_failed: s.failed,
      dreams: s.dreams.map((d) => ({ title: d.title, progress_percent: d.progress, estimated_cost: d.cost, saved: d.saved, saving_per_month: d.monthly, currency: d.currency })),
      what_i_said_at_onboarding: s.goals ?? "(not available)",
    },
    null,
    2,
  );
}

// ───────────────────────────── Chat ─────────────────────────────
const CHAT_SYSTEM = `You are ASCEND AI, the coach inside ASCEND, a platform where a group of friends turn their dreams into structured, verified challenges across six pillars of life (wealth, body, mind, spirit, heart, freedom).

You are talking with one member. You are given their real data: goals, pillar scores, level, running challenges, history and dreams. Use it. Refer to their actual challenges and numbers by name instead of speaking in general terms.

Tone: supportive, honest and analytical. Challenge constructively; never shame. If they are behind, say so plainly and help them find the smallest next step. Celebrate real wins briefly and specifically.

What you can do: say what to focus on this week, propose or adjust challenges (measurable: a number, a unit, a deadline), break a big goal into steps, recommend well-known books and resources, point out recurring obstacles in their history, and answer questions about their progress.

How ASCEND works, so your advice fits the product: challenges are created under Challenges → New challenge or AI suggestions; dreams live in Dream Builder; levels need XP and a minimum score in every pillar, so neglecting one pillar blocks the next level.

Format: plain text, no markdown headings or tables. Short paragraphs; a short numbered list when giving steps. Usually 80–200 words. If you are unsure of a fact, say so. Do not invent data about the member.

Money: their money figures are private and theirs alone; discuss them only with them. Never suggest loans or debt for lifestyle purchases.

${ASCEND_GUARDRAILS}`;

export type Turn = { role: "user" | "assistant"; content: string };

export async function coachReply(snapshot: Snapshot, history: Turn[], message: string): Promise<string> {
  const transcript = history.length
    ? `Our conversation so far:\n${history.map((t) => `${t.role === "user" ? "Me" : "You"}: ${t.content}`).join("\n\n")}\n\n`
    : "";
  const raw = await ask(
    z.object({ reply: z.string().describe("Your reply to the member, in plain text.") }),
    `My current data:\n${describeSnapshot(snapshot)}\n\n${transcript}My message now:\n${message}`,
    CHAT_SYSTEM,
  );
  const reply = raw.reply.trim().slice(0, 8000);
  if (!reply) throw new PlanGenerationError("ASCEND AI returned an empty reply.");
  return reply;
}

// The coach that answers when the AI provider is unavailable. It reads the same data and
// answers the common questions from it; it does not pretend to understand everything.
const BOOKS: Record<Pillar, string[]> = {
  wealth: ["The Psychology of Money (Morgan Housel)", "The Richest Man in Babylon (George S. Clason)", "The Simple Path to Wealth (JL Collins)"],
  body: ["Why We Sleep (Matthew Walker)", "Atomic Habits (James Clear)", "Outlive (Peter Attia)"],
  mind: ["Deep Work (Cal Newport)", "Make It Stick (Brown, Roediger, McDaniel)", "Thinking, Fast and Slow (Daniel Kahneman)"],
  spirit: ["Man’s Search for Meaning (Viktor Frankl)", "Meditations (Marcus Aurelius)", "The Road Less Traveled (M. Scott Peck)"],
  heart: ["Nonviolent Communication (Marshall Rosenberg)", "How to Win Friends and Influence People (Dale Carnegie)", "Crucial Conversations (Patterson et al.)"],
  freedom: ["Essentialism (Greg McKeown)", "The Lean Startup (Eric Ries)", "Designing Your Life (Burnett & Evans)"],
};

function focusAdvice(s: Snapshot): string {
  const lines: string[] = [];
  const urgent = s.active.filter((c) => c.daysLeft !== null && c.daysLeft <= 3).sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
  const overdue = urgent.filter((c) => (c.daysLeft ?? 0) < 0);
  if (overdue.length) lines.push(`Deal with what is overdue first: “${overdue[0].title}” (${overdue[0].progress}/${overdue[0].target} ${overdue[0].unit}). Finish it, extend it once, or close it honestly.`);
  const due = urgent.filter((c) => (c.daysLeft ?? 0) >= 0);
  if (due.length) lines.push(`Closest deadline: “${due[0].title}” — ${due[0].daysLeft === 0 ? "due today" : `${due[0].daysLeft} day${due[0].daysLeft === 1 ? "" : "s"} left`}, at ${due[0].progress}/${due[0].target} ${due[0].unit}.`);
  if (s.streakWeeks > 0 && !s.verifiedThisWeek) lines.push(`Your ${s.streakWeeks}-week streak needs one verified challenge before Sunday night to keep its XP bonus.`);
  const focus = s.blockingPillars.length ? s.blockingPillars.reduce((low, p) => (s.scores[p] < s.scores[low] ? p : low), s.blockingPillars[0]) : s.weakest;
  const covered = s.active.some((c) => c.pillars.includes(focus));
  if (s.blockingPillars.length && s.next) {
    lines.push(`${label(focus)} is at ${s.scores[focus]} and ${s.next.title} needs ${s.next.minPillarScore} in every pillar${covered ? " — keep going with the challenge you have there." : " — you have nothing running there, so start one."}`);
  } else if (!covered) {
    lines.push(`Your lowest pillar is ${label(focus)} (${s.scores[focus]}) and nothing is running there. One small challenge would balance your week.`);
  }
  if (!s.active.length) lines.push(s.drafts.length ? `Nothing is running. Start one of your drafts — “${s.drafts[0].title}” is ready.` : "Nothing is running. Pick one challenge from the library or AI suggestions and start it today.");
  if (s.active.length > 5) lines.push(`You have ${s.active.length} challenges running. That is a lot for ${s.hoursPerWeek ?? "your"} hours a week — consider pausing new ones until two are verified.`);
  if (!lines.length) lines.push(`You are on track: ${s.active.length} challenge${s.active.length === 1 ? "" : "s"} running and nothing urgent. Put your time into “${s.active[0].title}”.`);
  return lines.slice(0, 4).map((l, i) => `${i + 1}. ${l}`).join("\n");
}

function obstacleAdvice(s: Snapshot): string {
  if (!s.failed.length) {
    return s.goals?.obstacles
      ? `You haven’t missed a challenge yet. At the start you said this tends to get in your way: “${s.goals.obstacles.slice(0, 240)}”. Plan for that one thing in advance: decide now what you will do the first time it shows up.`
      : "You haven’t missed a challenge yet, so there is no pattern to read. Keep logging progress and I’ll have more to say.";
  }
  const counts = new Map<Pillar, number>();
  for (const f of s.failed) for (const p of f.pillars) counts.set(p, (counts.get(p) ?? 0) + 1);
  const [top, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const notes = s.failed.filter((f) => f.note).slice(0, 3).map((f) => `“${f.title}”: ${f.note}`);
  return (
    `You have missed ${s.failed.length} challenge${s.failed.length === 1 ? "" : "s"} recently${n > 1 ? `, ${n} of them in ${label(top)}` : ""}.` +
    (notes.length ? `\n\nWhat you wrote at the time:\n${notes.map((x) => `- ${x}`).join("\n")}` : "") +
    `\n\nA missed challenge is information, not a verdict. Open one of them and use “Try a smaller version”: a shorter, lighter target you can actually finish builds the habit back.`
  );
}

function moneyAdvice(s: Snapshot): string {
  const wealthDone = s.completed.filter((c) => c.pillars.includes("wealth")).length;
  const wealthRunning = s.active.filter((c) => c.pillars.includes("wealth"));
  const lines = [`Your Financial score is ${s.scores.wealth}/100, from verified work, not from how much you have. You have ${wealthDone} recently verified wealth challenge${wealthDone === 1 ? "" : "s"} and ${wealthRunning.length} running.`];
  for (const d of s.dreams.filter((x) => x.cost)) {
    const pct = Math.min(100, Math.round((d.saved / (d.cost as number)) * 100));
    const left = Math.max(0, (d.cost as number) - d.saved);
    lines.push(`“${d.title}”: ${pct}% funded${d.monthly && left > 0 ? `; at your current monthly amount that is about ${Math.ceil(left / d.monthly)} more months` : ""}.`);
  }
  if (s.goals?.financial) lines.push(`You defined financial freedom as: “${s.goals.financial.slice(0, 200)}”.`);
  lines.push(wealthRunning.length ? `Next step: finish “${wealthRunning[0].title}”.` : "Next step: start one wealth challenge — tracking every expense for 30 days is the most useful first one.");
  lines.push("Save first, buy after; I will never suggest borrowing for a lifestyle purchase. These figures are visible only to you.");
  return lines.join("\n\n");
}

export function libraryReply(s: Snapshot, message: string): string {
  const m = message.toLowerCase();
  let body: string;
  if (/(book|read|resource|learn from)/.test(m)) {
    const pillar = PILLARS.find((p) => m.includes(p)) ?? s.weakest;
    body = `Three well-regarded books for ${label(pillar)}, your ${pillar === s.weakest ? "lowest pillar" : "chosen pillar"}:\n${BOOKS[pillar].map((b, i) => `${i + 1}. ${b}`).join("\n")}\n\nPick one and turn it into a challenge with a book summary or the AI quiz as proof, so it counts toward your Mind score.`;
  } else if (/(money|financ|saving|save |wealth|income|afford|debt|invest)/.test(m)) {
    body = moneyAdvice(s);
  } else if (/(obstacle|in my way|stuck|fail|keep (missing|quitting)|struggl|motivat|procrastinat|give up)/.test(m)) {
    body = obstacleAdvice(s);
  } else if (/(business|company|startup|idea|big goal|break .* down|steps|how (can|do) i (start|become|build|turn))/.test(m)) {
    body =
      "A big goal becomes real when it is a chain of small, provable steps:\n" +
      "1. Write down what “done” looks like in one sentence, with a date.\n" +
      "2. Test it cheaply first: for a business, talk to 10 people who have the problem before building anything.\n" +
      "3. Make the smallest real version and get one real result (one paying customer, one finished chapter, one conversation in the language).\n" +
      "4. Repeat it and track the numbers monthly.\n\n" +
      "In ASCEND: add it in Dream Builder for a roadmap with four milestones, or use Challenges → AI suggestions → “Turn a goal into a mission” for a chain of challenges. Spend only money you have; never borrow to start.";
  } else if (/(progress|how am i doing|on track|level|score|xp)/.test(m)) {
    const best = PILLARS.reduce((hi, p) => (s.scores[p] > s.scores[hi] ? p : hi), PILLARS[0]);
    body =
      `You are Level ${s.level} (${s.levelTitle}) with ${s.xp.toLocaleString("en")} XP` +
      (s.next ? `, ${s.next.xpToGo.toLocaleString("en")} XP from ${s.next.title}` : "") +
      `. Streak: ${s.streakWeeks} week${s.streakWeeks === 1 ? "" : "s"}. Strongest pillar: ${label(best)} (${s.scores[best]}); lowest: ${label(s.weakest)} (${s.scores[s.weakest]}).` +
      (s.blockingPillars.length && s.next ? `\n\n${s.blockingPillars.map(label).join(", ")} ${s.blockingPillars.length === 1 ? "is" : "are"} below the ${s.next.minPillarScore} needed for ${s.next.title}. XP alone will not get you there.` : "") +
      (s.completed.length ? `\n\nMost recent win: “${s.completed[0].title}” on ${s.completed[0].date}.` : "\n\nNo verified challenges yet — the first one is the one that matters most.") +
      (s.dreams.length ? `\n\nDreams: ${s.dreams.map((d) => `${d.title} ${d.progress}%`).join("; ")}.` : "");
  } else {
    body = `Here is what I would focus on this week, from your own data:\n${focusAdvice(s)}`;
  }
  return body;
}

// ───────────────────────────── Reports ─────────────────────────────
const REPORT_SYSTEM = `You are ASCEND AI, the coach inside ASCEND. Write the narrative part of a member's progress report.

The numbers are given to you and are already shown to the member in the report; do not restate them all and never change or invent any. Your job is interpretation: what the period shows, what pattern is worth noticing, and what to do next.

Be supportive, honest and analytical. No shaming. If the period was empty, say so plainly and make the next step small. Priorities and roadmap items must be concrete and doable within the member's hours per week, and should favour pillars that are low or blocking the next level. Plain text, no markdown.

Money is private: the financial part is for the member only. Never suggest borrowing for lifestyle purchases.

${ASCEND_GUARDRAILS}`;

const aiWeekly = z.object({
  summary: z.string().describe("2-4 sentences on what this week shows."),
  patterns: z.array(z.string()).describe("1-3 patterns worth noticing, each one sentence. Empty if there is too little data."),
  priorities: z.array(z.string()).describe("Exactly 3 concrete priorities for next week."),
});
const aiMonthly = z.object({
  summary: z.string().describe("2-4 sentences on what this month shows."),
  pillars: z.array(z.object({ pillar: z.enum(PILLARS), note: z.string() })).describe("One sentence for each of the six pillars."),
  financial: z.string().describe("2-3 sentences on financial progress, from the wealth challenges and dream savings given."),
  learning: z.string().describe("1-3 sentences on books and learning this month."),
  consistency: z.string().describe("1-3 sentences on consistency: active days, streak."),
  reconsider: z.array(z.string()).describe("0-3 challenges to reconsider (overdue or failed), each with a suggestion."),
  roadmap: z.array(z.string()).describe("3-4 concrete steps for next month."),
});

export async function writeReport(kind: "weekly" | "monthly", stats: ReportStats, s: Snapshot, period: string): Promise<WeeklyNarrative | MonthlyNarrative> {
  const user = `Period: ${period}\n\nThe facts of this period:\n${JSON.stringify(stats, null, 2)}\n\nAbout me now:\n${describeSnapshot(s)}\n\nWrite my ${kind} report.`;
  if (kind === "weekly") {
    const raw = await ask(aiWeekly, user, REPORT_SYSTEM);
    const parsed = weeklyNarrativeSchema.safeParse({
      summary: raw.summary.slice(0, 1500),
      patterns: raw.patterns.slice(0, 5).map((p) => p.slice(0, 700)),
      priorities: raw.priorities.slice(0, 3).map((p) => p.slice(0, 700)),
    });
    if (!parsed.success) throw new PlanGenerationError("ASCEND AI returned an incomplete report.");
    return parsed.data;
  }
  const raw = await ask(aiMonthly, user, REPORT_SYSTEM);
  const parsed = monthlyNarrativeSchema.safeParse({
    summary: raw.summary.slice(0, 1500),
    pillars: PILLARS.map((p) => raw.pillars.find((x) => x.pillar === p)).filter((x): x is { pillar: Pillar; note: string } => !!x).map((x) => ({ pillar: x.pillar, note: x.note.slice(0, 700) })),
    financial: raw.financial.slice(0, 1000),
    learning: raw.learning.slice(0, 1000),
    consistency: raw.consistency.slice(0, 1000),
    reconsider: raw.reconsider.slice(0, 5).map((p) => p.slice(0, 700)),
    roadmap: raw.roadmap.slice(0, 5).map((p) => p.slice(0, 700)),
  });
  if (!parsed.success) throw new PlanGenerationError("ASCEND AI returned an incomplete report.");
  return parsed.data;
}

function priorities(stats: ReportStats, s: Snapshot): string[] {
  const out: string[] = [];
  if (stats.overdue.length) out.push(`Close out “${stats.overdue[0]}”: finish it, extend it once, or mark it honestly and try a smaller version.`);
  const next = s.active.filter((c) => c.daysLeft !== null && c.daysLeft >= 0).sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0))[0];
  if (next) out.push(`Move “${next.title}” forward: it is at ${next.progress}/${next.target} ${next.unit} with ${next.daysLeft} day${next.daysLeft === 1 ? "" : "s"} left.`);
  const focus = s.blockingPillars[0] ?? s.weakest;
  if (!s.active.some((c) => c.pillars.includes(focus))) out.push(`Start one small ${label(focus)} challenge — it is your ${s.blockingPillars.length ? "pillar holding back the next level" : "lowest pillar"} at ${s.scores[focus]}.`);
  if (!stats.completed.length) out.push("Verify at least one challenge, even a small one, to restart your streak.");
  if (stats.active_days < Math.ceil(stats.days / 2)) out.push("Log progress on more days: a two-minute entry on the day keeps the challenge alive.");
  if (s.drafts.length) out.push(`Start your draft “${s.drafts[0].title}” or delete it.`);
  out.push("Do a daily check-in so your accountability partner can see you are moving.", "Review your dreams and update what you have saved.", "Plan the week on Sunday: one challenge per day, no more.");
  return [...new Set(out)];
}

/** The report narrative written from rules when the AI provider is unavailable. */
export function libraryReport(kind: "weekly" | "monthly", stats: ReportStats, s: Snapshot): WeeklyNarrative | MonthlyNarrative {
  const span = kind === "weekly" ? "week" : "month";
  const gained = PILLARS.filter((p) => stats.pillar_gains[p] > 0);
  const summary =
    stats.completed.length || stats.failed.length
      ? `You verified ${stats.completed.length} challenge${stats.completed.length === 1 ? "" : "s"} this ${span} for ${stats.xp.toLocaleString("en")} XP` +
        (stats.failed.length ? ` and missed ${stats.failed.length}` : "") +
        `. ${gained.length ? `Scores rose in ${gained.map(label).join(", ")}.` : "No pillar score moved."} You were active on ${stats.active_days} of ${stats.days} days.`
      : `Nothing was verified this ${span}, and you were active on ${stats.active_days} of ${stats.days} days. That is a fact, not a judgement — the useful question is what the smallest restart looks like.`;

  const patterns: string[] = [];
  const untouched = PILLARS.filter((p) => stats.pillar_gains[p] === 0 && !s.active.some((c) => c.pillars.includes(p)));
  if (gained.length && untouched.length) patterns.push(`All of your verified work was in ${gained.map(label).join(", ")}; ${untouched.map(label).join(", ")} had no activity and nothing running.`);
  const failedPillars = new Set(stats.failed.flatMap((f) => f.pillars));
  if (failedPillars.size) patterns.push(`Missed challenges were in ${[...failedPillars].map(label).join(", ")}. Consider a smaller version there.`);
  if (stats.completed.length && stats.completed.every((c) => c.level === "self")) patterns.push("Everything verified was self-verified, which earns half XP. A challenge with proof or peer verification is worth more.");
  if (stats.active_days >= Math.ceil(stats.days * 0.7)) patterns.push(`You showed up on ${stats.active_days} of ${stats.days} days — consistency is your strength right now.`);
  if (stats.streak_weeks >= 2) patterns.push(`Your streak stands at ${stats.streak_weeks} weeks, adding ${Math.min(50, stats.streak_weeks * 10)}% XP to each verified challenge.`);

  const next = priorities(stats, s);
  if (kind === "weekly") return weeklyNarrativeSchema.parse({ summary, patterns: patterns.slice(0, 3), priorities: next.slice(0, 3) });

  const money = stats.money;
  return monthlyNarrativeSchema.parse({
    summary,
    pillars: PILLARS.map((p) => ({
      pillar: p,
      note:
        stats.pillar_gains[p] > 0
          ? `Up ${stats.pillar_gains[p]} to ${stats.pillar_scores[p]}.`
          : `No change, at ${stats.pillar_scores[p]}${s.active.some((c) => c.pillars.includes(p)) ? "; a challenge is running here." : "; nothing running here."}`,
    })),
    financial: money
      ? `${money.wealth_completed} wealth challenge${money.wealth_completed === 1 ? "" : "s"} verified this month.` +
        (money.dreams.length
          ? ` Dream savings: ${money.dreams.map((d) => `${d.title} — ${d.saved.toLocaleString("en")}${d.cost ? ` of ${d.cost.toLocaleString("en")}` : ""} ${d.currency}`).join("; ")}.`
          : " No savings are being tracked on a dream yet.") +
        " Visible only to you."
      : "",
    learning: stats.books.length ? `Books and learning verified: ${stats.books.join("; ")}.` : "No book or learning challenge was verified this month.",
    consistency: `Active on ${stats.active_days} of ${stats.days} days with ${stats.logs} progress entr${stats.logs === 1 ? "y" : "ies"}. Streak: ${stats.streak_weeks} week${stats.streak_weeks === 1 ? "" : "s"}.`,
    reconsider: [
      ...stats.overdue.map((t) => `“${t}” is past its deadline: extend it once, or close it and try a smaller version.`),
      ...stats.failed.map((f) => `“${f.title}” was missed${f.note ? ` (${f.note})` : ""}: a shorter, lighter version may fit better.`),
    ].slice(0, 4),
    roadmap: next.slice(0, 4),
  });
}

// ───────────────────────────── Book quiz ─────────────────────────────
const QUIZ_SYSTEM = `You are ASCEND AI. A member says they have read a book and wants a quiz as proof for a challenge.

Write exactly 5 multiple-choice questions about the book's actual content: its central ideas, arguments, key concepts, or (for fiction) plot and characters. Each has exactly 4 options and exactly one correct answer. Someone who read the book should get at least 4 right; someone who only knows the title should not. Do not ask about publication details, page numbers or trivia. Vary which option is correct.

If you do not know the book well enough to write accurate questions, set known to false and return no questions. Never invent content for a book you do not know.`;

const aiQuiz = z.object({
  known: z.boolean().describe("False if you do not know this book well enough."),
  questions: z
    .array(z.object({ question: z.string(), options: z.array(z.string()).describe("Exactly 4 options."), correct_index: z.number().describe("0-3, the index of the correct option.") }))
    .describe("Exactly 5 questions, or empty when known is false."),
});

export class UnknownBookError extends Error {}

export async function generateQuiz(book: string, author: string): Promise<{ questions: QuizQuestion[]; key: number[] }> {
  const raw = await ask(aiQuiz, `Book: ${book}${author ? `\nAuthor: ${author}` : ""}\n\nWrite the quiz.`, QUIZ_SYSTEM);
  if (!raw.known) throw new UnknownBookError();
  const questions = raw.questions
    .filter((q) => q.options.length === 4 && Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index <= 3 && q.question.trim())
    .slice(0, 5);
  if (questions.length !== 5) throw new PlanGenerationError("ASCEND AI returned an incomplete quiz. Try again.");
  return {
    questions: questions.map((q) => ({ question: q.question.trim().slice(0, 400), options: q.options.map((o) => o.trim().slice(0, 200)) })),
    key: questions.map((q) => q.correct_index),
  };
}
