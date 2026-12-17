import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { T } from "../i18n/translate";
import { PILLARS, isPillar, type Pillar } from "../pillars";
import { planChallengeSchema, type Answers, type Plan, type PlanChallenge } from "../plan";
import { AiUnavailableError, rawAiError } from "./client";
import { PlanGenerationError } from "./starter-plan";
import { pillarRules, type CoachContext, type PillarRule } from "./suggestions";

/**
 * ASCEND must stay fully usable when the AI provider is down, unconfigured or out of
 * credit. These builders produce the same shapes the AI does, from the person's own
 * answers, their real results and the challenge library in the database.
 */

/** True when the failure is the provider's (not a response that broke ASCEND's rules). */
export function aiIsDown(error: unknown): boolean {
  if (error instanceof PlanGenerationError) return false;
  // Every caller answers from the library next. Leave the provider's reason in the server log,
  // unless there is simply no key (that is a setting, not a failure).
  if (!(error instanceof AiUnavailableError)) console.warn("[ai] provider failed, using built-in answers:", rawAiError(error));
  return true;
}

const GOAL_LINK: Record<Pillar, string> = {
  wealth: "A steady step toward what financial freedom means to you.",
  body: "Builds the health and energy you want to bring to everything else.",
  mind: "Grows the skills you said you want to develop.",
  spirit: "Makes room for the inner life you want, in the way that fits you.",
  heart: "Strengthens the relationships and emotional life you care about.",
  freedom: "A first concrete step toward the dreams you described.",
};

/** `key` is the template's English title in lower case: it stays the same in every language, so a template is never offered twice. */
type Template = PlanChallenge & { primary: Pillar; key: string };

/** The library is stored in English; its text is put into the person's language here. */
export async function loadLibrary(supabase: SupabaseClient, t: T): Promise<Template[]> {
  const { data, error } = await supabase
    .from("challenges")
    .select("title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level, tag")
    .eq("is_template", true)
    .is("author_id", null)
    .eq("min_level", 1)
    .order("difficulty")
    .order("title");
  if (error) throw new Error("The challenge library could not be loaded.");

  return (data ?? []).flatMap((row) => {
    const pillars = (row.pillars as string[]).filter(isPillar);
    const parsed = planChallengeSchema.safeParse({
      ...row,
      title: t(row.title as string),
      description: t(row.description as string),
      unit: t(row.unit as string),
      pillars,
      target_value: Number(row.target_value),
      proof_type: row.proof_type === "quiz" ? "reflection" : row.proof_type,
      verification_level: row.verification_level === "self" ? "self" : "proof",
      goal_link: pillars[0] ? t(GOAL_LINK[pillars[0]]) : "",
    });
    return parsed.success && pillars[0] ? [{ ...parsed.data, primary: pillars[0], key: (row.title as string).trim().toLowerCase() }] : [];
  });
}

function strip(template: Template): PlanChallenge {
  const challenge: PlanChallenge & { primary?: Pillar; key?: string } = { ...template };
  delete challenge.primary;
  delete challenge.key;
  return challenge;
}

/** Picks up to `count` library challenges, one per pillar in the given order, within each pillar's limit. */
function pick(library: Template[], order: Pillar[], limit: (p: Pillar) => number, exclude: Set<string>, count: number): PlanChallenge[] {
  const chosen: PlanChallenge[] = [];
  const used = new Set(exclude);
  for (const pillar of order) {
    if (chosen.length === count) break;
    const match = library.find((tpl) => tpl.primary === pillar && tpl.difficulty <= limit(pillar) && !used.has(tpl.key) && !used.has(tpl.title.toLowerCase()));
    if (match) {
      chosen.push(strip(match));
      used.add(match.key);
    }
  }
  return chosen;
}

const byScore = (scores: Record<Pillar, number>) => [...PILLARS].sort((a, b) => scores[a] - scores[b]);

