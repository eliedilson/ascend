"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { CATEGORY_LABELS, KIND_LABELS, METHOD_LABELS, formatMoney, type Currency } from "@/lib/money";
import type { MoneyEntry } from "@/lib/money-report";
import { deleteEntry, setQuietDay } from "./actions";
import { EntryForm } from "./entry-form";

/** The month's entries, newest day first, each one editable. */
export function DayList({ entries, quietDays, currency, today, canMarkToday }: { entries: MoneyEntry[]; quietDays: string[]; currency: Currency; today: string; canMarkToday: boolean }) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const money = (n: number) => formatMoney(n, currency, t.intl);

  const days = [...new Set([...entries.map((e) => e.spent_on), ...quietDays])].sort((a, b) => b.localeCompare(a));
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error);
    });

  return (
    <div data-money-days>
      {canMarkToday ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-surface-2/60 px-4 py-3">
          <p className="text-sm text-ink-muted">{t("Nothing spent today? That is part of the record too.")}</p>
          <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => setQuietDay(today, true))} data-money-quiet>
            {t("I spent nothing today")}
          </Button>
        </div>
      ) : null}
      {error ? (
        <div className="mb-4">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {days.length === 0 ? <p className="text-sm text-ink-muted">{t("Nothing written down this month.")}</p> : null}
      <ol className="space-y-5">
        {days.map((day) => {
          const own = entries.filter((e) => e.spent_on === day);
          const spent = own.filter((e) => e.kind === "expense").reduce((sum, e) => sum + e.amount, 0);
          const quiet = quietDays.includes(day);
          return (
            <li key={day} data-money-day={day}>
              <div className="flex items-baseline justify-between gap-3 border-b border-line pb-1.5">
                <h3 className="text-sm font-medium text-ink">{t.date(day, { weekday: "short", year: undefined })}</h3>
                {spent > 0 ? <p className="text-sm tabular-nums text-ink-muted">{money(spent)}</p> : null}
              </div>
              <ul className="divide-y divide-line">
                {quiet ? (
                  <li className="flex items-center gap-3 py-2.5" data-money-quiet-day>
                    <p className="min-w-0 flex-1 text-sm text-ink-muted">{t("Nothing spent")}</p>
                    <button
                      type="button"
                      disabled={pending}
                      aria-label={t("Remove the “nothing spent” mark from {date}", { date: t.date(day) })}
                      onClick={() => run(() => setQuietDay(day, false))}
                      className="grid size-9 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-danger disabled:opacity-50"
                    >
                      <Trash2 size={15} aria-hidden />
                    </button>
                  </li>
                ) : null}
                {own.map((e) =>
                  editing === e.id ? (
                    <li key={e.id} className="py-4">
                      <EntryForm today={today} currency={currency} entry={e} onDone={() => setEditing(null)} />
                    </li>
                  ) : (
                    <li key={e.id} className="flex items-center gap-2 py-2.5" data-money-entry={e.kind}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-ink">
                          {e.kind === "saving" ? t(KIND_LABELS.saving) : t(CATEGORY_LABELS[e.category] ?? e.category)}
                          {e.kind === "income" ? <span className="ml-2 text-xs text-ink-faint">{t(KIND_LABELS.income)}</span> : null}
                        </p>
                        <p className="truncate text-xs text-ink-faint">
                          {[e.kind === "expense" ? t(METHOD_LABELS[e.method]) : null, e.note].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm tabular-nums text-ink" data-money-amount>
                        {e.kind === "income" ? "+" : ""}
                        {money(e.amount)}
                      </p>
                      <button
                        type="button"
                        aria-label={t("Change the entry of {amount} from {date}", { amount: money(e.amount), date: t.date(day) })}
                        onClick={() => setEditing(e.id)}
                        data-money-edit
                        className="grid size-9 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-ink"
                      >
                        <Pencil size={15} aria-hidden />
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        aria-label={t("Delete the entry of {amount} from {date}", { amount: money(e.amount), date: t.date(day) })}
                        onClick={() => run(() => deleteEntry(e.id))}
                        data-money-delete
                        className="grid size-9 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-danger disabled:opacity-50"
                      >
                        <Trash2 size={15} aria-hidden />
                      </button>
                    </li>
                  ),
                )}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
