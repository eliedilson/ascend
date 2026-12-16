/* eslint-disable @next/next/no-img-element */
import { Mountain } from "lucide-react";
import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import type { Dream } from "@/lib/dream-data";
import { DREAM_CATEGORY_LABELS } from "@/lib/dreams";
import { tx } from "@/lib/plan";

export function DreamProgress({ value, label, muted = false }: { value: number; label: string; muted?: boolean }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-2 w-full overflow-hidden rounded-full bg-surface-3"
    >
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${value}%`, background: muted ? "var(--text-muted)" : "var(--pillar-freedom)" }} />
    </div>
  );
}

export async function DreamCard({ dream }: { dream: Dream }) {
  const t = await getT();
  const state = dream.status === "achieved" ? t("Achieved") : dream.status === "archived" ? t("Archived") : null;
  return (
    <Link
      href={`/dreams/${dream.id}`}
      className="group block overflow-hidden rounded-[14px] border border-line bg-surface transition-colors hover:border-line-strong"
    >
      <div className="relative aspect-[16/9] bg-surface-2">
        {dream.imageUrl ? (
          <img src={dream.imageUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center text-ink-faint">
            <Mountain size={28} aria-hidden />
          </div>
        )}
        {state ? (
          <span className="absolute left-3 top-3 rounded-full border border-line bg-bg/80 px-2.5 py-1 text-xs font-medium text-ink backdrop-blur">{state}</span>
        ) : null}
      </div>
      <div className="p-4 sm:p-5">
        <p className="text-xs text-ink-faint">
          {tx(t, DREAM_CATEGORY_LABELS[dream.category], "dream")}
          {dream.target_date ? ` · ${t("by {date}", { date: t.date(dream.target_date) })}` : ""}
        </p>
        <h3 className="mt-1 font-semibold tracking-tight text-ink group-hover:text-white">{dream.title}</h3>
        <div className="mt-3 flex items-center gap-3">
          <DreamProgress value={dream.progress} label={t("Progress on {title}", { title: dream.title })} />
          <span className="w-10 shrink-0 text-right text-sm font-medium tabular-nums text-ink">{dream.progress}%</span>
        </div>
      </div>
    </Link>
  );
}
