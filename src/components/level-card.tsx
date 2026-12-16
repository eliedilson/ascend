import { Card } from "@/components/ui/card";
import type { LevelState, PillarScores } from "@/lib/levels";
import { PILLAR_META } from "@/lib/pillars";
import { PillarIcon } from "./pillar";

export function LevelCard({
  state,
  xp,
  scores,
  muted = false,
}: {
  state: LevelState;
  xp: number;
  scores: PillarScores;
  /** Draw the pillar icons in the muted text colour. */
  muted?: boolean;
}) {
  const { current, next } = state;
  return (
    <Card>
      <p className="eyebrow">Level {current.level}</p>
      <div className="mt-2 flex items-baseline justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">{current.title}</h2>
        <p className="font-mono text-sm tabular-nums text-ink-muted">
          {xp.toLocaleString("en-US")}
          {next ? <span className="text-ink-faint"> / {next.xp_required.toLocaleString("en-US")} XP</span> : " XP"}
        </p>
      </div>

      <div
        className="mt-4 h-2 overflow-hidden rounded-full bg-surface-3"
        role="progressbar"
        aria-label={next ? `XP progress to level ${next.level}` : "XP"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(state.xpProgress * 100)}
      >
        <div className="bar-fill h-full rounded-full bg-primary" style={{ width: `${Math.max(state.xpProgress * 100, xp > 0 ? 2 : 0)}%` }} />
      </div>

      {next ? (
        <p className="mt-3 text-sm text-ink-muted">
          {state.xpToNext > 0 ? (
            <>
              <span className="text-ink">{state.xpToNext.toLocaleString("en-US")} XP</span> to {next.title}.
            </>
          ) : (
            <>You have the XP for {next.title}.</>
          )}
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-muted">You’ve reached the highest level.</p>
      )}

      {next && state.blockingPillars.length > 0 ? (
        <div className={`mt-4 rounded-[10px] border px-3.5 py-3 ${state.blockedByBalance ? "border-warning/40 bg-warning/10" : "border-line bg-surface-2"}`}>
          <p className="text-sm text-ink">
            {state.blockedByBalance ? "Level-up on hold: " : ""}
            {next.title} also needs <span className="font-semibold">{next.min_pillar_score}</span> in every pillar.
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            {state.blockingPillars.map((p) => (
              <li key={p} className="flex items-center gap-1.5 text-sm text-ink-muted">
                <PillarIcon pillar={p} size={14} muted={muted} />
                {PILLAR_META[p].label}
                <span className="font-mono tabular-nums text-ink">
                  {scores[p]}/{next.min_pillar_score}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
