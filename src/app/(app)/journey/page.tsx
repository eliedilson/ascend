import { Check, Lock } from "lucide-react";
import type { Metadata } from "next";
import { LevelCard } from "@/components/level-card";
import { LifeRadar } from "@/components/life-radar";
import { PageHeader } from "@/components/page-header";
import { PillarIcon } from "@/components/pillar";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { getLevels, getPillarScores, getSession } from "@/lib/data";
import { levelState } from "@/lib/levels";
import { PILLARS, PILLAR_META } from "@/lib/pillars";

export const metadata: Metadata = { title: "My Journey" };

export default async function JourneyPage() {
  const [{ profile }, scores, levels] = await Promise.all([getSession(), getPillarScores(), getLevels()]);
  const state = levelState(levels, profile.level, profile.xp, scores);
  const gate = levels.find((l) => l.level > profile.level && l.min_pillar_score > 0)?.min_pillar_score ?? null;

  return (
    <div className="rise-in">
      <PageHeader eyebrow="My Journey" title="Where you stand" description="Levels measure effort and verified accomplishment — never income or appearance." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader eyebrow="Balance" title="Life Radar" />
          <LifeRadar scores={scores} gate={gate} height={340} />
        </Card>

        <div className="min-w-0 space-y-4">
          <LevelCard state={state} xp={profile.xp} scores={scores} />
          <Card>
            <CardHeader eyebrow="Scores" title="Pillars" />
            <ul className="space-y-3.5">
              {PILLARS.map((p) => (
                <li key={p}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-medium text-ink">
                      <PillarIcon pillar={p} />
                      {PILLAR_META[p].label}
                    </span>
                    <span className="font-mono tabular-nums text-ink-muted">
                      {scores[p]}
                      <span className="text-ink-faint"> / 100</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
                    <div className="bar-fill h-full rounded-full" style={{ width: `${scores[p]}%`, background: PILLAR_META[p].color }} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader eyebrow="The climb" title="Levels" />
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {levels.map((l) => {
            const reached = l.level <= profile.level;
            const isCurrent = l.level === profile.level;
            return (
              <li
                key={l.level}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "rounded-[10px] border px-3.5 py-3",
                  isCurrent ? "border-primary/60 bg-primary-soft" : "border-line bg-surface-2/50",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-ink-faint">LV {l.level}</span>
                  {reached ? <Check size={14} className="text-primary" aria-label="Reached" /> : <Lock size={13} className="text-ink-faint" aria-label="Locked" />}
                </div>
                <p className={cn("mt-1.5 font-medium", reached ? "text-ink" : "text-ink-muted")}>{l.title}</p>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-faint">
                  {l.xp_required.toLocaleString("en-US")} XP{l.min_pillar_score > 0 ? ` · ${l.min_pillar_score}+ each` : ""}
                </p>
              </li>
            );
          })}
        </ol>
      </Card>

      <p className="mt-4 rounded-[12px] border border-dashed border-line px-4 py-3 text-sm text-ink-muted">
        <span className="eyebrow mr-2">Phase 5</span>
        Achievements, analytics and celebrations arrive with the ASCEND AI Coach.
      </p>
    </div>
  );
}
