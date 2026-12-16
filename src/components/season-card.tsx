import { Check, Users } from "lucide-react";
import { BadgeIcon } from "@/components/badge-icon";
import { SeasonJoin } from "@/components/season-join";
import { formatDate } from "@/lib/dates";
import { PILLAR_META } from "@/lib/pillars";
import type { Season } from "@/lib/season-data";

/** The community's shared mission: one number everyone who joined moves together. */
export function SeasonCard({ season }: { season: Season }) {
  const pct = Math.min(100, Math.round((season.progress / season.target) * 100));
  const done = Boolean(season.completed_at);
  const what = season.pillar ? `verified ${PILLAR_META[season.pillar].label} challenges` : "verified challenges";
  return (
    <section aria-labelledby="season-title" className="rounded-[16px] border border-line bg-surface p-5 sm:p-6" data-season-card={season.phase}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-2">
            <Users size={13} aria-hidden /> Community mission ·{" "}
            {season.phase === "upcoming" ? `starts ${formatDate(season.starts_on)}` : season.phase === "ended" ? `ended ${formatDate(season.ends_on)}` : `until ${formatDate(season.ends_on)}`}
          </p>
          <h2 id="season-title" className="mt-2 text-lg font-semibold tracking-tight text-ink sm:text-xl">
            {season.title}
          </h2>
          {season.description ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">{season.description}</p> : null}
        </div>
        {season.phase !== "ended" ? <SeasonJoin id={season.id} joined={season.joined} /> : null}
      </div>

      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <p className="text-ink-muted">
            <span className="font-mono text-lg font-semibold tabular-nums text-ink" data-season-progress>
              {season.progress.toLocaleString("en-US")}
            </span>{" "}
            of {season.target.toLocaleString("en-US")} {what}
          </p>
          <p className="font-mono text-xs tabular-nums text-ink-muted">{pct}%</p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label="Shared progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className={`bar-fill h-full rounded-full ${done ? "bg-success" : "bg-primary"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-ink-muted">
        <li data-season-members>
          <span className="font-medium text-ink">{season.members.toLocaleString("en-US")}</span> {season.members === 1 ? "person has" : "people have"} joined
        </li>
        {season.joined ? (
          <li data-season-mine>
            You added <span className="font-medium text-ink">{season.mine}</span>
          </li>
        ) : null}
        {season.squad && season.squad.joined > 0 ? (
          <li data-season-squad>
            Your squad added <span className="font-medium text-ink">{season.squad.verified}</span> ({season.squad.joined} of you joined)
          </li>
        ) : null}
      </ul>

      <p className="mt-4 text-sm leading-relaxed text-ink-muted" data-season-note>
        {done ? (
          <span className="flex items-start gap-2 text-ink">
            <Check size={15} className="mt-0.5 shrink-0 text-success" aria-hidden />
            <span>
              Done, together.{" "}
              {season.badge ? (
                <>
                  Everyone who added to it holds the <BadgeIcon icon={season.badge.icon} size={13} className="inline align-[-2px]" /> <span className="font-medium">{season.badge.name}</span> badge
                  {season.badge.earned ? ", you included." : "."}
                </>
              ) : null}
            </span>
          </span>
        ) : season.phase === "ended" ? (
          "This one ended before the target was reached. What each person verified still counts for them."
        ) : season.joined ? (
          "Every challenge you verify from now until it ends counts here. There is no ranking and nothing is lost if the target is not reached."
        ) : (
          "Joining is optional. If you do, each challenge you verify from then on adds one. Nobody is ranked, and no money is ever counted."
        )}
      </p>
    </section>
  );
}
