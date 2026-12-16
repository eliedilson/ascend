"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { logProgress } from "@/app/(app)/challenges/actions";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

/** Logs today's work on a challenge without leaving Mission Control. */
export function TodayLog({ id, unit, suggested, date, title }: { id: string; unit: string; suggested: number; date: string; title: string }) {
  const router = useRouter();
  const t = useT();
  const [amount, setAmount] = useState(String(suggested));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const result = await logProgress(id, { amount: Number(amount), note: "", logged_on: date });
          if (!result.ok) return setError(result.error);
          router.refresh();
        });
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
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className="h-10 w-20 rounded-[10px] border border-line bg-surface-2 px-3 text-sm tabular-nums text-ink outline-none focus:border-primary"
      />
      <span className="text-sm text-ink-muted">{unit}</span>
      <Button type="submit" size="sm" disabled={pending || !(Number(amount) > 0)}>
        {pending ? t("Logging…") : t("Log today")}
      </Button>
      {error ? (
        <p className="basis-full text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
