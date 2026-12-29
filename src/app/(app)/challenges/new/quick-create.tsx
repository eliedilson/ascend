"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { PillarIcon } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { CADENCE_LABELS } from "@/lib/challenge-schema";
import { useT } from "@/lib/i18n/client";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import { daysLabel } from "@/lib/plan";
import { parseQuickChallenge, type QuickLocale } from "@/lib/quick-challenge";
import { quickChallenge } from "../actions";

/**
 * A challenge from one line. The page shows what it understood as the person types (how
 * much, for how long, which pillar), so the single tap that starts it holds no surprise.
 */
export function QuickCreate({ locale }: { locale: QuickLocale }) {
  const router = useRouter();
  const t = useT();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Pillar | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // "Every day for two weeks" is fourteen days of fourteen: say it once.
  const daysUnit = locale === "pt" ? "dias" : "days";
  const read = useMemo(() => parseQuickChallenge(text, locale), [text, locale]);
  const pillar = picked ?? read?.pillar ?? null;

  return (
    <form
      className="rounded-[14px] border border-line bg-surface p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!read) return setError(t("Say what you want to do in a few words."));
        start(async () => {
          setError(null);
          const result = await quickChallenge(text, pillar);
          if (!result.ok) return setError(result.error);
          router.push(`/challenges/${result.id}`);
        });
      }}
      data-quick-create
    >
      <label htmlFor="quick-line" className="text-base font-semibold text-ink">
        {t("What do you want to do?")}
      </label>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id="quick-line"
          type="text"
          autoComplete="off"
          maxLength={120}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("Walk 30 minutes a day for a month")}
          className="h-12 min-w-0 flex-1 rounded-[10px] bg-surface-2 px-4 text-base text-ink outline-none placeholder:text-ink-faint focus-visible:outline-2 focus-visible:outline-primary"
        />
        <Button type="submit" className="h-12 shrink-0" disabled={pending || !read} data-quick-start>
          {pending ? t("Starting…") : t("Start now")}
        </Button>
      </div>

      {read && pillar ? (
        <div className="mt-4" data-quick-preview>
          <p className="text-sm text-ink-muted" aria-live="polite" data-quick-read>
            {read.unit === daysUnit && read.target_value === read.duration_days ? null : (
              <>
                <span className="tabular-nums text-ink">
                  {t.num(read.target_value)} {read.unit}
                </span>
                {" · "}
              </>
            )}
            {daysLabel(read.duration_days, t)}
            {" · "}
            {t(CADENCE_LABELS[read.cadence])}
            {" · "}
            {t("starts today")}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("Pillar")}>
            {PILLARS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={p === pillar}
                onClick={() => setPicked(p)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-xs font-medium transition-colors",
                  p === pillar ? "bg-surface-3 text-ink" : "text-ink-faint hover:bg-surface-2 hover:text-ink-muted",
                )}
                data-quick-pillar={p}
              >
                <PillarIcon pillar={p} size={13} />
                {t(PILLAR_META[p].short)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-3 text-sm text-ink-faint">{t("One line is enough: what, how much, for how long. ASCEND fills in the rest and shows it here before you start.")}</p>
      )}
      {error ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
