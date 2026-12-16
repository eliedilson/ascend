"use client";

import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { hideFirstSteps } from "@/app/(app)/first-steps/actions";
import { Card } from "@/components/ui/card";
import type { FirstStep } from "@/lib/first-steps";
import { useT } from "@/lib/i18n/client";

/** A short list for someone's first days. It disappears once everything is done, or when they hide it. */
export function FirstSteps({ steps }: { steps: FirstStep[] }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);

  return (
    <Card className="mt-4" data-first-steps>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-1.5">{t("First steps")}</p>
          <h2 className="text-base font-semibold tracking-tight text-ink">
            {t("{done} of {total} done", { done, total: steps.length })}
          </h2>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await hideFirstSteps();
              setError(result.ok ? null : result.error);
            })
          }
          className="rounded-[8px] px-2 py-1 text-sm text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
        >
          {pending ? t("Hiding…") : t("Hide this list")}
        </button>
      </div>

      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label={t("First steps done")}>
        <div className="bar-fill h-full rounded-full bg-primary" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>

      <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((s) => {
          const isNext = s.key === next?.key;
          const inner = (
            <>
              <span className="flex items-center gap-2">
                <span
                  className={
                    s.done
                      ? "grid size-5 shrink-0 place-items-center rounded-full bg-primary-fill text-white"
                      : "grid size-5 shrink-0 place-items-center rounded-full border border-line"
                  }
                  aria-hidden
                >
                  {s.done ? <Check size={12} strokeWidth={3} /> : null}
                </span>
                <span className={s.done ? "text-sm font-medium text-ink-muted" : "text-sm font-medium text-ink"}>{t(s.title)}</span>
              </span>
              <span className="mt-1.5 block text-xs leading-relaxed text-ink-faint">{t(s.body)}</span>
              {isNext ? (
                <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                  {t("Do this next")} <ArrowRight size={12} aria-hidden />
                </span>
              ) : null}
              <span className="sr-only">{s.done ? t(" — done") : t(" — not done yet")}</span>
            </>
          );
          return (
            <li key={s.key} data-step={s.key} data-done={s.done ? "yes" : "no"}>
              {s.done ? (
                <div className="h-full rounded-[10px] border border-line bg-surface-2/40 p-3">{inner}</div>
              ) : (
                <Link
                  href={s.href}
                  className={
                    "block h-full rounded-[10px] border p-3 transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary " +
                    (isNext ? "border-primary/50 bg-primary/5" : "border-line")
                  }
                >
                  {inner}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      {error ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
