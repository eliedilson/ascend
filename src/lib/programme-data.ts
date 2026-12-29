import "server-only";
import { getSession } from "@/lib/data";
import type { MyProgramme, Pace, Programme, ProgrammeStep, StepState } from "@/lib/programmes";

/** Every programme on offer, with its steps. Empty where the programmes are not installed yet. */
export async function getProgrammes(): Promise<{ programmes: Programme[]; steps: ProgrammeStep[] }> {
  const { supabase } = await getSession();
  const list = (columns: string) => supabase.from("programmes").select(columns).eq("active", true).order("sort_order");
  const [first, { data: steps }] = await Promise.all([
    list("id, pillar, title, summary, outcome, badge_id, premium, active, sort_order, follows"),
    supabase.from("programme_steps").select("id, programme_id, week, due_week, position, title, description, target_value, unit, duration_days, difficulty, scales").order("week").order("position"),
  ]);
  // Before the second-month database file is run there is no "follows" column: every programme is then a first month.
  const answer = first.error ? await list("id, pillar, title, summary, outcome, badge_id, premium, active, sort_order") : first;
  if (answer.error || !answer.data) return { programmes: [], steps: [] };
  const programmes = (answer.data as unknown as Omit<Programme, "follows">[]).map((p) => ({ follows: null, ...p })) as Programme[];
  const known = new Set(programmes.map((p) => p.id));
  return { programmes, steps: ((steps ?? []) as ProgrammeStep[]).filter((s) => known.has(s.programme_id)) };
}

type Run = { id: string; programme_id: string; pace: Pace; status: MyProgramme["status"]; week: number; skipped: string[]; started_at: string; completed_at: string | null };

/** The person's runs: the one they are on, and the ones they finished. */
export async function getMyProgrammes(steps: ProgrammeStep[]): Promise<{ current: MyProgramme | null; finished: MyProgramme[] }> {
  const { supabase, user } = await getSession();
  const { data: runs, error } = await supabase
    .from("user_programmes")
    .select("id, programme_id, pace, status, week, skipped, started_at, completed_at")
    .eq("user_id", user.id)
    .in("status", ["active", "completed"])
    .order("started_at", { ascending: false });
  if (error || !runs?.length) return { current: null, finished: [] };

  const { data: rows } = await supabase
    .from("user_challenges")
    .select("id, status, progress, created_at, user_programme_id, programme_step_id, challenge:challenges!inner(target_value)")
    .eq("user_id", user.id)
    .in("user_programme_id", runs.map((r) => r.id))
    .order("created_at", { ascending: true });

  const build = (run: Run): MyProgramme => {
    const own = steps.filter((s) => s.programme_id === run.programme_id);
    const state: MyProgramme["steps"] = {};
    for (const step of own) {
      if (run.skipped.includes(step.id)) {
        state[step.id] = { state: "left-out", userChallengeId: null, progress: 0, target: Number(step.target_value) };
        continue;
      }
      // The latest try of the step is the one that counts, unless an earlier one was verified.
      const tries = (rows ?? []).filter((r) => r.user_programme_id === run.id && r.programme_step_id === step.id);
      const row = tries.find((r) => r.status === "completed") ?? tries[tries.length - 1];
      const target = row ? Number((row.challenge as unknown as { target_value: number }).target_value) : Number(step.target_value);
      const what: StepState = !row ? "ahead" : row.status === "completed" ? "done" : row.status === "active" ? "running" : "closed";
      state[step.id] = { state: what, userChallengeId: row?.id ?? null, progress: row ? Number(row.progress) : 0, target };
    }
    const counted = own.filter((s) => !run.skipped.includes(s.id));
    return { ...run, steps: state, done: counted.filter((s) => state[s.id].state === "done").length, total: counted.length };
  };

  const all = (runs as Run[]).map(build);
  return { current: all.find((r) => r.status === "active") ?? null, finished: all.filter((r) => r.status === "completed") };
}

export type SquadProgramme = { user_id: string; display_name: string | null; username: string; programme_id: string; week: number };

/** Squad mates who are on a programme right now. */
export async function getSquadProgrammes(): Promise<SquadProgramme[]> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("squad_programmes");
  return error || !data ? [] : (data as SquadProgramme[]);
}

/** For a challenge that is a step of a programme: which programme, and which week. */
export async function getProgrammeOfChallenge(userChallengeId: string): Promise<{ id: string; title: string; week: number } | null> {
  const { supabase } = await getSession();
  const { data, error } = await supabase
    .from("user_challenges")
    .select("programme_step:programme_steps(week, programme:programmes(id, title))")
    .eq("id", userChallengeId)
    .maybeSingle();
  const step = (data?.programme_step ?? null) as unknown as { week: number; programme: { id: string; title: string } | null } | null;
  return error || !step?.programme ? null : { id: step.programme.id, title: step.programme.title, week: step.week };
}
