"use client";

import { useMemo, useState, useTransition } from "react";
import { PillarIcon } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { CADENCE_LABELS } from "@/lib/challenge-schema";
import { useT } from "@/lib/i18n/client";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import { daysLabel } from "@/lib/plan";
import { parseQuickChallenge, type QuickLocale } from "@/lib/quick-challenge";
import { quickStart } from "./actions";

/** The short way in: a name, one line, one tap. What the line was understood to mean is shown before anything starts. */
export function QuickStart({ name: initialName, locale }: { name: string; locale: QuickLocale }) {
  const t = useT();
  const [name, setName] = useState(initialName);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Pillar | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // "Every day for two weeks" is fourteen days of fourteen: say it once.
  const daysUnit = locale === "pt" ? "dias" : "days";
  const read = useMemo(() => parseQuickChallenge(text, locale), [text, locale]);
  const pillar = picked ?? read?.pillar ?? null;
  const field = "h-12 w-full min-w-0 rounded-[10px] bg-surface-2 px-4 text-base text-ink outline-none placeholder:text-ink-faint focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <form
      className="mt-8 rounded-[14px] border border-line bg-surface p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const result = await quickStart(name, text, pillar);
          if (result && !result.ok) setError(result.error);
        });
      }}
      data-quick-start-form
    >
      <div className="grid gap-4">
        <div>
          <label htmlFor="quick-name" className="text-sm font-medium text-ink">
            {t("Your name")}
          </label>
          <input id="quick-name" type="text" autoComplete="given-name" maxLength={40} required value={name} onChange={(e) => setName(e.target.value)} className={cn(field, "mt-2")} />
        </div>
        <div>
          <label htmlFor="quick-first" className="text-sm font-medium text-ink">
            {t("What do you want to do first?")}
          </label>
          <input id="quick-first" type="text" autoComplete="off" maxLength={120} required value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Walk 30 minutes a day for a month")} className={cn(field, "mt-2")} />
        </div>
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
                className={cn("inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-xs font-medium transition-colors", p === pillar ? "bg-surface-3 text-ink" : "text-ink-faint hover:bg-surface-2 hover:text-ink-muted")}
                data-quick-pillar={p}
              >
                <PillarIcon pillar={p} size={13} />
                {t(PILLAR_META[p].short)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="mt-5 w-full" disabled={pending || !read || name.trim().length < 2} data-quick-begin>
        {pending ? t("Starting…") : t("Start")}
      </Button>
    </form>
  );
}
