import { ArrowLeft, ArrowRight, FileText, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import { CATEGORY_LABELS, formatMoney, isMonth, monthLabel, shiftMonth } from "@/lib/money";
import { getMoneyChallenges, getMoneyMonth } from "@/lib/money-data";
import { changePercent } from "@/lib/money-report";
import { BudgetForm } from "./budget-form";
import { DayList } from "./day-list";
import { EntryForm } from "./entry-form";
import { LinkedChallenges } from "./linked-challenges";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Money") };
}

export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ m?: string | string[] }> }) {
  const t = await getT();
  const current = todayIso().slice(0, 7);
  const asked = (await searchParams).m;
  // A month that has not come yet has nothing to show.
  const month = isMonth(asked) && asked <= current && asked >= "2000-01" ? asked : current;
  const [data, challenges] = await Promise.all([getMoneyMonth(month), getMoneyChallenges()]);

  if (!data) {
    return (
      <div data-money-page="unavailable">
        <PageHeader eyebrow={t("Financial")} title={t("Money")} />
        <Card>
          <p className="text-sm text-ink-muted">{t("The money log is not switched on yet. It will be here soon.")}</p>
        </Card>
      </div>
    );
  }

  const { summary: s, settings, entries, quietDays, today } = data;
  const money = (n: number) => formatMoney(n, settings.currency, t.intl);
  const isCurrent = month === current;
  const maxDay = Math.max(1, ...s.perDay);
  const spentChange = changePercent(s.spent, s.previous?.spent);
  const over = s.budget !== null && s.spent > s.budget;
  const used = s.budget ? Math.min(100, Math.round((s.spent / s.budget) * 100)) : 0;
  const canMarkToday = isCurrent && !quietDays.includes(today) && !entries.some((e) => e.spent_on === today && e.kind === "expense");
  const tiles = [
    { id: "spent", label: t("Spent"), value: money(s.spent) },
    { id: "income", label: t("Came in"), value: money(s.income) },
    { id: "saved", label: t("Set aside"), value: money(s.saved) },
    { id: "left", label: t("Left over"), value: money(s.left) },
  ];

  return (
    <div data-money-page={month}>
      <PageHeader
        eyebrow={t("Financial")}
        title={t("Money")}
        description={t("Write down what you spend, what comes in and what you set aside. At the end of the month, see where it all went.")}
        action={
          <Link href={`/money/report/${month}`} className={buttonClass("secondary", "sm")} data-money-report-link>
            <FileText size={15} aria-hidden /> {t("Monthly report")}
          </Link>
        }
      />

      <nav aria-label={t("Month")} className="mb-4 flex items-center justify-between gap-3" data-money-months>
        <Link href={`/money?m=${shiftMonth(month, -1)}`} className={buttonClass("ghost", "sm")} aria-label={t("Previous month")} data-money-prev>
          <ArrowLeft size={15} aria-hidden />
          <span className="max-sm:sr-only">{monthLabel(shiftMonth(month, -1), t.intl)}</span>
        </Link>
        <h2 className="text-base font-semibold tracking-tight text-ink" data-money-month>
          {monthLabel(month, t.intl)}
        </h2>
        {isCurrent ? (
          <span className={cn(buttonClass("ghost", "sm"), "invisible")} aria-hidden>
            <ArrowRight size={15} aria-hidden />
          </span>
        ) : (
          <Link href={`/money?m=${shiftMonth(month, 1)}`} className={buttonClass("ghost", "sm")} aria-label={t("Next month")} data-money-next>
            <span className="max-sm:sr-only">{monthLabel(shiftMonth(month, 1), t.intl)}</span>
            <ArrowRight size={15} aria-hidden />
          </Link>
        )}
      </nav>

      <Card data-money-summary>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((tile) => (
            <div key={tile.id} className="rounded-[10px] bg-surface-2/60 p-4" data-money-total={tile.id}>
              <dt className="text-xs text-ink-faint">{tile.label}</dt>
              <dd className="mt-1 break-words text-xl font-semibold tabular-nums tracking-tight text-ink sm:text-2xl">{tile.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-ink-muted" data-money-facts>
          {t.n(s.daysTracked, "{n} day recorded this month.", "{n} days recorded this month.")}{" "}
          {s.spent > 0 && s.daysSoFar > 0 ? t("About {amount} spent per day.", { amount: money(s.averagePerDay) }) : null}{" "}
          {spentChange === null
            ? null
            : spentChange === 0
              ? t("The same as last month.")
              : spentChange < 0
                ? t("{n}% less than last month.", { n: Math.abs(spentChange) })
                : t("{n}% more than last month.", { n: spentChange })}
        </p>

        {s.budget !== null ? (
          <div className="mt-5" data-money-budget={over ? "over" : "within"}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <p className="font-medium text-ink">{t("Budget for the month")}</p>
              <p className="tabular-nums text-ink-muted">
                {money(s.spent)} / {money(s.budget)}
              </p>
            </div>
            <div className="mt-2 h-2 rounded-full bg-surface-3" role="img" aria-label={t("{n}% of the budget used", { n: Math.round((s.spent / s.budget) * 100) })}>
              <div className="bar-fill h-full rounded-full" style={{ width: `${used}%`, background: "var(--text-muted)" }} />
            </div>
            <p className="mt-2 text-sm text-ink-muted" data-money-budget-left>
              {over
                ? t("{amount} over the budget.", { amount: money(s.spent - s.budget) })
                : s.perDayLeft !== null
                  ? t("{amount} left: about {daily} a day until the month ends.", { amount: money(s.budgetLeft ?? 0), daily: money(s.perDayLeft) })
                  : t("{amount} left.", { amount: money(s.budgetLeft ?? 0) })}
            </p>
          </div>
        ) : null}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {isCurrent ? (
            <Card data-money-add>
              <CardHeader title={t("Write it down")} />
              <EntryForm today={today} currency={settings.currency} />
            </Card>
          ) : (
            <Card data-money-add>
              <CardHeader title={t("Add to this month")} />
              <p className="-mt-1 mb-4 text-sm text-ink-muted">{t("Forgot something? You can still add it. Days written down late do not count on a challenge.")}</p>
              <EntryForm today={today} currency={settings.currency} defaultDate={`${month}-01`} />
            </Card>
          )}

          <Card data-money-categories>
            <CardHeader title={t("Where it went")} />
            {s.categories.length ? (
              <ul className="space-y-3">
                {s.categories.map((c) => {
                  const limit = c.budget;
                  const width = limit ? Math.min(100, (c.amount / limit) * 100) : c.share * 100;
                  return (
                    <li key={c.category} data-money-category-line={c.category}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <p className="min-w-0 truncate text-ink">{t(CATEGORY_LABELS[c.category])}</p>
                        <p className="shrink-0 tabular-nums text-ink-muted">
                          {money(c.amount)}
                          {limit ? ` / ${money(limit)}` : s.spent > 0 ? ` · ${Math.round(c.share * 100)}%` : ""}
                        </p>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-surface-3" aria-hidden>
                        <div className="bar-fill h-full rounded-full" style={{ width: `${width}%`, background: "var(--text-muted)" }} />
                      </div>
                      {limit && c.amount > limit ? <p className="mt-1 text-xs text-ink-muted">{t("{amount} over this limit.", { amount: money(c.amount - limit) })}</p> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t("Once you write down some spending, you will see here what it went on.")}</p>
            )}
          </Card>

          <Card data-money-log>
            <CardHeader title={t("Day by day")} />
            {s.spent > 0 ? (
              <div className="mb-5 flex h-16 items-end gap-px" role="img" aria-label={t("Spending on each day of the month")} data-money-chart>
                {s.perDay.map((amount, i) => (
                  <span
                    key={i}
                    className="min-w-0 flex-1 rounded-t-[2px]"
                    style={{ height: amount > 0 ? `${Math.max(6, (amount / maxDay) * 100)}%` : "2px", background: amount > 0 ? "var(--text-muted)" : "var(--surface-3)" }}
                  />
                ))}
              </div>
            ) : null}
            <DayList entries={entries} quietDays={quietDays} currency={settings.currency} today={today} canMarkToday={canMarkToday} />
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card data-money-budget-card>
            <CardHeader title={t("Budget")} />
            <p className="-mt-1 mb-4 text-sm leading-relaxed text-ink-muted">
              {s.budget === null ? t("A budget is a plan for the month, made before the money is spent. Set one when you are ready.") : t("Your plan for the month. Change it when your life changes.")}
            </p>
            <BudgetForm currency={settings.currency} budget={settings.month_budget} categoryBudgets={data.categoryBudgets} />
          </Card>

          <Card data-money-challenge-card>
            <CardHeader title={t("Financial challenges")} />
            <LinkedChallenges challenges={challenges} hasBudget={s.budget !== null} />
          </Card>

          <div className="flex items-start gap-2 rounded-[10px] bg-surface-2/60 p-4 text-sm leading-relaxed text-ink-muted" data-money-private>
            <Lock size={15} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />
            <p>{t("Only you can see this. Your amounts are never shown to your squad or the community, no admin screen shows them, and they are never used for a ranking.")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
