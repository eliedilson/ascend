"use client";

import { QuickStart } from "./quick-start";
import { ArrowLeft, ArrowRight, Check, Lock, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Logo } from "@/components/logo";
import { PillarChip, PillarIcon } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Notice, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import type { Programme, ProgrammeStep } from "@/lib/programmes";
import { BASE_XP, DIFFICULTY_LABELS, PROOF_LABELS, type Answers, type Plan, type PlanChallenge, distinctPillars } from "@/lib/plan";
import { ChallengeEditor } from "@/components/challenge-editor";
import { acceptPlan, saveAnswers } from "./actions";

export type StoredAnswers = Partial<Record<keyof Answers, string | number | null>> & { current_step?: number };

type TextKey = "who_am_i" | "who_i_become" | "financial_freedom" | "biggest_dreams" | "skills_to_develop" | "habits_to_build" | "past_obstacles";
type RatingKey = "rating_body" | "rating_spirit" | "rating_heart" | "rating_finances";

type Step =
  | { kind: "text"; optional?: boolean; section: Section; key: TextKey; question: string; help: string; placeholder: string; ideas?: string[] }
  | { kind: "ratings"; section: Section; question: string; help: string }
  | { kind: "hours"; section: Section; question: string; help: string };

type Section = "About you" | "Your direction" | "Your starting line" | "Your pace";

/** The first three are all a starting plan needs. The rest are optional and can be skipped or answered later. */
const CORE_STEPS = 3;

const STEPS: Step[] = [
  {
    kind: "text",
    section: "Your direction",
    key: "biggest_dreams",
    question: "What do you want most?",
    help: "Tap what fits, or write it in your own words. No one sees this unless you share it.",
    placeholder: "Start my own business, take my parents to…",
    ideas: ["Start my own business", "Get fit and healthy", "Save money and clear my debts", "A better job or career", "Learn a new skill", "Grow spiritually", "Stronger family and friendships", "Travel more"],
  },
  { kind: "ratings", section: "Your starting line", question: "How are things right now?", help: "Rate each from 1 to 10. Honest beats flattering: this is only your starting line." },
  { kind: "hours", section: "Your pace", question: "How many hours a week can you realistically commit?", help: "ASCEND sizes your challenges to fit. Less than you hope is usually right." },
  { kind: "text", optional: true, section: "About you", key: "who_i_become", question: "Who do you want to become?", help: "Describe the person, not just the achievements.", placeholder: "Someone who keeps promises to himself, who…" },
  { kind: "text", optional: true, section: "About you", key: "who_am_i", question: "Who are you today?", help: "A few honest lines. Where you are in life, what your days look like.", placeholder: "I’m 24, working in retail, and I’ve been meaning to…" },
  {
    kind: "text",
    optional: true,
    section: "Your direction",
    key: "skills_to_develop",
    question: "What skills do you want to develop?",
    help: "List as many as you like. Tap an idea to add it, or write your own.",
    placeholder: "Sales, public speaking, Spanish, cooking…",
    ideas: ["Public speaking", "Sales", "Writing", "Coding", "A new language", "Cooking", "Managing money", "Leadership"],
  },
  {
    kind: "text",
    optional: true,
    section: "Your direction",
    key: "habits_to_build",
    question: "What habits do you want to build?",
    help: "The daily and weekly things you wish were automatic. Tap an idea to add it, or write your own.",
    placeholder: "Training three times a week, reading before bed…",
    ideas: ["Training three times a week", "Reading before bed", "A regular sleep time", "Tracking my spending", "Daily prayer or reflection", "Calling family every week", "Cooking at home"],
  },
  { kind: "text", optional: true, section: "Your direction", key: "financial_freedom", question: "What does financial freedom mean to you?", help: "In your own terms. It’s different for everyone.", placeholder: "Not worrying about rent. Being able to…" },
  {
    kind: "text",
    optional: true,
    section: "Your pace",
    key: "past_obstacles",
    question: "What has stopped you before?",
    help: "Your plan will be built around this, so be specific. Tap what fits, then add your own words.",
    placeholder: "I start strong and drop off after two weeks when…",
    ideas: ["I start strong, then drop off", "Work gets busy", "I take on too much at once", "Nobody holds me to it", "I lose track of progress", "Money is tight"],
  },
];

