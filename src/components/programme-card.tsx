import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { PillarIcon } from "@/components/pillar";
import { getT } from "@/lib/i18n/server";
import { PILLAR_META } from "@/lib/pillars";
import { getMyProgrammes, getProgrammes } from "@/lib/programme-data";

/**
 * On Mission Control: the programme the person is on, and where they are in it. With no
 * programme running and none ever finished, one quiet line says that programmes exist.
 */
export async function ProgrammeCard() {
  const t = await getT();
  const { programmes, steps } = await getProgrammes();
  if (!programmes.length) return null;
  const { current, finished } = await getMyProgrammes(steps);
  const programme = current ? programmes.find((p) => p.id === current.programme_id) : null;

  if (!current || !programme) {
    if (finished.length) {
      // A finished programme has a second month: offer it, once, in one quiet line.
      const done = new Set(finished.map((f) => f.programme_id));
      const second = programmes.find((p) => p.follows && done.has(p.follows) && !done.has(p.id));
      if (!second) return null;
      return (
        <Link href={`/programmes/${second.id}`} className="flex items-center justify-between gap-4 rounded-[14px] border border-line bg-surface px-5 py-4 transition-colors hover:border-line-strong" data-programme-next={second.id}>
          <span className="min-w-0">
            <span className="block font-medium text-ink">{t("Ready for a second month? {title}", { title: t(second.title) })}</span>
            <span className="mt-0.5 block text-sm text-ink-muted">{t(second.summary)}</span>
          </span>
          <ArrowRight size={16} className="shrink-0 text-ink-muted" aria-hidden />
        </Link>
      );
    }
    return (
      <Link href="/challenges?tab=programmes" className="flex items-center justify-between gap-4 rounded-[14px] border border-line bg-surface px-5 py-4 transition-colors hover:border-line-strong" data-programme-offer>
        <span className="min-w-0">
          <span className="block font-medium text-ink">{t("Not sure where to start? Try a 30-day programme.")}</span>
          <span className="mt-0.5 block text-sm text-ink-muted">{t("One for each pillar, already broken into small weekly steps.")}</span>
        </span>
        <ArrowRight size={16} className="shrink-0 text-ink-muted" aria-hidden />
      </Link>
    );
  }

  const waiting = steps.filter((s) => s.programme_id === programme.id && current.steps[s.id]?.state === "closed").length;
  return (
    <Link href={`/programmes/${programme.id}`} className="block rounded-[14px] border border-line bg-surface p-5 transition-colors hover:border-line-strong sm:p-6" data-programme-card={programme.id}>
      <span className="flex items-center justify-between gap-3 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5">
          <PillarIcon pillar={programme.pillar} size={14} />
          {t("30-day programme")}
        </span>
        <span className="font-medium text-primary">{t("Week {n} of 4", { n: current.week })}</span>
      </span>
      <span className="mt-2 block text-lg font-semibold tracking-tight text-ink">{t(programme.title)}</span>
      <span className="mt-3 flex items-center gap-3">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
          <span className="bar-fill block h-full rounded-full" data-pillar-fill={programme.pillar} style={{ width: `${current.total ? (current.done / current.total) * 100 : 0}%`, background: PILLAR_META[programme.pillar].fill }} />
        </span>
        <span className="shrink-0 tabular-nums text-xs text-ink-muted">{t.n(current.total, "{done} of {n} step verified", "{done} of {n} steps verified", { done: current.done, n: current.total })}</span>
      </span>
      {waiting ? <span className="mt-2 block text-sm text-ink-muted">{t.n(waiting, "{n} step is waiting to be started again.", "{n} steps are waiting to be started again.", { n: waiting })}</span> : null}
    </Link>
  );
}
