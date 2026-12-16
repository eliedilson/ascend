import type { LucideIcon } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "./page-header";

/** Honest placeholder for sections that are scheduled for a later build phase. */
export async function ComingPhase({
  eyebrow,
  title,
  icon: Icon,
  phase,
  summary,
  points,
}: {
  eyebrow: string;
  title: string;
  icon: LucideIcon;
  phase: number;
  summary: string;
  points: string[];
}) {
  const t = await getT();
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} />
      <div className="rounded-[14px] border border-dashed border-line px-6 py-12 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-line bg-surface">
          <Icon size={20} className="text-primary" aria-hidden />
        </span>
        <p className="eyebrow mt-5">{t("Not built yet · Phase {phase}", { phase })}</p>
        <p className="mx-auto mt-3 max-w-md text-ink">{summary}</p>
        <ul className="mx-auto mt-5 max-w-sm space-y-1.5 text-left text-sm text-ink-muted">
          {points.map((point) => (
            <li key={point} className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
