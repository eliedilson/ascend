import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { requireAdmin } from "@/lib/admin-data";
import { PILLAR_META, isPillar } from "@/lib/pillars";
import { ProgrammeForm, StepForm } from "./programme-forms";

type ProgrammeRow = { id: string; pillar: string; title: string; summary: string; outcome: string; premium: boolean; active: boolean; sort_order: number };
type StepRow = {
  id: string;
  programme_id: string;
  week: number;
  due_week: number;
  position: number;
  title: string;
  description: string;
  target_value: number | string;
  unit: string;
  duration_days: number;
};
type CountRow = { programme_id: string; active: number | string; completed: number | string; left_early: number | string };

const WEEKS = [1, 2, 3, 4];

export default async function AdminProgrammesPage() {
  const { supabase } = await requireAdmin();
  const [programmesResult, stepsResult, countsResult] = await Promise.all([
    supabase.from("programmes").select("id, pillar, title, summary, outcome, premium, active, sort_order").order("sort_order").order("id"),
    supabase
      .from("programme_steps")
      .select("id, programme_id, week, due_week, position, title, description, target_value, unit, duration_days")
      .order("week")
      .order("position"),
    supabase.rpc("admin_programme_counts"),
  ]);
  const ready = !programmesResult.error && !stepsResult.error;
  const programmes = (programmesResult.data ?? []) as ProgrammeRow[];
  const steps = (stepsResult.data ?? []) as StepRow[];
  const counts = new Map(((Array.isArray(countsResult.data) ? countsResult.data : []) as CountRow[]).map((c) => [c.programme_id, c]));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Programmes</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          The 30-day programmes, one per pillar: four weeks of steps that open one week at a time. Review the wording and the targets here.
        </p>
      </div>
      {!ready ? (
        <EmptyState title="Programmes are not set up yet" body="Run supabase/migrations/20270118000001_programmes.sql in the Supabase SQL Editor, then reload this page." />
      ) : (
        <>
          <Notice tone="info">
            Changes apply to people who start a step from now on; steps already running keep what they began with. Edited wording is shown as written, in every language, until a
            translation is added.
          </Notice>
          {programmes.length === 0 ? (
            <EmptyState title="No programmes yet" body="The programmes migration adds them. Run it again if this list stays empty." />
          ) : (
            programmes.map((p) => {
              const count = counts.get(p.id);
              const own = steps.filter((s) => s.programme_id === p.id);
              const figures = [
                { key: "active", label: "On it now", value: Number(count?.active ?? 0) },
                { key: "completed", label: "Finished", value: Number(count?.completed ?? 0) },
                { key: "left", label: "Left", value: Number(count?.left_early ?? 0) },
              ];
              return (
                <Card key={p.id} data-admin-programme={p.id}>
                  <CardHeader
                    eyebrow={isPillar(p.pillar) ? PILLAR_META[p.pillar].label : p.pillar}
                    title={p.title}
                    action={
                      <p className="shrink-0 text-right text-xs text-ink-muted">
                        <span data-programme-state={p.active ? "active" : "inactive"}>{p.active ? "Active" : "Not active"}</span>
                        <span aria-hidden="true"> · </span>
                        <span data-programme-plan={p.premium ? "premium" : "free"}>{p.premium ? "Premium" : "Free"}</span>
                      </p>
                    }
                  />
                  <dl className="mb-5 grid grid-cols-3 gap-2">
                    {figures.map((f) => (
                      <div key={f.key} className="rounded-[10px] bg-surface-2/60 px-3.5 py-3">
                        <dt className="text-xs text-ink-faint">{f.label}</dt>
                        <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink" data-programme-count={f.key}>
                          {f.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <ProgrammeForm programme={{ id: p.id, title: p.title, summary: p.summary, outcome: p.outcome, active: p.active, premium: p.premium }} />
                  <div className="mt-6 space-y-5">
                    {WEEKS.map((week) => {
                      const inWeek = own.filter((s) => s.week === week);
                      return (
                        <section key={week} data-admin-week={week} aria-label={`Week ${week}`}>
                          <h3 className="text-sm font-semibold text-ink">
                            Week {week}
                            <span className="ml-2 font-normal text-ink-faint">{inWeek.length === 1 ? "1 step" : `${inWeek.length} steps`}</span>
                          </h3>
                          {inWeek.length === 0 ? (
                            <p className="mt-2 text-sm text-ink-muted">No steps in this week.</p>
                          ) : (
                            <div className="mt-2 space-y-2">
                              {inWeek.map((s) => (
                                <div key={s.id}>
                                  {s.due_week > s.week ? <p className="mb-1 text-xs text-ink-faint">Runs until the end of week {s.due_week}.</p> : null}
                                  <StepForm step={{ id: s.id, title: s.title, description: s.description, target: Number(s.target_value), unit: s.unit, days: s.duration_days }} />
                                </div>
                              ))}
                            </div>
                          )}
                        </section>
                      );
                    })}
                  </div>
                </Card>
              );
            })
          )}
        </>
      )}
    </div>
  );
}
