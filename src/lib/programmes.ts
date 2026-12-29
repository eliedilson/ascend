import type { Pillar } from "@/lib/pillars";

export const PACES = ["gentle", "steady", "strong"] as const;
export type Pace = (typeof PACES)[number];
export const PACE_META: Record<Pace, { label: string; hint: string }> = {
  gentle: { label: "Gentle", hint: "Fewer days each week. Right for a full life or a first try." },
  steady: { label: "Steady", hint: "The programme as written." },
  strong: { label: "Strong", hint: "More days each week, for when you have room." },
};

export type Programme = {
  id: string;
  pillar: Pillar;
  title: string;
  summary: string;
  outcome: string;
  badge_id: string | null;
  premium: boolean;
  active: boolean;
  sort_order: number;
  /** A second month: the programme that has to be finished before this one is offered. */
  follows: string | null;
};

/** The programmes a person can begin: every first month, and each second month whose first they finished. */
export function onOffer<P extends { follows: string | null }>(programmes: P[], finished: Iterable<string> = []): P[] {
  const done = new Set(finished);
  return programmes.filter((p) => !p.follows || done.has(p.follows));
}

export type ProgrammeStep = {
  id: string;
  programme_id: string;
  week: number;
  due_week: number;
  position: number;
  title: string;
  description: string;
  target_value: number;
  unit: string;
  duration_days: number;
  difficulty: number;
  scales: boolean;
};

/** The same sum the database does: what a step asks for at a pace. */
export function programmeTarget(step: Pick<ProgrammeStep, "target_value" | "scales" | "duration_days">, pace: Pace): number {
  const target = Number(step.target_value);
  if (!step.scales || pace === "steady") return target;
  return pace === "gentle" ? Math.max(1, Math.floor(target * 0.75)) : Math.min(step.duration_days, Math.ceil(target * 1.25));
}

export type StepState = "done" | "running" | "closed" | "ahead" | "left-out";

/** A person's own run of a programme, with where each step stands. */
export type MyProgramme = {
  id: string;
  programme_id: string;
  pace: Pace;
  status: "active" | "completed" | "left";
  week: number;
  skipped: string[];
  started_at: string;
  completed_at: string | null;
  steps: Record<string, { state: StepState; userChallengeId: string | null; progress: number; target: number }>;
  done: number;
  total: number;
};

export const WEEKS = [1, 2, 3, 4] as const;
