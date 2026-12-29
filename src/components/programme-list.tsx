import { Check } from "lucide-react";
import Link from "next/link";
import { PillarIcon } from "@/components/pillar";
import { getT } from "@/lib/i18n/server";
import { PILLAR_META } from "@/lib/pillars";
import { getMyProgrammes, getProgrammes } from "@/lib/programme-data";
import { tx } from "@/lib/plan";
import { WEEKS } from "@/lib/programmes";
import { onOffer } from "@/lib/programmes";

/** The programmes on offer: the one the person is on first, then the rest, one for each pillar. */
export async function ProgrammeList() {
  const t = await getT();
  const { programmes, steps } = await getProgrammes();
  const { current, finished } = await getMyProgrammes(steps);
  const done = new Set(finished.map((f) => f.programme_id));

  if (!programmes.length) {
    return <p className="rounded-[10px] border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">{t("Programmes are not available yet.")}</p>;
  }

  return (
    <div data-programme-list>
      <p className="mb-5 max-w-2xl text-sm leading-relaxed text-ink-muted">
        {t("A programme is thirty days on one part of your life, already broken into small weekly steps. You see every step before you begin, and one programme runs at a time.")}
      </p>
      <ul className="grid gap-3 md:grid-cols-2">
        {onOffer(programmes, done).sort((a, b) => Number(b.id === current?.programme_id) - Number(a.id === current?.programme_id)).map((p) => {
          const mine = current?.programme_id === p.id ? current : null;
          const count = steps.filter((s) => s.programme_id === p.id).length;
          return (
            <li key={p.id} className="relative rounded-[14px] border border-line bg-surface p-5" data-programme={p.id} data-programme-state={mine ? "active" : done.has(p.id) ? "finished" : "open"}>
              <div className="flex items-center justify-between gap-3 text-xs text-ink-muted">
                <span className="flex items-center gap-1.5">
                  <PillarIcon pillar={p.pillar} size={14} />
                  {t(PILLAR_META[p.pillar].label)}
                </span>
                {mine ? (
                  <span className="font-medium text-primary">{t("Week {n} of 4", { n: mine.week })}</span>
                ) : done.has(p.id) ? (
                  <span className="flex items-center gap-1 text-ink">
                    <Check size={13} aria-hidden /> {tx(t, "Finished", "programme")}
                  </span>
                ) : (
                  <span>{t.n(count, "30 days · {n} step", "30 days · {n} steps", { n: count })}</span>
                )}
              </div>
              <h3 className="mt-3 text-lg font-semibold tracking-tight text-ink">
                <Link href={`/programmes/${p.id}`} className="after:absolute after:inset-0 after:rounded-[14px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary">
                  {t(p.title)}
                </Link>
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{t(p.summary)}</p>
              <div className="mt-4 flex gap-1" aria-hidden>
                {WEEKS.map((w) => (
                  <span key={w} className="h-1.5 flex-1 rounded-full bg-surface-3">
                    {mine || done.has(p.id) ? (
                      <span
                        className="block h-full rounded-full"
                        data-pillar-fill={p.pillar}
                        style={{ width: done.has(p.id) && !mine ? "100%" : mine && w < mine.week ? "100%" : mine && w === mine.week ? "40%" : "0%", background: PILLAR_META[p.pillar].fill }}
                      />
                    ) : null}
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
