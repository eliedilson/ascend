"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { addDays } from "@/lib/dates";
import { useT } from "@/lib/i18n/client";
import { CATEGORIES, CATEGORY_HINTS, CATEGORY_LABELS, KIND_LABELS, METHOD_LABELS, MONEY_KINDS, MONEY_METHODS, formatMoney, parseAmount, type Currency, type MoneyKind, type MoneyMethod } from "@/lib/money";
import type { MoneyEntry } from "@/lib/money-report";
import { saveEntry } from "./actions";

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-9 items-center rounded-[8px] border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    on ? "border-primary/60 bg-primary/10 text-ink" : "border-line bg-surface text-ink-muted hover:text-ink",
  );

const noChange = () => () => undefined;
/** The calendar day where the person is. */
function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Writes one line of the money log. With `entry` it changes that line instead. */
export function EntryForm({ today, currency, entry, defaultDate, onDone }: { today: string; currency: Currency; entry?: MoneyEntry; defaultDate?: string; onDone?: () => void }) {
  const t = useT();
  const prefix = entry ? `edit-${entry.id}` : "new";
  const [kind, setKind] = useState<MoneyKind>(entry?.kind ?? "expense");
  const [amount, setAmount] = useState(entry ? String(entry.amount).replace(".", t.locale === "pt" ? "," : ".") : "");
  const [category, setCategory] = useState(entry?.category ?? "food");
  const [method, setMethod] = useState<MoneyMethod>(entry?.method ?? "cash");
  const [note, setNote] = useState(entry?.note ?? "");
  // The server counts days in UTC. Just after midnight the person's own "today" can already be the next day.
  const localDay = useSyncExternalStore(noChange, localToday, () => null);
  const [picked, setDate] = useState<string | null>(entry?.spent_on ?? defaultDate ?? null);
  const date = picked ?? (localDay === addDays(today, 1) ? localDay : today);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const parsed = amount.trim() ? parseAmount(amount, t.locale) : null;
  const pick = (next: MoneyKind) => {
    setKind(next);
    if (!CATEGORIES[next].includes(category)) setCategory(CATEGORIES[next][0]);
    setSaved(false);
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (parsed === null) return setError(t("Enter an amount greater than zero."));
    start(async () => {
      const result = await saveEntry({ id: entry?.id, kind, amount: parsed, category, method, note, spent_on: date });
      if (!result.ok) return setError(result.error);
      if (onDone) return onDone();
      setAmount("");
      setNote("");
      setSaved(true);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-money-form={entry ? "edit" : "new"}>
      <div role="group" aria-label={t("What kind of entry")} className="grid grid-cols-3 gap-1 rounded-[10px] bg-surface-2 p-1">
        {MONEY_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            data-money-kind={k}
            onClick={() => pick(k)}
            className={cn(
              "h-9 rounded-[8px] text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
              kind === k ? "bg-surface text-ink shadow-[0_0_0_1px_var(--border)]" : "text-ink-muted hover:text-ink",
            )}
          >
            {t(KIND_LABELS[k])}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={t("Amount ({currency})", { currency })}
          htmlFor={`${prefix}-amount`}
          hint={parsed !== null && amount.trim() ? t("Read as {amount}", { amount: formatMoney(parsed, currency, t.intl) }) : undefined}
        >
          <Input
            id={`${prefix}-amount`}
            inputMode="decimal"
            autoComplete="off"
            maxLength={20}
            placeholder="0"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setSaved(false);
            }}
            className="tabular-nums"
          />
        </Field>
        <Field label={t("Date")} htmlFor={`${prefix}-date`}>
          <Input
            id={`${prefix}-date`}
            type="date"
            min="2000-01-01"
            max={addDays(today, 1)}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
      </div>

      {kind !== "saving" ? (
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink" id={`${prefix}-category`}>
            {kind === "expense" ? t("What was it for") : t("Where it came from")}
          </p>
          <ul className="flex flex-wrap gap-2" aria-labelledby={`${prefix}-category`}>
            {CATEGORIES[kind].map((c) => (
              <li key={c}>
                <button type="button" aria-pressed={category === c} data-money-category={c} onClick={() => setCategory(c)} className={chip(category === c)}>
                  {t(CATEGORY_LABELS[c])}
                </button>
              </li>
            ))}
          </ul>
          {CATEGORY_HINTS[category] ? (
            <p className="mt-2 text-xs text-ink-faint" data-category-hint>
              {t(CATEGORY_HINTS[category])}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">
          {t("Money you moved into savings. It is counted apart from spending.")} <span className="text-ink-faint">{t(CATEGORY_HINTS.savings)}</span>
        </p>
      )}

      <div className={cn("grid gap-3", kind === "expense" ? "sm:grid-cols-[1fr_2fr]" : "")}>
        {kind === "expense" ? (
          <Field label={t("Paid with")} htmlFor={`${prefix}-method`}>
            <Select id={`${prefix}-method`} value={method} onChange={(e) => setMethod(e.target.value as MoneyMethod)}>
              {MONEY_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(METHOD_LABELS[m])}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label={t("Note (optional)")} htmlFor={`${prefix}-note`}>
          <Input id={`${prefix}-note`} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>

      {error ? <Notice>{error}</Notice> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} data-money-save>
          {pending ? t("Saving…") : entry ? t("Save changes") : t("Save")}
        </Button>
        {onDone ? (
          <Button variant="ghost" disabled={pending} onClick={onDone}>
            {t("Cancel")}
          </Button>
        ) : null}
        <span className="text-sm text-ink-muted" role="status" aria-live="polite" data-money-saved={saved ? "" : undefined}>
          {saved ? t("Saved.") : ""}
        </span>
      </div>
    </form>
  );
}
