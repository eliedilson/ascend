"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Select } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { CATEGORY_LABELS, CURRENCIES, CURRENCY_NAMES, EXPENSE_CATEGORIES, parseAmount, type Currency } from "@/lib/money";
import { saveBudget } from "./actions";

/** The currency, a limit for the month, and an optional limit for each kind of spending. */
export function BudgetForm({ currency, budget, categoryBudgets }: { currency: Currency; budget: number | null; categoryBudgets: Record<string, number> }) {
  const t = useT();
  const show = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", t.locale === "pt" ? "," : "."));
  const [open, setOpen] = useState(false);
  const [unit, setUnit] = useState<Currency>(currency);
  const [total, setTotal] = useState(show(budget));
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, show(categoryBudgets[c])])));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    // An empty box means "no limit"; anything else has to be an amount.
    const read = (raw: string): number | null | undefined => (raw.trim() === "" ? null : (parseAmount(raw, t.locale) ?? undefined));
    const month = read(total);
    const categories = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, read(limits[c] ?? "")]));
    if (month === undefined || Object.values(categories).some((v) => v === undefined)) return setError(t("Write each limit as an amount greater than zero, or leave it empty."));
    start(async () => {
      const result = await saveBudget({ currency: unit, month_budget: month, categories });
      if (!result.ok) return setError(result.error);
      setSaved(true);
      setOpen(false);
    });
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" onClick={() => { setOpen(true); setSaved(false); }} data-money-budget-open>
          {budget === null ? t("Set a budget") : t("Change the budget")}
        </Button>
        <span className="text-sm text-ink-muted" role="status" aria-live="polite" data-money-budget-saved={saved ? "" : undefined}>
          {saved ? t("Saved.") : ""}
        </span>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-money-budget-form>
      <Field label={t("Currency")} htmlFor="money-currency" hint={t("Only how amounts are written. Nothing is converted.")}>
        <Select id="money-currency" value={unit} onChange={(e) => setUnit(e.target.value as Currency)}>
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c} · {t(CURRENCY_NAMES[c])}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("Budget for the month ({currency})", { currency: unit })} htmlFor="money-budget" hint={t("The most you plan to spend in a month. Leave it empty for no budget.")}>
        <Input id="money-budget" inputMode="decimal" autoComplete="off" maxLength={20} value={total} onChange={(e) => setTotal(e.target.value)} className="tabular-nums" />
      </Field>
      <details className="rounded-[10px] bg-surface-2/60 px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-ink">{t("A limit for each kind of spending (optional)")}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          {EXPENSE_CATEGORIES.map((c) => (
            <Field key={c} label={t(CATEGORY_LABELS[c])} htmlFor={`money-limit-${c}`}>
              <Input
                id={`money-limit-${c}`}
                inputMode="decimal"
                autoComplete="off"
                maxLength={20}
                value={limits[c] ?? ""}
                onChange={(e) => setLimits({ ...limits, [c]: e.target.value })}
                className="tabular-nums"
              />
            </Field>
          ))}
        </div>
      </details>
      {error ? <Notice>{error}</Notice> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" disabled={pending} data-money-budget-save>
          {pending ? t("Saving…") : t("Save")}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}
