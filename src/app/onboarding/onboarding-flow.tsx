"use client";

import { ArrowLeft, ArrowRight, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Logo } from "@/components/logo";
import { PillarChip, PillarIcon } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Notice, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import { BASE_XP, DIFFICULTY_LABELS, PROOF_LABELS, type Answers, type Plan, type PlanChallenge, distinctPillars } from "@/lib/plan";
import { ChallengeEditor } from "@/components/challenge-editor";
import { acceptPlan, saveAnswers } from "./actions";

export type StoredAnswers = Partial<Record<keyof Answers, string | number | null>> & { current_step?: number };

type TextKey = "who_am_i" | "who_i_become" | "financial_freedom" | "biggest_dreams" | "skills_to_develop" | "habits_to_build" | "past_obstacles";
type RatingKey = "rating_body" | "rating_spirit" | "rating_heart" | "rating_finances";

type Step =
  | { kind: "text"; key: TextKey; question: string; help: string; placeholder: string }
  | { kind: "ratings"; question: string; help: string }
  | { kind: "hours"; question: string; help: string };

const STEPS: Step[] = [
  { kind: "text", key: "who_am_i", question: "Who are you today?", help: "A few honest lines. Where you are in life, what your days look like.", placeholder: "I’m 24, working in retail, and I’ve been meaning to…" },
  { kind: "text", key: "who_i_become", question: "Who do you want to become?", help: "Describe the person, not just the achievements.", placeholder: "Someone who keeps promises to himself, who…" },
  { kind: "text", key: "financial_freedom", question: "What does financial freedom mean to you?", help: "In your own terms — it’s different for everyone.", placeholder: "Not worrying about rent. Being able to…" },
  { kind: "text", key: "biggest_dreams", question: "What are your biggest dreams?", help: "Big and specific is welcome. No one sees this unless you share it.", placeholder: "Start my own business, take my parents to…" },
  { kind: "text", key: "skills_to_develop", question: "What skills do you want to develop?", help: "List as many as you like.", placeholder: "Sales, public speaking, Spanish, cooking…" },
  { kind: "text", key: "habits_to_build", question: "What habits do you want to build?", help: "The daily and weekly things you wish were automatic.", placeholder: "Training three times a week, reading before bed…" },
  { kind: "ratings", question: "How are things right now?", help: "Rate each from 1 to 10. Honest beats flattering — this is only your starting line." },
  { kind: "hours", question: "How many hours a week can you realistically commit?", help: "ASCEND sizes your challenges to fit. Less than you hope is usually right." },
  { kind: "text", key: "past_obstacles", question: "What has stopped you before?", help: "Your plan will be built around this, so be specific.", placeholder: "I start strong and drop off after two weeks when…" },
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

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) {
    throw new Error(data?.error ?? "Something went wrong. Try again.");
  }
  return data;
}

