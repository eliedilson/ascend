import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/logo";
import { PrintButton } from "@/components/premium/print-button";
import { getT } from "@/lib/i18n/server";
import { legalInfo } from "@/lib/legal";
import { getPaymentConfirmation } from "@/lib/premium";
import { confirmationNumber, formatMoney } from "@/lib/premium-limits";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Payment confirmation") };
}

/**
 * The confirmation of one approved payment: for the member who made it and for platform
 * admins. Anyone else, and any payment that is not approved, gets "not found".
 */
export default async function ConfirmationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [t, c] = await Promise.all([getT(), getPaymentConfirmation(id)]);
  if (!c) notFound();
  const { operator, email, country } = legalInfo();
  const number = confirmationNumber(c.number, c.decided_at);
  const rows: [string, string][] = [
    [t("Member"), c.username ? `${c.display_name ?? c.username} (@${c.username})` : (c.display_name ?? "")],
    [t("Plan"), `${c.plan_name} · ${t.n(c.months, "{n} month", "{n} months")}`],
    [t("Amount"), formatMoney(c.amount, c.currency, t.intl)],
    [t("Payment reference"), c.reference],
    [t("Period covered"), t("{start} to {end}", { start: t.date(c.period_start), end: t.date(c.period_end) })],
  ];

  return (
    <div className="max-w-2xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3" data-print-hide="">
        <Link href={c.own ? "/premium" : "/admin/payments?status=approved"} className="text-sm text-ink-muted hover:text-ink">
          {c.own ? t("Back to premium") : "Back to payments"}
        </Link>
        <PrintButton />
      </div>

      <article data-confirmation="" data-confirmation-number={number} className="rounded-[14px] border border-line bg-surface p-6 sm:p-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div>
            <Logo />
            <p className="mt-3 text-sm text-ink" data-confirmation-operator="">
              {operator ?? "ASCEND"}
            </p>
            {operator && (email || country) ? <p className="text-sm text-ink-muted">{[country, email].filter(Boolean).join(" · ")}</p> : null}
          </div>
          <dl className="text-sm sm:text-right">
            <dt className="text-ink-faint">{t("Number")}</dt>
            <dd className="font-medium tabular-nums text-ink">{number}</dd>
            <dt className="mt-2 text-ink-faint">{t("Issued")}</dt>
            <dd className="tabular-nums text-ink">{t.date(c.decided_at)}</dd>
          </dl>
        </header>

        <h1 className="mt-6 text-xl font-semibold tracking-tight text-ink sm:text-2xl">{t("Payment confirmation")}</h1>

        <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="min-w-0 break-words text-right font-medium tabular-nums text-ink">{value}</dd>
            </div>
          ))}
        </dl>

        <p className="mt-6 text-sm leading-relaxed text-ink">
          {t("This confirms that the payment above was received and that premium features are active on this account for the period covered.")}
        </p>
        <p className="mt-3 text-xs leading-relaxed text-ink-faint">{t("This is a confirmation of payment, not a tax invoice. Premium does not renew by itself.")}</p>
      </article>
    </div>
  );
}
