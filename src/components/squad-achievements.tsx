import { badgeDescription } from "@/lib/badge-text";
import { Check } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import type { SquadAchievement } from "@/lib/season-data";

/** What the squad has done as a whole. Nobody is singled out. */
export async function SquadAchievements({ items }: { items: SquadAchievement[] }) {
  if (!items.length) return null;
  const t = await getT();
  const earned = items.filter((a) => a.value >= a.target).length;
  return (
    <section aria-labelledby="squad-achievements-title" className="mb-6 rounded-[14px] border border-line bg-surface p-5" data-squad-achievements>
      <p className="eyebrow">{t("Earned together")}</p>
      <h2 id="squad-achievements-title" className="mt-2 font-semibold text-ink">
        {t("Squad achievements · {earned} of {total}", { earned, total: items.length })}
      </h2>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((a) => {
          const done = a.value >= a.target;
          return (
            <li key={a.key} className="rounded-[10px] bg-surface-2/60 px-3.5 py-3" data-achievement={a.key} data-earned={done}>
              <p className="flex items-center gap-2 text-sm font-medium text-ink">
                {done ? <Check size={14} className="shrink-0 text-success" aria-hidden /> : null}
                {t(a.name)}
              </p>
              <p className="mt-0.5 text-sm text-ink-muted">{badgeDescription(a.description, t)}</p>
              {a.target > 1 ? (
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <div className={`h-full rounded-full bg-primary`} style={{ width: `${Math.round((a.value / a.target) * 100)}%` }} />
                  </div>
                  <span className="text-xs tabular-nums text-ink-faint">
                    {a.value} / {a.target}
                  </span>
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-ink-faint">{done ? t("Earned") : t("Not yet")}</p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
