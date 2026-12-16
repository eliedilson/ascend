import "server-only";

import { getSession } from "@/lib/data";

export type FirstStep = { key: "mission" | "challenge" | "progress" | "squad" | "dream"; title: string; body: string; href: string; done: boolean };

type Raw = { hidden: boolean; mission: boolean; challenge: boolean; progress: boolean; squad: boolean; dream: boolean; next_challenge: string | null };

/**
 * The first-days checklist, read from what the person has really done. Returns null when
 * there is nothing to show: it is hidden, finished, or this part of the database is not there yet.
 */
export async function getFirstSteps(): Promise<FirstStep[] | null> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("my_first_steps");
  if (error || !data) return null;
  const raw = data as Raw;
  if (raw.hidden) return null;

  const steps: FirstStep[] = [
    { key: "mission", title: "Write your mission", body: "The sentence everything else points back to.", href: "/profile", done: raw.mission },
    { key: "challenge", title: "Start a challenge", body: "One real commitment with a finish line.", href: "/challenges/new", done: raw.challenge },
    {
      key: "progress",
      title: "Log your first progress",
      body: "Do a little of it in real life, then record it here.",
      href: raw.next_challenge ? `/challenges/${raw.next_challenge}` : "/challenges",
      done: raw.progress,
    },
    { key: "dream", title: "Add a dream", body: "Something big, broken into steps you can reach.", href: "/dreams", done: raw.dream },
    { key: "squad", title: "Join or start a squad", body: "A few people who see your work and verify it.", href: "/squad", done: raw.squad },
  ];
  return steps.every((s) => s.done) ? null : steps;
}
