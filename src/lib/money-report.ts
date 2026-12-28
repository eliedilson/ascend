import { CATEGORY_LABELS, EXPENSE_CATEGORIES, MONEY_METHODS, daysInMonth, type MoneyKind, type MoneyMethod } from "./money";

/** One line of the money log. */
export type MoneyEntry = { id: string; kind: MoneyKind; amount: number; category: string; method: MoneyMethod; note: string | null; spent_on: string; created_at: string };
export type Totals = { spent: number; income: number; saved: number; left: number };
export type CategoryLine = { category: string; amount: number; share: number; count: number; budget: number | null; previous: number | null };
export type MonthSummary = Totals & {
  month: string;
  entries: number;
  /** Days of the month with a record: an entry, or a "nothing spent" mark. */
  daysTracked: number;
  quietDays: number;
  days: number;
  /** Days of the month that have already come (the whole month for a past one). */
  daysSoFar: number;
  categories: CategoryLine[];
  income: number;
  incomeLines: { category: string; amount: number }[];
  methods: { method: MoneyMethod; amount: number; share: number }[];
  /** Spending per day of the month, index 0 = the 1st. */
  perDay: number[];
  biggest: MoneyEntry[];
  averagePerDay: number;
  budget: number | null;
  budgetLeft: number | null;
  /** What can still be spent per remaining day, this month only. */
  perDayLeft: number | null;
  previous: Totals | null;
};

const round = (n: number) => Math.round(n * 100) / 100;
export const totalsOf = (entries: Pick<MoneyEntry, "kind" | "amount">[]): Totals => {
  let spent = 0, income = 0, saved = 0;
  for (const e of entries) {
    if (e.kind === "expense") spent += e.amount;
    else if (e.kind === "income") income += e.amount;
    else saved += e.amount;
  }
  return { spent: round(spent), income: round(income), saved: round(saved), left: round(income - spent - saved) };
};

export function summarize(
  month: string,
  entries: MoneyEntry[],
  quietDays: string[],
  today: string,
  budget: number | null,
  categoryBudgets: Record<string, number>,
  previous: Pick<MoneyEntry, "kind" | "amount" | "category">[] | null,
): MonthSummary {
  const days = daysInMonth(month);
  const totals = totalsOf(entries);
  const expenses = entries.filter((e) => e.kind === "expense");
  const perDay = Array.from({ length: days }, () => 0);
  for (const e of expenses) perDay[Number(e.spent_on.slice(8, 10)) - 1] += e.amount;

  const previousByCategory = new Map<string, number>();
  for (const e of previous ?? []) if (e.kind === "expense") previousByCategory.set(e.category, (previousByCategory.get(e.category) ?? 0) + e.amount);

  const categories: CategoryLine[] = EXPENSE_CATEGORIES.map((category) => {
    const own = expenses.filter((e) => e.category === category);
    const amount = round(own.reduce((sum, e) => sum + e.amount, 0));
    return {
      category,
      amount,
      count: own.length,
      share: totals.spent > 0 ? amount / totals.spent : 0,
      budget: categoryBudgets[category] ?? null,
      previous: previous ? round(previousByCategory.get(category) ?? 0) : null,
    };
  })
    .filter((c) => c.amount > 0 || c.budget !== null)
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  const incomeBy = new Map<string, number>();
  for (const e of entries) if (e.kind === "income") incomeBy.set(e.category, (incomeBy.get(e.category) ?? 0) + e.amount);

  const methods = MONEY_METHODS.map((method) => {
    const amount = round(expenses.filter((e) => e.method === method).reduce((sum, e) => sum + e.amount, 0));
    return { method, amount, share: totals.spent > 0 ? amount / totals.spent : 0 };
  }).filter((m) => m.amount > 0);

  const tracked = new Set<string>([...entries.map((e) => e.spent_on), ...quietDays].filter((d) => d.startsWith(month)));
  const current = today.slice(0, 7);
  const daysSoFar = month < current ? days : month > current ? 0 : Math.min(days, Number(today.slice(8, 10)));
  const budgetLeft = budget === null ? null : round(budget - totals.spent);
  const remaining = month === current ? days - daysSoFar + 1 : 0;

  return {
    month,
    ...totals,
    entries: entries.length,
    daysTracked: tracked.size,
    quietDays: quietDays.filter((d) => d.startsWith(month)).length,
    days,
    daysSoFar,
    categories,
    incomeLines: [...incomeBy.entries()].map(([category, amount]) => ({ category, amount: round(amount) })).sort((a, b) => b.amount - a.amount),
    methods,
    perDay: perDay.map(round),
    biggest: [...expenses].sort((a, b) => b.amount - a.amount || a.spent_on.localeCompare(b.spent_on)).slice(0, 5),
    averagePerDay: daysSoFar > 0 ? round(totals.spent / daysSoFar) : 0,
    budget,
    budgetLeft,
    perDayLeft: budgetLeft !== null && budgetLeft > 0 && remaining > 0 ? round(budgetLeft / remaining) : null,
    previous: previous ? totalsOf(previous) : null,
  };
}

/** The label of a category, in English; pass it through t(). */
export const categoryLabel = (category: string): string => CATEGORY_LABELS[category] ?? category;

/** Change against last month as a whole percentage, or null when there is nothing to compare with. */
export const changePercent = (now: number, before: number | null | undefined): number | null =>
  before === null || before === undefined || before <= 0 ? null : Math.round(((now - before) / before) * 100);