export function OnboardingFlow({
  initialAnswers,
  initialPlan,
  isRedo,
}: {
  initialAnswers: StoredAnswers;
  initialPlan: Plan | null;
  isRedo: boolean;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(initialAnswers));
  const [step, setStep] = useState(() =>
    isRedo ? 0 : Math.min(STEPS.length - 1, Math.max(0, initialAnswers.current_step ?? 0)),
  );
  const [stage, setStage] = useState<"questions" | "generating" | "review">(initialPlan ? "review" : "questions");
  const [plan, setPlan] = useState<Plan | null>(initialPlan);
  const [fromLibrary, setFromLibrary] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step, stage]);

  const current = STEPS[step];
  const canContinue = current.kind !== "text" || draft[current.key].trim().length > 0;

  async function generate() {
    setError(null);
    setStage("generating");
    try {
      const { plan: generated, fallback } = await postJson<{ plan: Plan; fallback?: boolean }>("/api/onboarding/plan");
      setFromLibrary(fallback === true);
      setPlan(generated);
      setStage("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      setStage("questions");
    }
  }

  function next() {
    if (!canContinue || saving) return;
    setError(null);
    const isLast = step === STEPS.length - 1;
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
      <div className="grid-backdrop pointer-events-none absolute inset-0" aria-hidden />
      <header className="relative mx-auto flex w-full max-w-2xl items-center justify-between px-5 pt-6">
        <Logo />
        {stage === "questions" ? (
          <span className="font-mono text-xs tracking-widest text-ink-faint" aria-live="polite">
            {String(step + 1).padStart(2, "0")} / {String(STEPS.length).padStart(2, "0")}
          </span>
        ) : null}
      </header>

      {stage === "questions" ? (
        <div className="relative mx-auto mt-5 h-1 w-full max-w-2xl px-5" aria-hidden>
          <div className="h-full overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
              style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
            />
          </div>
        </div>
      ) : null}

      <main className="relative mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 pb-10 pt-10 sm:pt-16">
        {stage === "questions" ? (
          <form
            key={step}
            className="rise-in flex flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-semibold leading-tight tracking-tight text-ink outline-none sm:text-4xl">
              {current.question}
            </h1>
            <p className="mt-3 text-ink-muted">{current.help}</p>

            <div className="mt-8">
              {current.kind === "text" ? (
                <Textarea
                  aria-label={current.question}
                  autoFocus
                  rows={6}
                  maxLength={2000}
                  placeholder={current.placeholder}
                  value={draft[current.key]}
                  onChange={(e) => setDraft({ ...draft, [current.key]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      next();
                    }
                  }}
                  className="min-h-44 text-base"
                />
              ) : null}

              {current.kind === "ratings" ? (
                <div className="space-y-6">
                  {RATINGS.map((r) => (
                    <div key={r.key}>
                      <div className="flex items-center justify-between">
                        <label htmlFor={r.key} className="flex items-center gap-2 text-sm font-medium text-ink">
                          <PillarIcon pillar={r.pillar} />
                          {r.label}
                        </label>
                        <output htmlFor={r.key} className="font-mono text-sm tabular-nums text-ink">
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
                    <span className="text-ink-muted">hours per week</span>
                  </div>
                  <input
                    id="hours"
                    aria-label="Hours per week"
                    type="range"
                    min={1}
                    max={40}
                    step={1}
                    value={Math.min(40, draft.hours_per_week)}
                    onChange={(e) => setDraft({ ...draft, hours_per_week: Number(e.target.value) })}
                    className="mt-5 w-full cursor-pointer"
                  />
                  <p className="mt-3 text-sm text-ink-faint">
                    About {Math.round((draft.hours_per_week / 7) * 60)} minutes a day.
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
                Back
              </Button>
              <div className="flex items-center gap-4">
                {current.kind === "text" ? (
                  <span className="hidden text-xs text-ink-faint sm:inline">Ctrl / ⌘ + Enter</span>
                ) : null}
                <Button type="submit" size="lg" disabled={!canContinue || saving}>
                  {saving ? "Saving…" : step === STEPS.length - 1 ? "Build my plan" : "Continue"}
                  {!saving ? <ArrowRight size={16} aria-hidden /> : null}
                </Button>
              </div>
            </div>
          </form>
        ) : null}

        {stage === "generating" ? (
          <div className="rise-in flex flex-1 flex-col items-center justify-center text-center" role="status" aria-live="polite">
            <div className="grid grid-cols-3 gap-4">
              {PILLARS.map((p, i) => (
                <span
                  key={p}
                  className="orbit-pulse flex h-12 w-12 items-center justify-center rounded-full border border-line bg-surface"
                  style={{ animationDelay: `${i * 0.18}s` }}
                >
                  <PillarIcon pillar={p} size={20} />
                </span>
              ))}
            </div>
            <h1 ref={headingRef} tabIndex={-1} className="mt-10 text-2xl font-semibold tracking-tight text-ink outline-none">
              ASCEND AI is reading your answers
            </h1>
            <p className="mt-2 max-w-sm text-ink-muted">
              Drafting your mission statement and starter challenges. This usually takes under a minute.
            </p>
          </div>
        ) : null}

        {stage === "review" && plan ? (
          <Review
            plan={plan}
            fromLibrary={fromLibrary}
            isRedo={isRedo}
            headingRef={headingRef}
            onRegenerate={generate}
            onEditAnswers={() => {
              setStep(0);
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
  headingRef,
  onRegenerate,
  onEditAnswers,
}: {
  plan: Plan;
  fromLibrary: boolean;
  isRedo: boolean;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onRegenerate: () => void;
  onEditAnswers: () => void;
}) {
  const [mission, setMission] = useState(plan.mission_statement);
  const [challenges, setChallenges] = useState<PlanChallenge[]>(plan.challenges);
  const [editing, setEditing] = useState<number | null>(null);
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
      const { challenge } = await postJson<{ challenge: PlanChallenge }>("/api/onboarding/replace", { challenges, index });
      setChallenges((list) => list.map((c, i) => (i === index ? challenge : c)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setReplacing(null);
    }
  }

  function accept() {
    setError(null);
    startAccepting(async () => {
      const result = await acceptPlan({ mission_statement: mission, challenges });
      if (result && !result.ok) setError(result.error);
    });
  }

  const busy = accepting || replacing !== null;

  return (
    <div className="rise-in">
      <p className="eyebrow">Your starting plan · draft</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-3 text-3xl font-semibold tracking-tight text-ink outline-none sm:text-4xl">
        Here’s where you begin.
      </h1>
      <p className="mt-3 text-ink-muted">
        Everything below is a draft. Edit it, replace what doesn’t fit, remove what you don’t want.
      </p>
      {fromLibrary ? (
        <div className="mt-5">
          <Notice tone="info">
            ASCEND AI is unavailable right now, so this plan was built from your own answers and the challenge library. Your mission is the words you wrote — edit
            it freely.
          </Notice>
        </div>
      ) : null}

      <section className="mt-9" aria-labelledby="mission-heading">
        <h2 id="mission-heading" className="text-sm font-medium text-ink">
          Your mission statement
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
          {missionValid ? `${mission.length} / 600` : "Your mission statement needs at least 10 characters."}
        </p>
      </section>

      {!isRedo ? (
        <section className="mt-8" aria-labelledby="baseline-heading">
          <h2 id="baseline-heading" className="text-sm font-medium text-ink">
            Your starting line
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            A baseline from your answers, out of 100. It starts low on purpose — the rest is earned through verified challenges.
          </p>
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {PILLARS.map((p) => (
              <li key={p} className="rounded-[10px] border border-line bg-surface px-3 py-2.5">
                <span className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <PillarIcon pillar={p} size={13} />
                  {PILLAR_META[p].label}
                </span>
                <span className="mt-1 block font-mono text-lg tabular-nums text-ink">{plan.starting_scores[p]}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-8" aria-labelledby="challenges-heading">
        <div className="flex items-end justify-between gap-3">
          <h2 id="challenges-heading" className="text-sm font-medium text-ink">
            Starter challenges
          </h2>
          <span className="text-xs text-ink-faint">
            {challenges.length} challenge{challenges.length === 1 ? "" : "s"} · {pillarCount} pillar{pillarCount === 1 ? "" : "s"}
          </span>
        </div>

        <ul className="mt-3 space-y-3">
          {challenges.map((c, i) => (
            <li key={i} className="rounded-[14px] border border-line bg-surface p-4 sm:p-5">
              {replacing === i ? (
                <p className="py-6 text-center text-sm text-ink-muted" role="status">
                  Finding a different challenge…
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
                      <PillarChip key={p} pillar={p} />
                    ))}
                    <span className="ml-auto font-mono text-xs text-ink-faint">
                      {DIFFICULTY_LABELS[c.difficulty]} · {c.verification_level === "self" ? BASE_XP[c.difficulty] / 2 : BASE_XP[c.difficulty]} XP
                    </span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-ink">{c.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{c.description}</p>
                  <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    <div className="flex gap-1.5">
                      <dt className="text-ink-faint">Target</dt>
                      <dd className="text-ink">
                        {c.target_value.toLocaleString("en-US")} {c.unit}
                      </dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="text-ink-faint">Time</dt>
                      <dd className="text-ink">{c.duration_days} days</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="text-ink-faint">Proof</dt>
                      <dd className="text-ink">{c.verification_level === "self" ? "Self-verified" : PROOF_LABELS[c.proof_type]}</dd>
                    </div>
                  </dl>
                  {c.goal_link ? (
                    <p className="mt-3 border-l-2 border-primary/50 pl-3 text-sm text-ink-muted">{c.goal_link}</p>
                  ) : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setEditing(i)} disabled={busy}>
                      <Pencil size={14} aria-hidden />
                      Edit
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => replace(i)} disabled={busy}>
                      <RefreshCw size={14} aria-hidden />
                      Replace
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setChallenges((list) => list.filter((_, j) => j !== i))}
                      disabled={busy || challenges.length <= 1}
                      aria-label={`Remove ${c.title}`}
                    >
                      <Trash2 size={14} aria-hidden />
                      Remove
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

      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onEditAnswers} disabled={busy}>
            Edit my answers
          </Button>
          <Button variant="ghost" size="sm" onClick={onRegenerate} disabled={busy}>
            Regenerate plan
          </Button>
        </div>
        <Button size="lg" onClick={accept} disabled={busy || editing !== null || !missionValid || !challengesValid}>
          {accepting ? "Starting…" : isRedo ? "Add these challenges" : "Start my ascent"}
          {!accepting ? <ArrowRight size={16} aria-hidden /> : null}
        </Button>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-ink-faint">
        ASCEND AI offers suggestions, not guarantees or professional advice. For health or financial decisions that
        matter, talk to a qualified professional.
      </p>
    </div>
  );
}
