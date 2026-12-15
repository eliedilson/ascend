import { ArrowLeft, Lock, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DreamProgress } from "@/components/dream-card";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { getSession } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { getDream } from "@/lib/dream-data";
import { DREAM_CATEGORY_LABELS, SCENARIO_LABELS, formatMoney, formatMonths } from "@/lib/dreams";
import type { PlanChallenge } from "@/lib/plan";
import { DreamControls } from "./dream-controls";
import { Milestones } from "./milestones";
import { RoadmapButton } from "./roadmap-button";
import { SavingsForm } from "./savings-form";
import { VisionImage } from "./vision-image";

export const metadata: Metadata = { title: "Dream" };

const VISIBILITY = { private: "Private", squad: "Shared with your squad (title and progress only)", public: "Public (title and progress only)" } as const;

function PrivateTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs text-ink-faint">
      <Lock size={11} aria-hidden /> Only you
    </span>
  );
}

export default async function DreamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ user }, detail] = await Promise.all([getSession(), getDream(id)]);
  if (!detail) notFound();
  const { dream, milestones, linkable } = detail;
  const roadmap = dream.roadmap;
  const archived = dream.status === "archived";
  const money = (n: number) => formatMoney(n, dream.currency);

  const suggestions: Record<number, PlanChallenge[]> = {};
  for (const m of roadmap?.milestones ?? []) suggestions[m.percent] = m.challenges;

  const oneTime = roadmap?.cost.one_time_items.reduce((sum, i) => sum + i.amount, 0) ?? 0;
  const perYear = roadmap?.cost.ongoing_items.reduce((sum, i) => sum + i.amount_per_year, 0) ?? 0;
  const goal = dream.estimated_cost ?? (oneTime > 0 ? oneTime : null);
  const funded = goal ? Math.min(100, Math.round((dream.saved_amount / goal) * 100)) : null;
  const showMoney = roadmap ? roadmap.money_plan.applies || goal !== null : goal !== null;

  return (
    <div className="rise-in max-w-4xl">
      <Link href="/dreams" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> All dreams
      </Link>

      <VisionImage dreamId={dream.id} userId={user.id} url={dream.imageUrl} title={dream.title} />

      <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow">
            {DREAM_CATEGORY_LABELS[dream.category]}
            {dream.target_date ? ` · by ${formatDate(dream.target_date)}` : ""}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{dream.title}</h1>
          {dream.description ? <p className="mt-2 max-w-2xl whitespace-pre-line text-ink-muted">{dream.description}</p> : null}
          <p className="mt-2 text-xs text-ink-faint">{VISIBILITY[dream.visibility]}</p>
        </div>
        <Link href={`/dreams/${dream.id}/edit`} className={buttonClass("secondary", "sm")}>
          <Pencil size={15} aria-hidden /> Edit
        </Link>
      </div>

      {dream.status === "achieved" ? (
        <div className="mt-5">
          <Notice tone="success">
            You made this real{dream.achieved_at ? ` on ${formatDate(dream.achieved_at.slice(0, 10))}` : ""}. Every milestone reached.
          </Notice>
        </div>
      ) : archived ? (
        <div className="mt-5">
          <Notice tone="info">This dream is archived. It is hidden from your profile and squad until you bring it back.</Notice>
        </div>
      ) : null}

      <Card className="mt-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Progress</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-ink" data-testid="dream-progress">
              {dream.progress}%
            </p>
          </div>
          <p className="text-sm text-ink-muted">
            {milestones.filter((m) => m.completed_at).length} of {milestones.length || 4} milestones reached
          </p>
        </div>
        <div className="mt-3">
          <DreamProgress value={dream.progress} label="Dream progress" />
        </div>
      </Card>

      {!roadmap ? (
        <Card className="mt-4">
          <CardHeader eyebrow="Roadmap" title="No roadmap yet" />
          <p className="mb-4 text-sm text-ink-muted">
            Build the roadmap to get an honest feasibility view, the costs to plan for, three timelines and four milestones with challenges.
          </p>
          <RoadmapButton dreamId={dream.id} hasRoadmap={false} />
        </Card>
      ) : (
        <>
          {dream.roadmap_source === "library" ? (
            <div className="mt-4">
              <Notice tone="info">
                ASCEND AI is unavailable right now, so this roadmap was built from your own numbers and ASCEND’s standard structure. Everything works; rebuild it
                any time for a tailored version.
              </Notice>
            </div>
          ) : null}

          <Card className="mt-4">
            <CardHeader eyebrow="Feasibility" title="An honest look" action={<RoadmapButton dreamId={dream.id} hasRoadmap />} />
            <p className="text-sm leading-relaxed text-ink-muted">{roadmap.feasibility.summary}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Bullets title="Working in your favour" items={roadmap.feasibility.strengths} />
              <Bullets title="To plan for" items={roadmap.feasibility.challenges} />
            </div>
            {dream.roadmap_generated_at ? <p className="mt-4 text-xs text-ink-faint">Roadmap built {formatDate(dream.roadmap_generated_at.slice(0, 10))}. Estimates, not guarantees.</p> : null}
          </Card>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader eyebrow="Skills" title="What it takes to know" />
              <ul className="space-y-2 text-sm text-ink-muted">
                {roadmap.skills.map((s) => (
                  <li key={s} className="flex gap-2">
                    <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-faint" />
                    {s}
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader eyebrow="Timeline" title="Three scenarios" />
              <ul className="space-y-3">
                {roadmap.scenarios.map((s) => (
                  <li key={s.key} className="flex gap-3">
                    <div className="w-28 shrink-0">
                      <p className="text-sm font-medium text-ink">{SCENARIO_LABELS[s.key]}</p>
                      <p className="text-sm tabular-nums text-ink-muted">{formatMonths(s.months)}</p>
                    </div>
                    <p className="text-sm text-ink-muted">{s.summary}</p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}

      {showMoney ? (
        <Card className="mt-4">
          <CardHeader eyebrow="Cost and savings" title="The money side" action={<PrivateTag />} />
          {roadmap && (roadmap.cost.one_time_items.length || roadmap.cost.ongoing_items.length) ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <CostList title="One-time" items={roadmap.cost.one_time_items.map((i) => ({ label: i.label, value: money(i.amount) }))} total={oneTime ? money(oneTime) : null} />
              <CostList
                title="Every year after"
                items={roadmap.cost.ongoing_items.map((i) => ({ label: i.label, value: i.amount_per_year ? `${money(i.amount_per_year)}/yr` : "Get a quote" }))}
                total={perYear ? `${money(perYear)}/yr` : null}
              />
            </div>
          ) : null}
          {roadmap?.cost.notes ? <p className="mt-4 text-sm text-ink-faint">{roadmap.cost.notes}</p> : null}

          {goal ? (
            <div className="mt-5">
              <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
                <span className="text-ink">
                  {money(dream.saved_amount)} <span className="text-ink-muted">saved of {money(goal)}</span>
                </span>
                <span className="tabular-nums text-ink-muted">{funded}%</span>
              </div>
              <div role="progressbar" aria-label="Amount saved" aria-valuemin={0} aria-valuemax={100} aria-valuenow={funded ?? 0} className="h-2 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full" style={{ width: `${funded}%`, background: "var(--pillar-wealth)" }} />
              </div>
            </div>
          ) : null}

          {roadmap?.money_plan.applies ? (
            <div className="mt-5">
              <h3 className="text-sm font-medium text-ink">Savings and income plan</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{roadmap.money_plan.summary}</p>
              {roadmap.money_plan.monthly_saving_suggestion > 0 ? (
                <p className="mt-2 text-sm text-ink">
                  Suggested: <span className="font-medium">{money(roadmap.money_plan.monthly_saving_suggestion)}</span> a month.
                </p>
              ) : null}
              {roadmap.money_plan.income_ideas.length ? (
                <div className="mt-3">
                  <Bullets title="Ways to free up or earn more" items={roadmap.money_plan.income_ideas} />
                </div>
              ) : null}
              <p className="mt-3 text-xs text-ink-faint">Save first, buy after. ASCEND never recommends borrowing to fund a lifestyle purchase.</p>
            </div>
          ) : null}

          {!archived ? <SavingsForm dreamId={dream.id} saved={dream.saved_amount} monthly={dream.monthly_saving} currency={dream.currency} /> : null}
        </Card>
      ) : null}

      {milestones.length ? (
        <Card className="mt-4">
          <CardHeader eyebrow="Milestones" title="The path, in four steps" />
          <Milestones dreamId={dream.id} milestones={milestones} suggestions={suggestions} linkable={linkable} readOnly={archived} />
        </Card>
      ) : null}

      <Card className="mt-4">
        <CardHeader eyebrow="Manage" title="This dream" />
        <DreamControls dreamId={dream.id} archived={archived} />
      </Card>
    </div>
  );
}

function Bullets({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="text-sm font-medium text-ink">{title}</h3>
      <ul className="mt-2 space-y-1.5 text-sm text-ink-muted">
        {items.map((s) => (
          <li key={s} className="flex gap-2">
            <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-faint" />
            {s}
          </li>
        ))}
      </ul>
    </div>
  );
}

function CostList({ title, items, total }: { title: string; items: { label: string; value: string }[]; total: string | null }) {
  return (
    <div>
      <h3 className="text-sm font-medium text-ink">{title}</h3>
      {items.length ? (
        <dl className="mt-2 space-y-1.5 text-sm">
          {items.map((i) => (
            <div key={i.label} className="flex justify-between gap-3">
              <dt className="text-ink-muted">{i.label}</dt>
              <dd className="shrink-0 tabular-nums text-ink">{i.value}</dd>
            </div>
          ))}
          {total && items.length > 1 ? (
            <div className="flex justify-between gap-3 border-t border-line pt-1.5">
              <dt className="text-ink">Total</dt>
              <dd className="shrink-0 font-medium tabular-nums text-ink">{total}</dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-ink-faint">Nothing listed.</p>
      )}
    </div>
  );
}
