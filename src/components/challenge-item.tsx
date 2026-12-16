import { Lock } from "lucide-react";
import Link from "next/link";
import type { ChallengeRow } from "@/lib/data";
import { countdownLabel, daysUntil, formatDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { PillarChip } from "./pillar";

const STATUS_LABEL: Record<string, { text: string; className: string }> = {
  draft: { text: "Draft", className: "text-ink-muted" },
  completed: { text: "Completed", className: "text-success" },
  failed: { text: "Didn’t finish", className: "text-ink-muted" },
  abandoned: { text: "Abandoned", className: "text-ink-faint" },
};

export function ChallengeItem({
  row,
  detailed = false,
  locked = false,
  muted = false,
  paused = false,
}: {
  row: ChallengeRow;
  detailed?: boolean;
  locked?: boolean;
  /** Draw the pillar chips in the muted text colour. */
  muted?: boolean;
  /** Paused by its owner: no countdown, no date pressure. */
  paused?: boolean;
}) {
  const c = row.challenge;
  const target = Number(c.target_value);
  const progress = Number(row.progress);
  const pct = target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0;
  const days = row.status === "active" && row.deadline && !paused ? daysUntil(row.deadline) : null;
  const overdue = days !== null && days < 0;
  const urgent = days !== null && days <= 3;
  const status = STATUS_LABEL[row.status];

  return (
    <article className="relative min-w-0 rounded-[12px] border border-line bg-surface-2/60 p-4 transition-colors hover:border-line-strong">
      <div className="flex flex-wrap items-center gap-2">
        {c.pillars.map((p) => (
          <PillarChip key={p} pillar={p} muted={muted} />
        ))}
        <span className={cn("ml-auto flex items-center gap-1.5 font-mono text-xs tabular-nums", overdue ? "text-danger" : urgent ? "text-warning" : "text-ink-muted")}>
          {locked ? (
            <>
              <Lock size={12} aria-hidden /> Locked
            </>
          ) : paused && row.status === "active" ? (
            <span data-paused>Paused</span>
          ) : days !== null && row.deadline ? (
            countdownLabel(row.deadline)
          ) : status ? (
            <span className={status.className}>{status.text}</span>
          ) : null}
        </span>
      </div>
      <h3 className="mt-3 font-medium text-ink">
        <Link href={`/challenges/${row.id}`} className="after:absolute after:inset-0 after:rounded-[12px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary">
          {c.title}
        </Link>
      </h3>
      {detailed && c.description ? <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">{c.description}</p> : null}

      {row.status === "draft" ? (
        <p className="mt-3 font-mono text-xs text-ink-muted">
          {target.toLocaleString("en-US")} {c.unit} · {c.duration_days} days · {c.verification_level === "self" ? c.xp_reward / 2 : c.xp_reward} XP
        </p>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"
            role="progressbar"
            aria-label={`Progress on ${c.title}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div className={cn("h-full rounded-full", row.status === "completed" ? "bg-success" : "bg-primary")} style={{ width: `${pct}%` }} />
          </div>
          <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">
            {progress.toLocaleString("en-US")} / {target.toLocaleString("en-US")} {c.unit}
          </span>
        </div>
      )}

      {detailed && row.status === "active" && row.deadline && !paused ? (
        <p className="mt-3 text-xs text-ink-faint">
          Due {formatDate(row.deadline)} · {c.verification_level === "self" ? `${c.xp_reward / 2} XP · self-verified` : `${c.xp_reward} XP · proof required`}
        </p>
      ) : null}
      {overdue ? <p className="mt-2 text-xs text-danger">Past its deadline — complete it, extend it once, or close it.</p> : null}
    </article>
  );
}