const RATINGS: { key: RatingKey; label: string; pillar: Pillar }[] = [
  { key: "rating_body", label: "Fitness and health", pillar: "body" },
  { key: "rating_spirit", label: "Spiritual life", pillar: "spirit" },
  { key: "rating_heart", label: "Emotional life", pillar: "heart" },
  { key: "rating_finances", label: "Finances", pillar: "wealth" },
];

type Draft = Record<TextKey, string> & Record<RatingKey, number> & { hours_per_week: number };

function toDraft(a: StoredAnswers): Draft {
  const text = (k: TextKey) => (typeof a[k] === "string" ? (a[k] as string) : "");
  const num = (k: RatingKey | "hours_per_week", fallback: number) => (typeof a[k] === "number" ? (a[k] as number) : fallback);
  return {
    who_am_i: text("who_am_i"),
    who_i_become: text("who_i_become"),
    financial_freedom: text("financial_freedom"),
    biggest_dreams: text("biggest_dreams"),
    skills_to_develop: text("skills_to_develop"),
    habits_to_build: text("habits_to_build"),
    past_obstacles: text("past_obstacles"),
    rating_body: num("rating_body", 5),
    rating_spirit: num("rating_spirit", 5),
    rating_heart: num("rating_heart", 5),
    rating_finances: num("rating_finances", 5),
    hours_per_week: num("hours_per_week", 5),
  };
}

async function postJson<T>(t: ReturnType<typeof useT>, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) {
    throw new Error(data?.error ?? t("Something went wrong. Try again."));
  }
  return data;
}

