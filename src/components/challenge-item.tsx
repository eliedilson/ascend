import { Lock } from "lucide-react";
import Link from "next/link";
import type { ChallengeRow } from "@/lib/data";
import { countdownLabel, daysUntil } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { PILLAR_META, type Pillar } from "@/lib/pillars";
import { getT } from "@/lib/i18n/server";
import { daysLabel } from "@/lib/plan";
import { PillarChip } from "./pillar";

const STATUS_LABEL: Record<string, { text: string; className: string }> = {
  draft: { text: "Draft", className: "text-ink-muted" },
  completed: { text: "Completed", className: "text-success" },
  failed: { text: "Didn’t finish", className: "text-ink-muted" },
  abandoned: { text: "Abandoned", className: "text-ink-faint" },
};

export async function ChallengeItem({
  row,
  detailed = false,
  locked = false,
  muted = false,
  paused = false,
  action,
}: {
  row: ChallengeRow;
  detailed?: boolean;
  locked?: boolean;
  /** Draw the pillar chips in the muted text colour. */
  muted?: boolean;
  /** Paused by its owner: no countdown, no date pressure. */
  paused?: boolean;
  /** A button for the card (start a draft). It sits above the card's own link. */
  action?: React.ReactNode;
}) {
  const t = await getT();
  const c = row.challenge;
  // A challenge started from the library carries the library's English text: show it in the person's language.
  const own = (text: string) => (c.source === "template" ? t(text) : text);
  const title = own(c.title);
  const unit = own(c.unit);
  const target = Number(c.target_value);
  const progress = Number(row.progress);
  const pct = target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0;
  const days = row.status === "active" && row.deadline && !paused ? daysUntil(row.deadline) : null;
  const overdue = days !== null && days < 0;
  const urgent = days !== null && days <= 3;
  const status = STATUS_LABEL[row.status];

  return (
    <article className="relative min-w-0 rounded-[10px] border border-transparent bg-surface-2/60 p-4 transition-colors hover:border-line-strong">
      <div className="flex flex-wrap items-center gap-2">
        {c.pillars.map((p) => (
          <PillarChip key={p} pillar={p} muted={muted} />
        ))}
        <span className={cn("ml-auto flex items-center gap-1.5 text-xs tabular-nums", overdue ? "text-danger" : urgent ? "text-warning" : "text-ink-muted")}>
          {locked ? (
            <>
              <Lock size={12} aria-hidden /> {t("Locked")}
            </>
          ) : paused && row.status === "active" ? (
            <span data-paused>{t("Paused")}</span>
          ) : days !== null && row.deadline ? (
            countdownLabel(row.deadline, t)
          ) : status ? (
            <span className={status.className}>{t(status.text)}</span>
          ) : null}
        </span>
      </div>
      <h3 className="mt-3 font-medium text-ink">
        <Link href={`/challenges/${row.id}`} className="after:absolute after:inset-0 after:rounded-[10px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary">
          {title}
        </Link>
      </h3>
      {detailed && c.description ? <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">{own(c.description)}</p> : null}

      {row.status === "draft" ? (
        <p className="mt-3 tabular-nums text-xs text-ink-muted">
          {t.num(target)} {unit} · {daysLabel(c.duration_days, t)} · {c.verification_level === "self" ? c.xp_reward / 2 : c.xp_reward} {t("XP")}
        </p>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"
            role="progressbar"
            aria-label={t("Progress on {title}", { title })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div className="h-full rounded-full" data-pillar-fill={c.pillars[0]} style={{ width: `${pct}%`, background: PILLAR_META[c.pillars[0] as Pillar]?.fill ?? "var(--primary)" }} />
          </div>
          <span className="shrink-0 text-xs tabular-nums text-ink-muted">
            {t.num(progress)} / {t.num(target)} {unit}
          </span>
        </div>
      )}

      {detailed && row.status === "active" && row.deadline && !paused ? (
        <p className="mt-3 text-xs text-ink-faint">
          {t("Due {date}", { date: t.date(row.deadline) })} · {c.verification_level === "self" ? t("{xp} XP · self-verified", { xp: c.xp_reward / 2 }) : t("{xp} XP · proof required", { xp: c.xp_reward })}
        </p>
      ) : null}
      {overdue ? <p className="mt-2 text-xs text-danger">{t("Past its deadline: complete it, extend it once, or close it.")}</p> : null}
      {action ? <div className="relative z-10 mt-3">{action}</div> : null}
    </article>
  );
}
