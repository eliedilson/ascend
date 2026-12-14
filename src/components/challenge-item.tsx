import type { ChallengeRow } from "@/lib/data";
import { countdownLabel, daysUntil, formatDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { PillarChip } from "./pillar";

export function ChallengeItem({ row, detailed = false }: { row: ChallengeRow; detailed?: boolean }) {
  const c = row.challenge;
  const target = Number(c.target_value);
  const progress = Number(row.progress);
  const pct = target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0;
  const days = row.deadline ? daysUntil(row.deadline) : null;
  const urgent = days !== null && days <= 3;

  return (
    <article className="min-w-0 rounded-[12px] border border-line bg-surface-2/60 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {c.pillars.map((p) => (
          <PillarChip key={p} pillar={p} />
        ))}
        {row.deadline ? (
          <span className={cn("ml-auto font-mono text-xs tabular-nums", urgent ? "text-warning" : "text-ink-muted")}>
            {countdownLabel(row.deadline)}
          </span>
        ) : null}
      </div>
      <h3 className="mt-3 font-medium text-ink">{c.title}</h3>
      {detailed && c.description ? <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{c.description}</p> : null}

      <div className="mt-3 flex items-center gap-3">
        <div
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"
          role="progressbar"
          aria-label={`Progress on ${c.title}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
        <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">
          {progress.toLocaleString("en-US")} / {target.toLocaleString("en-US")} {c.unit}
        </span>
      </div>

      {detailed ? (
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {row.deadline ? (
            <div className="flex gap-1.5">
              <dt className="text-ink-faint">Deadline</dt>
              <dd className="text-ink">{formatDate(row.deadline)}</dd>
            </div>
          ) : null}
          <div className="flex gap-1.5">
            <dt className="text-ink-faint">Reward</dt>
            <dd className="text-ink">{c.verification_level === "self" ? c.xp_reward / 2 : c.xp_reward} XP</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-ink-faint">Verification</dt>
            <dd className="text-ink">{c.verification_level === "self" ? "Self-verified" : "Proof required"}</dd>
          </div>
        </dl>
      ) : null}
      {detailed && row.goal_link ? (
        <p className="mt-3 border-l-2 border-primary/50 pl-3 text-sm text-ink-muted">{row.goal_link}</p>
      ) : null}
    </article>
  );
}