export function OnboardingFlow({
  initialAnswers,
  initialPlan,
  isRedo,
  programmes = [],
  programmeSteps = [],
  name = "",
  locale = "en",
}: {
  /** The name the account already has (from Google, say), to start the short way in with. */
  name?: string;
  locale?: "en" | "pt";
  initialAnswers: StoredAnswers;
  initialPlan: Plan | null;
  isRedo: boolean;
  /** The 30-day programmes a new person can begin with, in place of the starter challenges. */
  programmes?: Programme[];
  programmeSteps?: ProgrammeStep[];
}) {
  const t = useT();
  const [draft, setDraft] = useState<Draft>(() => toDraft(initialAnswers));
  const answered = (q: Step) => q.kind === "text" && typeof initialAnswers[q.key] === "string" && (initialAnswers[q.key] as string).trim() !== "";
  // The optional questions join the flow when the person asks for them, comes back to edit, or already answered some.
  const [extended, setExtended] = useState(() => isRedo || (initialAnswers.current_step ?? 0) >= CORE_STEPS || STEPS.slice(CORE_STEPS).some(answered));
  const steps = extended ? STEPS : STEPS.slice(0, CORE_STEPS);
  const [step, setStep] = useState(() =>
    isRedo ? 0 : Math.min(steps.length - 1, Math.max(0, initialAnswers.current_step ?? 0)),
  );
  const hasAnswers = STEPS.some(answered);
  const [stage, setStage] = useState<"intro" | "questions" | "generating" | "review">(
    initialPlan ? "review" : !isRedo && !hasAnswers ? "intro" : "questions",
  );
  const [plan, setPlan] = useState<Plan | null>(initialPlan);
  const [fromLibrary, setFromLibrary] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step, stage]);

  const current = steps[Math.min(step, steps.length - 1)];
  const empty = current.kind === "text" && draft[current.key].trim().length === 0;
  const skippable = current.kind === "text" && current.optional === true;
  const canContinue = !empty || skippable;

  async function generate() {
    setError(null);
    setStage("generating");
    try {
      const { plan: generated, fallback } = await postJson<{ plan: Plan; fallback?: boolean }>(t, "/api/onboarding/plan");
      setFromLibrary(fallback === true);
      setPlan(generated);
      setStage("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Something went wrong. Try again."));
      setStage("questions");
    }
  }

  /** Adds a suggested answer to the text, or takes it back out. */
  function toggleIdea(key: TextKey, idea: string) {
    const parts = draft[key].split(/\s*[,\n]\s*/).map((x) => x.trim()).filter(Boolean);
    const at = parts.findIndex((x) => x.toLowerCase() === idea.toLowerCase());
    if (at >= 0) parts.splice(at, 1);
    else parts.push(idea);
    setDraft({ ...draft, [key]: parts.join(", ") });
  }

  function next() {
    if (!canContinue || saving) return;
    setError(null);
    const isLast = step === steps.length - 1;
    const payload: Record<string, string | number> = { current_step: isLast ? step : step + 1 };
    if (current.kind === "text") payload[current.key] = draft[current.key].trim();
    if (current.kind === "ratings") for (const r of RATINGS) payload[r.key] = draft[r.key];
    if (current.kind === "hours") payload.hours_per_week = draft.hours_per_week;

    startSaving(async () => {
      const result = await saveAnswers(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (isLast) await generate();
      else setStep(step + 1);
    });
  }

  return (
    <div className="relative flex min-h-dvh flex-col">
      <header className="relative mx-auto flex w-full max-w-2xl items-center justify-between px-5 pt-6">
        <Logo />
        {stage === "questions" ? (
          <span className="tabular-nums text-xs text-ink-faint" aria-live="polite" data-step-count>
            {String(step + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
          </span>
        ) : null}
      </header>

      {stage === "questions" ? (
        <div className="relative mx-auto mt-5 h-1 w-full max-w-2xl px-5" aria-hidden>
          <div className="h-full overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
              style={{ width: `${((step + 1) / steps.length) * 100}%` }}
            />
          </div>
        </div>
      ) : null}

      <main className="relative mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 pb-10 pt-10 sm:pt-16">
        {stage === "intro" ? (
          <div className="rise-in flex flex-1 flex-col" data-onboarding-intro>
            <p className="eyebrow">{t("Welcome to ASCEND")}</p>
            <h1 ref={headingRef} tabIndex={-1} className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-ink outline-none sm:text-4xl">
              {t("Become everything you are capable of becoming.")}
            </h1>
            <p className="mt-3 text-lg leading-relaxed text-ink-muted" data-purpose>
              {t("ASCEND helps you turn what you want from life into small challenges you really do, and shows you how far you have come.")}
            </p>

            {/* The short way in comes first: a name and one thing to do. The plan questions are further down for those who want them. */}
            <QuickStart name={name} locale={locale} />

            <section className="mt-8" aria-labelledby="purpose-heading">
              <h2 id="purpose-heading" className="text-sm font-medium text-ink-faint">
                {t("What ASCEND is for")}
              </h2>
              <ul className="mt-3 space-y-2" data-purpose-points>
                {[
                  { title: t("A plan made from your dreams"), body: t("You say what you want. ASCEND turns it into challenges with clear steps and dates.") },
                  { title: t("Real progress, with proof"), body: t("You do each challenge in real life and show that you did it. That is how you earn XP and move up a level.") },
                  { title: t("With people who push you forward"), body: t("Join a team of friends who keep each other going, or go at your own pace.") },
                ].map((item) => (
                  <li key={item.title} className="rounded-[10px] bg-surface-2/60 p-4">
                    <span className="block text-sm font-medium text-ink">{item.title}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-ink-muted">{item.body}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-6" aria-labelledby="areas-heading">
              <h2 id="areas-heading" className="text-sm font-medium text-ink-faint">
                {t("You grow in six areas of life")}
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2" data-purpose-areas>
                {PILLARS.map((p) => (
                  <li key={p}>
                    <PillarChip pillar={p} />
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-8 border-t border-line pt-6" aria-labelledby="start-heading" data-intro-start>
              <h2 id="start-heading" className="text-base font-medium text-ink">
                {t("Or get a full plan")}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{t("Three quick questions, a few seconds. ASCEND drafts your plan and nothing starts until you approve it.")}</p>
              <ul className="mt-3 space-y-2 text-sm text-ink-muted">
                <li className="flex items-start gap-2">
                  <Lock size={15} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />
                  {t("Your answers are private. Nobody else sees them, and you can change them later.")}
                </li>
                <li className="flex items-start gap-2">
                  <Check size={15} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />
                  {t("Each answer saves as you go, so you can stop and come back.")}
                </li>
              </ul>
            </section>

            <div className="mt-6 flex justify-end" data-intro-begin>
              <Button size="lg" variant="secondary" className="w-full sm:w-auto" onClick={() => setStage("questions")}>
                {t("Begin")}
                <ArrowRight size={16} aria-hidden />
              </Button>
            </div>
          </div>
        ) : null}

        {stage === "questions" ? (
          <form
            key={step}
            className="rise-in flex flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <p className="eyebrow" data-section>
              {t(current.section)}
            </p>
            <h1 ref={headingRef} tabIndex={-1} className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-ink outline-none sm:text-4xl">
              {t(current.question)}
            </h1>
            <p className="mt-3 text-ink-muted">{t(current.help)}</p>
            {skippable ? (
              <p className="mt-2 text-sm text-ink-faint" data-optional="">
                {t("Optional. Skip it if you prefer: your plan works without it.")}
              </p>
            ) : null}

            <div className="mt-8 flex flex-col">
              {current.kind === "text" ? (
                <Textarea
                  aria-label={t(current.question)}
                  // With ideas to tap, the keyboard stays down until the person chooses to type.
                  autoFocus={!current.ideas}
                  rows={current.ideas ? 3 : 6}
                  maxLength={2000}
                  placeholder={t(current.placeholder)}
                  value={draft[current.key]}
                  onChange={(e) => setDraft({ ...draft, [current.key]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      next();
                    }
                  }}
                  className={cn("text-base", current.ideas ? "min-h-24" : "min-h-44")}
                />
              ) : null}

              {current.kind === "text" && current.ideas ? (
                <ul className="order-first mb-4 flex flex-wrap gap-2" aria-label={t("Ideas you can add")}>
                  {current.ideas.map((idea) => {
                    // The words that go into the answer are the ones on the chip, in the reader's language.
                    const label = t(idea);
                    const on = draft[current.key].toLowerCase().split(/\s*[,\n]\s*/).includes(label.toLowerCase());
                    return (
                      <li key={idea}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleIdea(current.key, label)}
                          className={cn(
                            "inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                            on ? "border-primary/60 bg-primary/10 text-ink" : "border-line bg-surface text-ink-muted hover:text-ink",
                          )}
                        >
                          {on ? <Check size={13} aria-hidden /> : <Plus size={13} aria-hidden />}
                          {label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              {current.kind === "ratings" ? (
                <div className="space-y-6">
                  {RATINGS.map((r) => (
                    <div key={r.key}>
                      <div className="flex items-center justify-between">
                        <label htmlFor={r.key} className="flex items-center gap-2 text-sm font-medium text-ink">
                          <PillarIcon pillar={r.pillar} muted />
                          {t(r.label)}
                        </label>
                        <output htmlFor={r.key} className="text-sm tabular-nums text-ink">
                          {draft[r.key]}
                          <span className="text-ink-faint"> / 10</span>
                        </output>
                      </div>
                      <input
                        id={r.key}
                        type="range"
                        min={1}
                        max={10}
                        step={1}
                        value={draft[r.key]}
                        onChange={(e) => setDraft({ ...draft, [r.key]: Number(e.target.value) })}
                        className="mt-2 w-full cursor-pointer"
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              {current.kind === "hours" ? (
                <div>
                  <div className="flex items-baseline gap-3">
                    <output htmlFor="hours" className="text-6xl font-semibold tabular-nums tracking-tight text-ink">
                      {draft.hours_per_week}
                    </output>
                    <span className="text-ink-muted">{t("hours per week")}</span>
                  </div>
                  <input
                    id="hours"
                    aria-label={t("Hours per week")}
                    type="range"
                    min={1}
                    max={40}
                    step={1}
                    value={Math.min(40, draft.hours_per_week)}
                    onChange={(e) => setDraft({ ...draft, hours_per_week: Number(e.target.value) })}
                    className="mt-5 w-full cursor-pointer"
                  />
                  <p className="mt-3 text-sm text-ink-faint">
                    {t("About {n} minutes a day.", { n: Math.round((draft.hours_per_week / 7) * 60) })}
                  </p>
                </div>
              ) : null}
            </div>

            {error ? (
              <div className="mt-6">
                <Notice>{error}</Notice>
              </div>
            ) : null}

            <div className="mt-auto flex items-center justify-between gap-3 pt-10">
              <Button variant="ghost" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0 || saving}>
                <ArrowLeft size={16} aria-hidden />
                {t("Back")}
              </Button>
              <div className="flex items-center gap-4">
                {current.kind === "text" ? (
                  <span className="hidden text-xs text-ink-faint sm:inline">{t("Saved as you go · Ctrl / ⌘ + Enter")}</span>
                ) : null}
                <Button type="submit" size="lg" disabled={!canContinue || saving}>
                  {saving ? t("Saving…") : step === steps.length - 1 ? t("Build my plan") : skippable && empty ? t("Skip") : t("Continue")}
                  {!saving ? <ArrowRight size={16} aria-hidden /> : null}
                </Button>
              </div>
            </div>
          </form>
        ) : null}

        {stage === "generating" ? (
          <div className="rise-in flex flex-1 flex-col items-center justify-center text-center" role="status" aria-live="polite">
            <div className="grid grid-cols-3 gap-4">
              {PILLARS.map((p) => (
                <span
                  key={p}
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-surface"
                >
                  <PillarIcon pillar={p} size={20} muted />
                </span>
              ))}
            </div>
            <h1 ref={headingRef} tabIndex={-1} className="mt-10 text-2xl font-semibold tracking-tight text-ink outline-none">
              {t("ASCEND AI is reading your answers")}
            </h1>
            <p className="mt-2 max-w-sm text-ink-muted">
              {t("Drafting your mission statement and starter challenges. This usually takes under a minute.")}
            </p>
          </div>
        ) : null}

        {stage === "review" && plan ? (
          <Review
            plan={plan}
            fromLibrary={fromLibrary}
            isRedo={isRedo}
            programmes={programmes}
            programmeSteps={programmeSteps}
            headingRef={headingRef}
            onRegenerate={generate}
            onEditAnswers={() => {
              setStep(0);
              setStage("questions");
            }}
            onMore={() => {
              setExtended(true);
              setStep(CORE_STEPS);
              setStage("questions");
            }}
          />
        ) : null}
      </main>
    </div>
  );
}

function Review({
  plan,
  fromLibrary,
  isRedo,
  programmes,
  programmeSteps,
  headingRef,
  onRegenerate,
  onEditAnswers,
  onMore,
}: {
  plan: Plan;
  fromLibrary: boolean;
  isRedo: boolean;
  programmes: Programme[];
  programmeSteps: ProgrammeStep[];
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onRegenerate: () => void;
  onEditAnswers: () => void;
  onMore: () => void;
}) {
  const t = useT();
  const [mission, setMission] = useState(plan.mission_statement);
  const [challenges, setChallenges] = useState<PlanChallenge[]>(plan.challenges);
  const [editing, setEditing] = useState<number | null>(null);
  // Begin with the starter challenges, or with one 30-day programme in their place.
  const [programme, setProgramme] = useState<string | null>(null);
  const offered = isRedo ? [] : programmes;
  const [replacing, setReplacing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accepting, startAccepting] = useTransition();

  const missionValid = mission.trim().length >= 10 && mission.length <= 600;
  const challengesValid = challenges.every((c) => c.title.trim().length >= 3 && c.unit.trim() && c.target_value > 0 && c.duration_days >= 1);
  const pillarCount = distinctPillars(challenges);

  async function replace(index: number) {
    setError(null);
    setReplacing(index);
    try {
      const { challenge } = await postJson<{ challenge: PlanChallenge }>(t, "/api/onboarding/replace", { challenges, index });
      setChallenges((list) => list.map((c, i) => (i === index ? challenge : c)));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Something went wrong. Try again."));
    } finally {
      setReplacing(null);
    }
  }

  function accept() {
    setError(null);
    startAccepting(async () => {
      const result = await acceptPlan(programme ? { mission_statement: mission, programme } : { mission_statement: mission, challenges });
      if (result && !result.ok) setError(result.error);
    });
  }

  const busy = accepting || replacing !== null;

  return (
    <div className="rise-in">
      <p className="eyebrow">{t("Your starting plan · draft")}</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-3 text-3xl font-semibold tracking-tight text-ink outline-none sm:text-4xl">
        {t("Here’s where you begin.")}
      </h1>
      <p className="mt-3 text-ink-muted">
        {t("Everything below is a draft. Edit it, replace what doesn’t fit, remove what you don’t want.")}
      </p>
      {fromLibrary ? (
        <div className="mt-5">
          <Notice tone="info">
            {t(
              "ASCEND AI is unavailable right now, so this plan was built from your own answers and the challenge library. Your mission is the words you wrote. Edit it freely.",
            )}
          </Notice>
        </div>
      ) : null}

      <section className="mt-9" aria-labelledby="mission-heading">
        <h2 id="mission-heading" className="text-sm font-medium text-ink">
          {t("Your mission statement")}
        </h2>
        <Textarea
          aria-labelledby="mission-heading"
          className="mt-2 text-base"
          rows={4}
          maxLength={600}
          value={mission}
          onChange={(e) => setMission(e.target.value)}
        />
        <p className={cn("mt-1.5 text-xs", missionValid ? "text-ink-faint" : "text-danger")}>
          {missionValid ? `${mission.length} / 600` : t("Your mission statement needs at least 10 characters.")}
        </p>
      </section>

      {!isRedo ? (
        <section className="mt-8" aria-labelledby="baseline-heading">
          <h2 id="baseline-heading" className="text-sm font-medium text-ink">
            {t("Your starting line")}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t("A baseline from your answers, out of 100. It starts low on purpose. The rest is earned through verified challenges.")}
          </p>
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {PILLARS.map((p) => (
              <li key={p} className="rounded-[10px] border border-line bg-surface px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <PillarIcon pillar={p} size={13} muted />
                  {t(PILLAR_META[p].label)}
                </span>
                <span className="mt-1 block text-lg tabular-nums text-ink">{plan.starting_scores[p]}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {offered.length ? (
        <section className="mt-8" aria-labelledby="begin-heading" data-begin-with>
          <h2 id="begin-heading" className="text-sm font-medium text-ink">
            {t("How do you want to begin?")}
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-labelledby="begin-heading">
            {[
              { id: "challenges", on: programme === null, title: t("Starter challenges"), hint: t("A few challenges drafted from your answers."), pick: () => setProgramme(null) },
              { id: "programme", on: programme !== null, title: t("A 30-day programme"), hint: t("One part of your life, already broken into small weekly steps."), pick: () => setProgramme(programme ?? offered[0].id) },
            ].map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={o.on}
                disabled={busy}
                onClick={o.pick}
                data-begin={o.id}
                className={cn("rounded-[10px] border px-4 py-3 text-left transition-colors", o.on ? "border-line-strong bg-surface-2" : "border-line hover:border-line-strong")}
              >
                <span className="block text-sm font-medium text-ink">{o.title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{o.hint}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {programme !== null ? (
        <section className="mt-6" aria-labelledby="programme-heading" data-begin-programmes>
          <h2 id="programme-heading" className="text-sm font-medium text-ink">
            {t("Choose one programme")}
          </h2>
          <ul className="mt-3 space-y-2">
            {offered.map((p) => {
              const on = programme === p.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={busy}
                    onClick={() => setProgramme(p.id)}
                    data-begin-programme={p.id}
                    className={cn("w-full rounded-[14px] border px-4 py-3.5 text-left transition-colors", on ? "border-line-strong bg-surface" : "border-line hover:border-line-strong")}
                  >
                    <span className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <PillarIcon pillar={p.pillar} size={13} muted />
                      {t(PILLAR_META[p.pillar].label)}
                    </span>
                    <span className="mt-1.5 block font-semibold text-ink">{t(p.title)}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{t(p.summary)}</span>
                    {on ? (
                      <span className="mt-3 block space-y-1 text-sm text-ink-muted" data-begin-weeks>
                        {[1, 2, 3, 4].map((week) => (
                          <span key={week} className="block">
                            <span className="text-ink">{t("Week {n}", { n: week })}:</span>{" "}
                            {programmeSteps
                              .filter((s) => s.programme_id === p.id && s.week === week)
                              .map((s) => t(s.title))
                              .join(" · ")}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-ink-faint">{t("Week 1 begins today. Nothing later starts until the week before it is done. You can leave the programme at any time.")}</p>
        </section>
      ) : null}

      <section className={cn("mt-8", programme !== null && "hidden")} aria-labelledby="challenges-heading">
        <div className="flex items-end justify-between gap-3">
          <h2 id="challenges-heading" className="text-sm font-medium text-ink">
            {t("Starter challenges")}
          </h2>
          <span className="text-xs text-ink-faint">
            {t.n(challenges.length, "{n} challenge", "{n} challenges")} · {t.n(pillarCount, "{n} pillar", "{n} pillars")}
          </span>
        </div>

        <ul className="mt-3 space-y-3">
          {challenges.map((c, i) => (
            <li key={i} className="rounded-[14px] border border-line bg-surface p-4 sm:p-5">
              {replacing === i ? (
                <p className="py-6 text-center text-sm text-ink-muted" role="status">
                  {t("Finding a different challenge…")}
                </p>
              ) : editing === i ? (
                <ChallengeEditor
                  challenge={c}
                  onChange={(updated) => setChallenges((list) => list.map((x, j) => (j === i ? updated : x)))}
                  onDone={() => setEditing(null)}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {c.pillars.map((p) => (
                      <PillarChip key={p} pillar={p} muted />
                    ))}
                    <span className="ml-auto tabular-nums text-xs text-ink-faint">
                      {t(DIFFICULTY_LABELS[c.difficulty])} · {c.verification_level === "self" ? BASE_XP[c.difficulty] / 2 : BASE_XP[c.difficulty]} {t("XP")}
                    </span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-ink">{c.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{c.description}</p>
                  <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    <div className="flex gap-1.5">
                      <dt className="text-ink-faint">{t("Target")}</dt>
                      <dd className="text-ink">
                        {t.num(c.target_value)} {c.unit}
                      </dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="text-ink-faint">{t("Time")}</dt>
                      <dd className="text-ink">{t.locale === "en" ? `${c.duration_days} days` : t.n(c.duration_days, "{n} day", "{n} days")}</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="text-ink-faint">{t("Proof")}</dt>
                      <dd className="text-ink">{c.verification_level === "self" ? t("Self-verified") : t(PROOF_LABELS[c.proof_type])}</dd>
                    </div>
                  </dl>
                  {c.goal_link ? (
                    <p className="mt-3 border-l-2 border-primary/50 pl-3 text-sm text-ink-muted">{c.goal_link}</p>
                  ) : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setEditing(i)} disabled={busy}>
                      <Pencil size={14} aria-hidden />
                      {t("Edit")}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => replace(i)} disabled={busy}>
                      <RefreshCw size={14} aria-hidden />
                      {t("Replace")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setChallenges((list) => list.filter((_, j) => j !== i))}
                      disabled={busy || challenges.length <= 1}
                      aria-label={t("Remove {title}", { title: c.title })}
                    >
                      <Trash2 size={14} aria-hidden />
                      {t("Remove")}
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      {error ? (
        <div className="mt-6">
          <Notice>{error}</Notice>
        </div>
      ) : null}

      <p className="mt-8 text-sm text-ink-muted" data-more-questions="">
        {t("Want a plan that fits you more closely?")}{" "}
        <button type="button" onClick={onMore} disabled={busy} className="text-primary hover:underline disabled:opacity-60">
          {t("Answer a few more questions")}
        </button>{" "}
        {t("(optional, you can skip any of them).")}
      </p>

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onEditAnswers} disabled={busy}>
            {t("Edit my answers")}
          </Button>
          <Button variant="ghost" size="sm" onClick={onRegenerate} disabled={busy}>
            {t("Regenerate plan")}
          </Button>
        </div>
        <Button size="lg" onClick={accept} disabled={busy || !missionValid || (programme === null && (editing !== null || !challengesValid))} data-accept-plan>
          {accepting ? t("Starting…") : isRedo ? t("Add these challenges") : t("Start my ascent")}
          {!accepting ? <ArrowRight size={16} aria-hidden /> : null}
        </Button>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-ink-faint">
        {t("ASCEND AI offers suggestions, not guarantees or professional advice. For health or financial decisions that matter, talk to a qualified professional.")}
      </p>
    </div>
  );
}
