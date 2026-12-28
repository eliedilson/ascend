import { ArrowLeft, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClass } from "@/components/ui/button";
import { getSession } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import { getT } from "@/lib/i18n/server";
import { CATEGORY_LABELS, METHOD_LABELS, formatMoney, isMonth, monthLabel, shiftMonth } from "@/lib/money";
import { getMoneyChallenges, getMoneyMonth } from "@/lib/money-data";
import { changePercent } from "@/lib/money-report";
import { CopySummary, PrintButton } from "./report-tools";

export async function generateMetadata({ params }: { params: Promise<{ month: string }> }): Promise<Metadata> {
  const { month } = await params;
  const t = await getT();
  return { title: isMonth(month) ? t("Money report · {month}", { month: monthLabel(month, t.intl) }) : t("Money report") };
}

export default async function MoneyReportPage({ params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const current = todayIso().slice(0, 7);
  if (!isMonth(month) || month > current || month < "2000-01") notFound();
  const t = await getT();
  const [{ profile }, data, challenges] = await Promise.all([getSession(), getMoneyMonth(month), getMoneyChallenges()]);
  if (!data) notFound();

  const { summary: s, settings } = data;
  const money = (n: number) => formatMoney(n, settings.currency, t.intl);
  const label = monthLabel(month, t.intl);
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  const spentChange = changePercent(s.spent, s.previous?.spent);
  const top = s.categories.filter((c) => c.amount > 0);
  const over = s.budget !== null && s.spent > s.budget;
  const complete = month < current;

  // Week by week: 1–7, 8–14, 15–21, 22–28 and what is left of the month.
  const weeks = [0, 7, 14, 21, 28]
    .map((from) => ({ from: from + 1, to: Math.min(from + 7, s.days), amount: s.perDay.slice(from, from + 7).reduce((sum, n) => sum + n, 0) }))
    .filter((w) => w.from <= s.days);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.amount));

  // The month in sentences, with the amounts.
  const words: string[] = [];
  if (s.entries === 0) {
    words.push(t("Nothing was written down in {month}.", { month: label }));
  } else {
    words.push(t("In {month} you spent {spent} and {income} came in.", { month: label, spent: money(s.spent), income: money(s.income) }));
    if (s.saved > 0) words.push(t("You set aside {amount}.", { amount: money(s.saved) }));
    if (s.income > 0 || s.saved > 0) {
      words.push(s.left >= 0 ? t("After spending and savings, {amount} was left over.", { amount: money(s.left) }) : t("More went out than came in: the difference was {amount}.", { amount: money(-s.left) }));
    }
    if (top[0]) words.push(t("{category} was the largest part of your spending: {n}% of it.", { category: t(CATEGORY_LABELS[top[0].category]), n: Math.round(top[0].share * 100) }));
    if (spentChange !== null && spentChange !== 0) {
      words.push(spentChange < 0 ? t("You spent {n}% less than the month before.", { n: Math.abs(spentChange) }) : t("You spent {n}% more than the month before.", { n: spentChange }));
    }
    if (s.budget !== null) {
      words.push(over ? t("Spending went {amount} over your budget of {budget}.", { amount: money(s.spent - s.budget), budget: money(s.budget) }) : t("Spending stayed within your budget of {budget}.", { budget: money(s.budget) }));
    }
    words.push(t("You kept a record on {n} of {days} days.", { n: s.daysTracked, days: complete ? s.days : s.daysSoFar }));
  }

  // The same month without one amount: safe to paste where other people can read it.
  const shareable: string[] = [t("{month}: I kept a record of my money on {n} of {days} days.", { month: label, n: s.daysTracked, days: complete ? s.days : s.daysSoFar })];
  if (top[0]) {
    shareable.push(
      top[1]
        ? t("Most of my spending went on {first} ({a}%), then {second} ({b}%).", { first: t(CATEGORY_LABELS[top[0].category]), a: Math.round(top[0].share * 100), second: t(CATEGORY_LABELS[top[1].category]), b: Math.round(top[1].share * 100) })
        : t("Most of my spending went on {first} ({a}%).", { first: t(CATEGORY_LABELS[top[0].category]), a: Math.round(top[0].share * 100) }),
    );
  }
  if (spentChange !== null && spentChange !== 0) shareable.push(spentChange < 0 ? t("I spent {n}% less than the month before.", { n: Math.abs(spentChange) }) : t("I spent {n}% more than the month before.", { n: spentChange }));
  if (s.budget !== null) shareable.push(over ? t("I went over the budget I set.") : t("I stayed within the budget I set."));
  if (s.quietDays > 0) shareable.push(t.n(s.quietDays, "I had {n} day without spending.", "I had {n} days without spending."));
  const shareText = shareable.join(" ");
  const linked = challenges.filter((c) => c.counts);

  const th = "border-b border-line py-2 text-left text-xs font-medium text-ink-faint";
  const td = "border-b border-line py-2 text-sm text-ink";
  const num = "text-right tabular-nums";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3" data-print-hide="">
        <Link href={`/money?m=${month}`} className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
          <ArrowLeft size={14} aria-hidden /> {t("Money")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/money/report/${shiftMonth(month, -1)}`} className={buttonClass("ghost", "sm")} data-report-prev>
            {monthLabel(shiftMonth(month, -1), t.intl)}
          </Link>
          {month < current ? (
            <Link href={`/money/report/${shiftMonth(month, 1)}`} className={buttonClass("ghost", "sm")} data-report-next>
              {monthLabel(shiftMonth(month, 1), t.intl)}
            </Link>
          ) : null}
          <a href={`/money/export?m=${month}`} className={buttonClass("secondary", "sm")} data-money-export>
            <Download size={15} aria-hidden /> {t("Download as a spreadsheet")}
          </a>
          <PrintButton />
        </div>
      </div>

      <article data-money-report={month} className="rounded-[14px] border border-line bg-surface p-6 sm:p-8">
        <header className="border-b border-line pb-5">
          <p className="eyebrow">{t("ASCEND · Money report")}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{label}</h1>
          <p className="mt-2 text-sm text-ink-muted">
            {profile.display_name || profile.username} · {complete ? t("The whole month") : t("The month so far, up to {date}", { date: t.date(data.today) })}
          </p>
        </header>

        <section className="mt-6" aria-labelledby="report-totals">
          <h2 id="report-totals" className="sr-only">
            {t("Totals")}
          </h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            {[
              { id: "spent", label: t("Spent"), value: s.spent, before: s.previous?.spent },
              { id: "income", label: t("Came in"), value: s.income, before: s.previous?.income },
              { id: "saved", label: t("Set aside"), value: s.saved, before: s.previous?.saved },
              { id: "left", label: t("Left over"), value: s.left, before: s.previous?.left },
            ].map((x) => (
              <div key={x.id} data-report-total={x.id}>
                <dt className="text-xs text-ink-faint">{x.label}</dt>
                <dd className="mt-1 break-words text-xl font-semibold tabular-nums tracking-tight text-ink">{money(x.value)}</dd>
                {x.before !== undefined ? <dd className="mt-0.5 text-xs tabular-nums text-ink-faint">{t("Month before: {amount}", { amount: money(x.before) })}</dd> : null}
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-8" aria-labelledby="report-words" data-report-words>
          <h2 id="report-words" className="text-base font-semibold tracking-tight text-ink">
            {t("In a few words")}
          </h2>
          <ul className="mt-3 space-y-1.5 text-sm leading-relaxed text-ink-muted">
            {words.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>

        {top.length ? (
          <section className="mt-8" aria-labelledby="report-categories" data-report-categories>
            <h2 id="report-categories" className="text-base font-semibold tracking-tight text-ink">
              {t("Where it went")}
            </h2>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th scope="col" className={th}>{t("Category")}</th>
                    <th scope="col" className={`${th} ${num}`}>{t("Amount")}</th>
                    <th scope="col" className={`${th} ${num}`}>{t("Part of the total")}</th>
                    {s.categories.some((c) => c.budget !== null) ? <th scope="col" className={`${th} ${num}`}>{t("Limit")}</th> : null}
                    {s.previous ? <th scope="col" className={`${th} ${num}`}>{t("Month before")}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {s.categories.map((c) => (
                    <tr key={c.category}>
                      <th scope="row" className={`${td} text-left font-normal`}>{t(CATEGORY_LABELS[c.category])}</th>
                      <td className={`${td} ${num}`}>{money(c.amount)}</td>
                      <td className={`${td} ${num} text-ink-muted`}>{percent(c.share)}</td>
                      {s.categories.some((x) => x.budget !== null) ? <td className={`${td} ${num} text-ink-muted`}>{c.budget !== null ? money(c.budget) : "–"}</td> : null}
                      {s.previous ? <td className={`${td} ${num} text-ink-muted`}>{money(c.previous ?? 0)}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {s.incomeLines.length ? (
          <section className="mt-8" aria-labelledby="report-income" data-report-income>
            <h2 id="report-income" className="text-base font-semibold tracking-tight text-ink">
              {t("What came in")}
            </h2>
            <table className="mt-2 w-full border-collapse">
              <tbody>
                {s.incomeLines.map((c) => (
                  <tr key={c.category}>
                    <th scope="row" className={`${td} text-left font-normal`}>{t(CATEGORY_LABELS[c.category])}</th>
                    <td className={`${td} ${num}`}>{money(c.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        {s.spent > 0 ? (
          <div className="mt-8 grid gap-8 sm:grid-cols-2">
            <section aria-labelledby="report-weeks" data-report-weeks>
              <h2 id="report-weeks" className="text-base font-semibold tracking-tight text-ink">
                {t("Week by week")}
              </h2>
              <ul className="mt-3 space-y-2.5">
                {weeks.map((w) => (
                  <li key={w.from}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-ink-muted">{t("Days {from} to {to}", { from: w.from, to: w.to })}</span>
                      <span className="tabular-nums text-ink">{money(w.amount)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-surface-3" aria-hidden>
                      <div className="h-full rounded-full" style={{ width: `${(w.amount / maxWeek) * 100}%`, background: "var(--text-muted)" }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="report-methods" data-report-methods>
              <h2 id="report-methods" className="text-base font-semibold tracking-tight text-ink">
                {t("How it was paid")}
              </h2>
              <table className="mt-2 w-full border-collapse">
                <tbody>
                  {s.methods.map((m) => (
                    <tr key={m.method}>
                      <th scope="row" className={`${td} text-left font-normal`}>{t(METHOD_LABELS[m.method])}</th>
                      <td className={`${td} ${num}`}>{money(m.amount)}</td>
                      <td className={`${td} ${num} text-ink-muted`}>{percent(m.share)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        ) : null}

        {s.biggest.length ? (
          <section className="mt-8" aria-labelledby="report-biggest" data-report-biggest>
            <h2 id="report-biggest" className="text-base font-semibold tracking-tight text-ink">
              {t("The largest expenses")}
            </h2>
            <table className="mt-2 w-full border-collapse">
              <tbody>
                {s.biggest.map((e) => (
                  <tr key={e.id}>
                    <td className={`${td} whitespace-nowrap pr-3 text-ink-muted`}>{t.date(e.spent_on)}</td>
                    <td className={`${td} w-full`}>
                      {t(CATEGORY_LABELS[e.category])}
                      {e.note ? <span className="text-ink-muted"> · {e.note}</span> : null}
                    </td>
                    <td className={`${td} ${num} whitespace-nowrap pl-3`}>{money(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        <section className="mt-8" aria-labelledby="report-record" data-report-record>
          <h2 id="report-record" className="text-base font-semibold tracking-tight text-ink">
            {t("Your record")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            {t("{n} of {days} days recorded", { n: s.daysTracked, days: complete ? s.days : s.daysSoFar })} · {t.n(s.entries, "{n} entry", "{n} entries")} ·{" "}
            {t.n(s.quietDays, "{n} day without spending", "{n} days without spending")}
          </p>
        </section>

        <footer className="mt-8 border-t border-line pt-4 text-xs leading-relaxed text-ink-faint">
          {t("This is a record of the numbers you wrote down. It is private to you, and it is not financial advice.")}
        </footer>
      </article>

      {s.entries > 0 ? (
        <section className="mt-4 rounded-[14px] border border-line bg-surface p-5 sm:p-6" aria-labelledby="report-share" data-print-hide="" data-report-share>
          <h2 id="report-share" className="text-base font-semibold tracking-tight text-ink">
            {t("Use it as proof for a challenge")}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">
            {t("This is your month in words, with no amounts in it. Copy it into a Financial challenge’s reflection and add what you learned.")}
          </p>
          <p className="mt-3 rounded-[10px] bg-surface-2/60 p-4 text-sm leading-relaxed text-ink" data-report-share-text>
            {shareText}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <CopySummary text={shareText} />
            {linked.map((c) => (
              <Link key={c.id} href={`/challenges/${c.id}`} className="text-sm text-primary hover:underline">
                {c.title}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
