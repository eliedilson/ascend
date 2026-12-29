"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { completeChallenge, logProgress } from "@/app/(app)/challenges/actions";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

type Props = { id: string; unit: string; suggested: number; date: string; title: string };

function useLog(id: string, date: string) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const log = (amount: number) =>
    start(async () => {
      setError(null);
      const result = await logProgress(id, { amount, note: "", logged_on: date });
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  return { log, error, pending };
}

/**
 * Logs today's work on a challenge without leaving Mission Control. One tap logs the day's
 * share; a different amount is one more tap away, for the days that went differently.
 */
export function TodayLog({ id, unit, suggested, date, title }: Props) {
  const t = useT();
  const { log, error, pending } = useLog(id, date);
  const [other, setOther] = useState(false);
  const [amount, setAmount] = useState(String(suggested));

  return (
    <div>
      {other ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            log(Number(amount));
          }}
        >
          <label htmlFor={`today-log-${id}`} className="sr-only">
            {t("How much did you do today on “{title}”, in {unit}?", { title, unit })}
          </label>
          <input
            id={`today-log-${id}`}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            required
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-10 w-20 rounded-[10px] border border-line bg-surface-2 px-3 text-sm tabular-nums text-ink outline-none focus:border-primary"
          />
          <span className="text-sm text-ink-muted">{unit}</span>
          <Button type="submit" size="sm" disabled={pending || !(Number(amount) > 0)}>
            {pending ? t("Logging…") : t("Log today")}
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="button" disabled={pending} onClick={() => log(suggested)} data-done-today={suggested}>
            <Check size={16} aria-hidden />
            {pending ? t("Logging…") : t("Done today · {n} {unit}", { n: t.num(suggested), unit })}
          </Button>
          <button type="button" className="text-sm text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink" onClick={() => setOther(true)} data-other-amount>
            {t("Other amount")}
          </button>
        </div>
      )}
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The target is reached and the challenge verifies itself: one tap completes it, then its page shows what it earned. */
export function TodayComplete({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <Button
        type="button"
        disabled={pending}
        aria-label={t("Complete “{title}”", { title })}
        onClick={() =>
          start(async () => {
            setError(null);
            const result = await completeChallenge(id);
            if (!result.ok) return setError(result.error);
            router.push(`/challenges/${id}`);
          })
        }
        data-complete-now
      >
        <Check size={16} aria-hidden />
        {pending ? t("Completing…") : t("Done · complete it")}
      </Button>
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The same one tap, small, for the other challenges on the list. */
export function QuickDone({ id, unit, suggested, date, title }: Props) {
  const t = useT();
  const { log, error, pending } = useLog(id, date);
  return (
    <span className="shrink-0 text-right">
      <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={() => log(suggested)} aria-label={t("Log {n} {unit} today on “{title}”", { n: t.num(suggested), unit, title })} data-quick-done={suggested}>
        <Check size={14} aria-hidden />
        {pending ? t("Logging…") : t("Done")}
      </Button>
      {error ? (
        <span className="mt-1 block max-w-40 text-xs text-danger" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