export function libraryStarterPlan(answers: Answers, library: Template[], t: T): Plan {
  // The same mapping the AI is asked to use: a self-rating of 10 is about 9, 5 about 4, 1 about 0.
  const fromRating = (rating: number) => Math.min(9, Math.max(0, rating - 1));
  const rated = {
    wealth: fromRating(answers.rating_finances),
    body: fromRating(answers.rating_body),
    spirit: fromRating(answers.rating_spirit),
    heart: fromRating(answers.rating_heart),
  };
  // Mind and freedom have no self-rating: start them at a modest baseline near the person's average.
  const baseline = Math.min(4, Math.round((rated.wealth + rated.body + rated.spirit + rated.heart) / 4));
  const starting_scores = { ...rated, mind: baseline, freedom: baseline };

  // Their words on who they want to become, or, when they skipped that, what they said they want most.
  const wants = answers.who_i_become.trim() === "";
  const becoming = (wants ? answers.biggest_dreams : answers.who_i_become).trim();
  // Keep the person's own words; only make sure the draft reads in the first person.
  const alreadyFirstPerson = t.locale === "pt" ? /^(eu|sou|estou|quero|vou|serei|ser|tornar-me|o meu|a minha)(?![\wà-ú])/i : /^(i|i’m|i'm|my|to)\b/i;
  const lower = `${becoming.charAt(0).toLowerCase()}${becoming.slice(1)}`;
  const firstPerson = alreadyFirstPerson.test(becoming) ? becoming : wants ? t("What I want most: {what}", { what: lower }) : t("I am becoming {who}", { who: lower });
  const mission_statement = (/[.!?]$/.test(firstPerson) ? firstPerson : `${firstPerson}.`).slice(0, 600);

  const count = answers.hours_per_week <= 3 ? 3 : 4;
  const challenges = pick(library, byScore(starting_scores), () => 2, new Set(), count);
  if (challenges.length < 3) throw new PlanGenerationError("The challenge library is empty, so a starting plan could not be built.");
  return { mission_statement, starting_scores, challenges };
}

export function libraryReplacement(current: PlanChallenge[], index: number, library: Template[]): PlanChallenge {
  const taken = new Set(current.map((c) => c.title.toLowerCase()));
  const wanted = current[index].pillars;
  const match =
    library.find((tpl) => wanted.includes(tpl.primary) && tpl.difficulty <= 3 && !taken.has(tpl.key) && !taken.has(tpl.title.toLowerCase())) ??
    library.find((tpl) => tpl.difficulty <= 2 && !taken.has(tpl.key) && !taken.has(tpl.title.toLowerCase()));
  if (!match) throw new PlanGenerationError("There is no other library challenge to swap in. Edit this one instead.");
  return strip(match);
}

export function librarySuggestions(ctx: CoachContext, library: Template[]): { challenges: PlanChallenge[]; rules: PillarRule[] } {
  const rules = pillarRules(ctx.finished);
  const limit = (p: Pillar) => rules.find((r) => r.pillar === p)?.maxDifficulty ?? 2;
  const doing = new Set([...ctx.active.map((a) => a.title.toLowerCase()), ...ctx.finished.filter((f) => f.status === "completed").map((f) => f.title.toLowerCase())]);
  const busy = new Set(ctx.active.flatMap((a) => a.pillars));
  // Weakest pillars first, preferring ones the person is not already working on.
  const order = byScore(ctx.scores).sort((a, b) => Number(busy.has(a)) - Number(busy.has(b)));
  const challenges = pick(library, order, limit, doing, 3);
  if (!challenges.length) throw new PlanGenerationError("You’ve already used everything in the library that fits. Create your own challenge instead.");
  return { challenges, rules };
}

export function smallerVersion(
  failed: {
    title: string;
    description: string;
    pillars: Pillar[];
    difficulty: number;
    cadence: string;
    target_value: number;
    unit: string;
    duration_days: number;
    proof_type: string;
  },
  t: T,
): PlanChallenge {
  const half = failed.target_value > 1 ? Math.max(1, Math.ceil(failed.target_value / 2)) : failed.target_value;
  // A target of one can't be halved, so give it more time instead.
  const days = failed.target_value > 1 ? Math.max(3, Math.ceil((failed.duration_days * 2) / 3)) : Math.min(3650, Math.ceil(failed.duration_days * 1.5));
  const parsed = planChallengeSchema.safeParse({
    title: t("{title}: smaller step", { title: failed.title.slice(0, 100) }),
    description: failed.description,
    pillars: failed.pillars,
    difficulty: Math.max(1, failed.difficulty - 1),
    cadence: failed.cadence,
    target_value: half,
    unit: failed.unit,
    duration_days: days,
    proof_type: failed.proof_type === "quiz" ? "reflection" : failed.proof_type,
    verification_level: "proof",
    goal_link: t("Same direction as before, at a size you can keep."),
  });
  if (!parsed.success) throw new PlanGenerationError("A smaller version could not be built. Create one yourself instead.");
  return parsed.data;
}

// ───────────────────────────── Goal → mission without the AI ─────────────────────────────

/** Goals ASCEND never builds a plan around, with or without the AI. */
const UNSAFE_GOAL =
  /\b(gambl\w*|casino|betting|sports? ?bet\w*|lottery|forex|leverag\w*|margin trad\w*|day ?trad\w*|options trading|get rich|quick money|fast money|double my money|mlm|pyramid scheme|network marketing|crash diet|starv\w*|steroids?|payday loan|loan shark)\b/i;

type Step = Pick<PlanChallenge, "title" | "description" | "target_value" | "unit" | "duration_days" | "proof_type"> & { difficulty: number; pillars?: Pillar[] };
/** `matchPt` recognises the same kind of goal when it is written in Portuguese; it is only consulted for Portuguese speakers. */
type Path = { pillar: Pillar; match: RegExp; matchPt: RegExp; summary: string; steps: Step[] };

/** The Portuguese counterpart of UNSAFE_GOAL. */
const UNSAFE_GOAL_PT =
  /(^|[^\wà-ú])(apost[\wà-ú]*|casino|jogos? de azar|lotaria|euromilh[oõ]es|raspadinhas?|forex|alavanc[\wà-ú]*|day ?trad[\wà-ú]*|ficar rico|enriquecer r[aá]pido|dinheiro r[aá]pido|dinheiro f[aá]cil|duplicar o (meu )?dinheiro|esquema em pir[aâ]mide|pir[aâ]mide financeira|marketing multin[ií]vel|dieta radical|passar fome|ester[oó]ides|agiota[\wà-ú]*)/i;

const PATHS: Path[] = [
  {
    pillar: "wealth",
    match: /\b(business|startup|start-up|company|customers?|clients?|product|freelanc\w*|side hustle|sell\w*|revenue|entrepreneur\w*|shop|store|agency)\b/i,
    matchPt: /(^|[^\wà-ú])(neg[oó]cio|empresa|startup|clientes?|produto|freelanc[\wà-ú]*|vend[\wà-ú]*|fatura[cç][\wà-ú]*|empreend[\wà-ú]*|loja|ag[eê]ncia)(?![\wà-ú])/i,
    summary: "This is the standard path from an idea to a first paying customer: understand the problem, talk to real people, build the smallest version, then sell it once.",
    steps: [
      { title: "Name the problem you will solve", description: "Write one page: who has this problem, how they cope today, and why it is worth solving. No solution yet.", target_value: 1, unit: "page", duration_days: 7, proof_type: "document", difficulty: 1 },
      { title: "Research the market", description: "Find five existing alternatives. For each, note what it costs, what people like and what they complain about.", target_value: 5, unit: "alternatives reviewed", duration_days: 14, proof_type: "document", difficulty: 2 },
      { title: "Interview 10 potential customers", description: "Talk to ten people who have the problem. Ask about what they do today, not about your idea. Record what you learned from each.", target_value: 10, unit: "interviews", duration_days: 30, proof_type: "document", difficulty: 3 },
      { title: "Design the smallest version worth paying for", description: "Describe the one thing your first version does, and build or mock up just that.", target_value: 1, unit: "first version", duration_days: 30, proof_type: "link", difficulty: 3 },
      { title: "Test it with five real people", description: "Put the first version in front of five of the people you interviewed. Write down what each one did and said.", target_value: 5, unit: "tests", duration_days: 21, proof_type: "reflection", difficulty: 3 },
      { title: "Get your first paying customer", description: "Sell it to one real customer and record the sale. Hide any private details in your screenshot.", target_value: 1, unit: "paying customer", duration_days: 45, proof_type: "screenshot", difficulty: 4 },
    ],
  },
  {
    pillar: "wealth",
    match: /\b(sav\w*|budget\w*|debt|emergency fund|financ\w*|money|spend\w*|invest\w*|retire\w*|net worth)\b/i,
    matchPt: /(^|[^\wà-ú])(poup[\wà-ú]*|or[cç]ament[\wà-ú]*|d[ií]vidas?|fundo de emerg[eê]ncia|financ[\wà-ú]*|dinheiro|gast[\wà-ú]*|invest[\wà-ú]*|reforma|patrim[oó]nio)(?![\wà-ú])/i,
    summary: "This is the standard path to steadier finances: see where the money goes, plan it, then build the habit. It is education and habit-building, not financial advice.",
    steps: [
      { title: "Track every expense for 14 days", description: "Write down everything you spend for two weeks. No judgement, just the record.", target_value: 14, unit: "days tracked", duration_days: 14, proof_type: "reflection", difficulty: 1 },
      { title: "Write a simple monthly budget", description: "From what you tracked, write one page: income, fixed costs, what you choose to spend on, and what you set aside.", target_value: 1, unit: "budget", duration_days: 7, proof_type: "document", difficulty: 2 },
      { title: "Follow your budget for 30 days", description: "Log each day you stayed inside the budget. Adjust the plan if it was unrealistic.", target_value: 30, unit: "days on budget", duration_days: 30, proof_type: "reflection", difficulty: 2 },
      { title: "Set aside money four weeks in a row", description: "Move an amount you can afford into savings each week, before spending on anything optional. The amount stays private.", target_value: 4, unit: "weeks", duration_days: 30, proof_type: "reflection", difficulty: 2 },
      { title: "Read one book on personal finance", description: "Finish one well-regarded personal finance book and write a short summary with three lessons you will apply.", target_value: 1, unit: "book", duration_days: 30, proof_type: "book_summary", difficulty: 2, pillars: ["wealth", "mind"] },
    ],
  },
  {
    pillar: "body",
    match: /\b(run\w*|marathon|5k|10k|fit\w*|gym|strength|workout\w*|exercise|weight|health\w*|swim\w*|cycl\w*|sleep|walk\w*|mobility|sport)\b/i,
    matchPt: /(^|[^\wà-ú])(corr[\wà-ú]*|maratona|5k|10k|forma f[ií]sica|gin[aá]sio|for[cç]a|trein[\wà-ú]*|exerc[ií]cio[\wà-ú]*|peso|sa[uú]de|saud[aá]vel|nad[\wà-ú]*|nata[cç][aã]o|pedal[\wà-ú]*|bicicleta|dorm[\wà-ú]*|sono|caminh[\wà-ú]*|mobilidade|desporto)(?![\wà-ú])/i,
    summary: "This is the standard path for a physical goal: start from where you are, build the routine gradually, then test yourself. Rest when you need to, and check with a doctor before a big change.",
    steps: [
      { title: "Record your starting point", description: "Do one easy session and write down honestly where you are today: what you managed and how it felt.", target_value: 1, unit: "baseline session", duration_days: 7, proof_type: "reflection", difficulty: 1 },
      { title: "Move three times a week for two weeks", description: "Six sessions in fourteen days. Short and easy counts. The goal is showing up.", target_value: 6, unit: "sessions", duration_days: 14, proof_type: "reflection", difficulty: 2 },
      { title: "Build the routine: 12 sessions in four weeks", description: "Three a week for a month, a little longer or harder than before. Keep one full rest day between hard sessions.", target_value: 12, unit: "sessions", duration_days: 28, proof_type: "photo", difficulty: 2 },
      { title: "Step it up: 16 sessions in five weeks", description: "Add a fourth session most weeks, or lengthen the ones you do. Back off if anything hurts.", target_value: 16, unit: "sessions", duration_days: 35, proof_type: "photo", difficulty: 3 },
      { title: "Test yourself", description: "Pick one checkable test of your goal (a distance, a time, a lift, an event) and do it. Record the result.", target_value: 1, unit: "test completed", duration_days: 21, proof_type: "screenshot", difficulty: 3 },
    ],
  },
  {
    pillar: "mind",
    match: /\b(learn\w*|stud\w*|language|spanish|french|english|german|cod\w*|program\w*|course|degree|exam|certif\w*|read\w*|books?|writ\w*|skill|speak\w*|public speaking|instrument|guitar|piano)\b/i,
    matchPt: /(^|[^\wà-ú])(aprend[\wà-ú]*|estud[\wà-ú]*|l[ií]ngua|idioma|espanhol|franc[eê]s|ingl[eê]s|alem[aã]o|program[\wà-ú]*|curso|licenciatura|mestrado|exame|certific[\wà-ú]*|ler|leitura|livros?|escrev[\wà-ú]*|escrita|compet[eê]ncia|falar em p[uú]blico|instrumento|guitarra|viola|piano)(?![\wà-ú])/i,
    summary: "This is the standard path for learning something: plan it, build a study habit, then prove it by using what you learned.",
    steps: [
      { title: "Write your learning plan", description: "One page: what exactly you want to be able to do, the two or three resources you will use, and when in the week you will study.", target_value: 1, unit: "plan", duration_days: 7, proof_type: "document", difficulty: 1 },
      { title: "Ten focused sessions", description: "Ten sessions of at least 30 minutes with no distractions. Note what you covered each time.", target_value: 10, unit: "sessions", duration_days: 21, proof_type: "reflection", difficulty: 2 },
      { title: "Twenty more sessions", description: "Twenty sessions in six weeks. Spend at least half of each one practising, not just reading or watching.", target_value: 20, unit: "sessions", duration_days: 42, proof_type: "reflection", difficulty: 3 },
      { title: "Make something with it", description: "Use what you learned to produce one real thing: a conversation, a small program, an essay, a performance.", target_value: 1, unit: "thing made", duration_days: 30, proof_type: "link", difficulty: 3 },
      { title: "Teach it to someone", description: "Explain the core of what you learned to another person in 20 minutes. Write down which parts you could not explain clearly.", target_value: 1, unit: "session taught", duration_days: 14, proof_type: "reflection", difficulty: 2, pillars: ["mind", "heart"] },
    ],
  },
  {
    pillar: "spirit",
    match: /\b(pray\w*|meditat\w*|faith|spirit\w*|gratitude|purpose|peace|mindful\w*|values|church|mosque|temple|god|serve|volunteer\w*)\b/i,
    matchPt: /(^|[^\wà-ú])(rez[\wà-ú]*|ora[cç][\wà-ú]*|medit[\wà-ú]*|f[eé]|espirit[\wà-ú]*|gratid[aã]o|prop[oó]sito|paz|mindful[\wà-ú]*|valores|igreja|mesquita|templo|deus|servir|volunt[aá]ri[\wà-ú]*)(?![\wà-ú])/i,
    summary: "This is a standard path for inner life: make room for a daily practice, deepen it, then turn it outward. Use the practice that fits your own path.",
    steps: [
      { title: "Ten quiet minutes a day for a week", description: "Each day, spend ten minutes in the practice that fits your path. Note the days you kept it.", target_value: 7, unit: "days", duration_days: 7, proof_type: "reflection", difficulty: 1 },
      { title: "Write down what matters most to you", description: "One page on the values you want to live by and where your life already matches them.", target_value: 1, unit: "page", duration_days: 10, proof_type: "document", difficulty: 1 },
      { title: "Keep your practice for 21 days", description: "Twenty-one days of your daily practice. Missing a day is not failing. Pick it up the next day.", target_value: 21, unit: "days", duration_days: 24, proof_type: "reflection", difficulty: 2 },
      { title: "Serve someone else four times", description: "Volunteer, help a neighbour or support someone who needs it, four times. Reflect briefly on each.", target_value: 4, unit: "acts of service", duration_days: 30, proof_type: "reflection", difficulty: 2, pillars: ["spirit", "heart"] },
    ],
  },
  {
    pillar: "heart",
    match: /\b(relationship\w*|family|friend\w*|marriage|partner|wife|husband|kids?|children|parent\w*|communicat\w*|listen\w*|confiden\w*|social|lead\w*|journal\w*|emotion\w*)\b/i,
    matchPt: /(^|[^\wà-ú])(rela[cç][\wà-ú]*|fam[ií]lia|amig[\wà-ú]*|amizade[\wà-ú]*|casamento|parceir[\wà-ú]*|mulher|marido|filh[\wà-ú]*|crian[cç]as?|pais|comunic[\wà-ú]*|ouvir|escutar|confian[cç]a|social|lidera[\wà-ú]*|di[aá]rio|emo[cç][\wà-ú]*)(?![\wà-ú])/i,
    summary: "This is a standard path for relationships and emotional life: notice, reach out, then make it a habit.",
    steps: [
      { title: "Journal for seven days", description: "Ten minutes a day on what you felt and why, especially around the people this goal is about.", target_value: 7, unit: "entries", duration_days: 7, proof_type: "reflection", difficulty: 1 },
      { title: "Four unhurried conversations", description: "One real conversation a week with someone who matters to this goal, phone away. Note what you learned about them.", target_value: 4, unit: "conversations", duration_days: 30, proof_type: "reflection", difficulty: 2 },
      { title: "Have the conversation you have been putting off", description: "Prepare what you want to say and to ask, then have it. Write down how it went and what comes next.", target_value: 1, unit: "conversation", duration_days: 21, proof_type: "reflection", difficulty: 3 },
      { title: "Make it a rhythm", description: "Eight weeks of one deliberate act a week for this relationship or this part of yourself.", target_value: 8, unit: "weeks", duration_days: 56, proof_type: "reflection", difficulty: 3 },
    ],
  },
];

const GENERIC: Path = {
  pillar: "freedom",
  match: /./,
  matchPt: /./,
  summary: "This is a general path for a big goal: define the finish line, learn from people who have done it, start small, build a routine, then reach a first checkable result.",
  steps: [
    { title: "Define the finish line", description: "Write one page: what “done” looks like, how you will measure it, what it costs in time and money, and why you want it.", target_value: 1, unit: "page", duration_days: 7, proof_type: "document", difficulty: 1 },
    { title: "Learn from three who have done it", description: "Find three people, books or guides that have covered this ground. Write down the steps they took and the mistakes they warn about.", target_value: 3, unit: "sources", duration_days: 14, proof_type: "reflection", difficulty: 2 },
    { title: "Five small starts", description: "Five sessions of 30 minutes on the very first step. The aim is to begin, not to be good.", target_value: 5, unit: "sessions", duration_days: 14, proof_type: "reflection", difficulty: 2 },
    { title: "Build the routine: 12 focused sessions", description: "Twelve sessions in a month, at a fixed time in your week. Note what moved forward each time.", target_value: 12, unit: "sessions", duration_days: 30, proof_type: "reflection", difficulty: 3 },
    { title: "Reach a first checkable result", description: "Decide on one result someone else could check, and reach it. Show it.", target_value: 1, unit: "result", duration_days: 45, proof_type: "link", difficulty: 3 },
  ],
};

/**
 * Turns a goal into a chained mission from ASCEND's standard paths. Used when the AI provider is
 * unavailable; the person edits the steps to fit.
 */
export function libraryMission(ctx: CoachContext, goal: string, t: T): { summary: string; challenges: PlanChallenge[] } {
  const pt = t.locale === "pt";
  if (UNSAFE_GOAL.test(goal) || (pt && UNSAFE_GOAL_PT.test(goal))) {
    throw new PlanGenerationError(
      "ASCEND doesn’t build missions around gambling, leveraged or speculative trading, get-rich-quick schemes or extreme diets. Describe what you want underneath it (financial security, a skill, better health) and try again.",
    );
  }
  const rules = pillarRules(ctx.finished);
  const path = PATHS.find((p) => p.match.test(goal) || (pt && p.matchPt.test(goal))) ?? GENERIC;
  const short = goal.trim().replace(/\s+/g, " ");
  const quoted = short.length > 180 ? `${short.slice(0, 177)}…` : short;

  const challenges = path.steps.flatMap((step) => {
    const pillars = step.pillars ?? [path.pillar];
    const limit = Math.min(...pillars.map((p) => rules.find((r) => r.pillar === p)?.maxDifficulty ?? 3));
    const difficulty = Math.max(1, Math.min(step.difficulty, Math.max(limit, 1)));
    const parsed = planChallengeSchema.safeParse({
      ...step,
      title: t(step.title),
      description: t(step.description),
      unit: t(step.unit),
      pillars,
      difficulty,
      cadence: step.duration_days <= 10 ? "weekly" : step.duration_days <= 45 ? "monthly" : "quarterly",
      verification_level: difficulty <= 1 ? "self" : "proof",
      goal_link: t("A step toward your goal: “{goal}”", { goal: quoted }).slice(0, 300),
    });
    return parsed.success ? [parsed.data] : [];
  });
  if (challenges.length < 3) throw new PlanGenerationError("A mission could not be built for this goal. Create the steps yourself with New challenge.");
  return { summary: t(path.summary), challenges };
}
