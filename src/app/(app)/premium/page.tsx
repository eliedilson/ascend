import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { CopyReference } from "@/components/premium/copy-reference";
import { PayMethods } from "@/components/premium/pay-methods";
import { PremiumForm } from "@/components/premium/premium-form";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import { getPremium, getPremiumOffer } from "@/lib/premium";
import { FREE_COACH_DAILY, FREE_USER_BOOKS, PREMIUM_COACH_DAILY, PREMIUM_USER_BOOKS, formatMoney, type PaymentStatus } from "@/lib/premium-limits";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Premium") };
}

const STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "Waiting for review",
  approved: "Confirmed",
  rejected: "Not accepted",
  voided: "Withdrawn by ASCEND",
};

export default async function PremiumPage() {
  const [t, state] = await Promise.all([getT(), getPremium()]);

  if (!state.enabled) {
    return (
      <div className="max-w-3xl" data-premium-status="off">
        <PageHeader eyebrow={t("Premium")} title={t("Premium is not available yet")} />
        <Card>
          <p className="text-sm leading-relaxed text-ink-muted">{t("There is nothing to pay for here at the moment. Everything in ASCEND is open to you as it is.")}</p>
          <Link href="/dashboard" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">
            {t("Back to Mission Control")}
          </Link>
        </Card>
      </div>
    );
  }

  const offer = await getPremiumOffer();
  const waiting = offer.payments.find((p) => p.status === "pending") ?? null;
  const latest = offer.payments[0] ?? null;
  const refused = !waiting && latest?.status === "rejected" ? latest : null;
  // What the page is about, for the member: a waiting receipt first, then active premium, then a refusal.
  const status = waiting ? "pending" : state.member ? "active" : refused ? "rejected" : "free";

  return (
    <div className="max-w-3xl" data-premium-status={status}>
      <PageHeader eyebrow={t("Premium")} title={t("Premium")} description={t("A few extras for people who want them. You pay by transfer, send the receipt here, and a person confirms it.")} />

      <Card>
        <CardHeader title={t("Your premium")} />
        <div className="-mt-1 space-y-2 text-sm leading-relaxed">
          {state.member && state.until ? (
            <p className="text-ink">{t("Premium is active until {date}.", { date: t.date(state.until) })}</p>
          ) : (
            <p className="text-ink">{t("Premium is not active.")}</p>
          )}
          {waiting ? <p className="text-ink-muted">{t("A receipt is waiting for review.")}</p> : null}
          {refused ? (
            <div className="rounded-[10px] bg-surface-2/60 px-4 py-3">
              <p className="text-ink">{t("Your last receipt was not accepted.")}</p>
              {refused.reason ? <p className="mt-1 whitespace-pre-wrap break-words text-ink-muted" data-premium-reason="">{t("Reason: {reason}", { reason: refused.reason })}</p> : null}
              <p className="mt-1 text-ink-muted">{t("You can send a new one below.")}</p>
            </div>
          ) : null}
          {state.member ? <p className="text-ink-muted">{t("It does not renew by itself. To add more time, send a new receipt; the new period starts when this one ends.")}</p> : null}
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader title={t("What premium adds")} />
        <ul className="-mt-1 space-y-2.5 text-sm leading-relaxed text-ink-muted" data-premium-adds="">
          <li>
            <span className="font-medium text-ink">{t("More messages with ASCEND AI.")}</span>{" "}
            {t("{m} a day instead of {n}. After that the built-in coach still answers.", { m: PREMIUM_COACH_DAILY, n: FREE_COACH_DAILY })}
          </li>
          <li>
            <span className="font-medium text-ink">{t("Attachments and spoken conversation with ASCEND AI.")}</span>{" "}
            {t("Send it a picture or a document, or talk with it out loud. Dictating a message by voice stays free.")}
          </li>
          <li>
            <span className="font-medium text-ink">{t("Weekly and monthly reports written by ASCEND AI.")}</span>{" "}
            {t("Without premium, the same reports are written from your numbers by ASCEND’s built-in rules.")}
          </li>
          <li>
            <span className="font-medium text-ink">{t("More books of your own in the Library.")}</span>{" "}
            {t("Up to {m} instead of {n}. Books you already added always stay.", { m: PREMIUM_USER_BOOKS, n: FREE_USER_BOOKS })}
          </li>
        </ul>
        <p className="mt-4 border-t border-line pt-4 text-sm leading-relaxed text-ink-muted">
          {t("Challenges, proof, squads, XP and levels are free and stay free. Premium never gives XP, levels or rank.")}
        </p>
      </Card>

      <Card className="mt-4">
        <CardHeader title={t("How to pay")} />
        {offer.methods.length ? (
          <div className="-mt-1 mb-4">
            <PayMethods methods={offer.methods} />
          </div>
        ) : null}
        {offer.instructions ? (
          <p className={`${offer.methods.length ? "" : "-mt-1 "}whitespace-pre-wrap break-words text-sm leading-relaxed text-ink`} data-premium-instructions="">
            {offer.instructions}
          </p>
        ) : offer.methods.length ? null : (
          <p className="-mt-1 text-sm text-ink-muted">{t("The payment details are not here yet. Try again a little later.")}</p>
        )}
        {state.reference ? (
          <div className="mt-5">
            <p className="mb-2 text-sm font-medium text-ink">{t("Your payment reference")}</p>
            <CopyReference reference={state.reference} />
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{t("Write this reference in the description of your transfer, so your payment can be matched to you.")}</p>
          </div>
        ) : null}
      </Card>

      <Card className="mt-4 scroll-mt-24" id="send">
        <CardHeader title={waiting ? t("Your receipt") : t("Send your receipt")} />
        {offer.plans.length ? (
          <PremiumForm
            plans={offer.plans}
            reference={state.reference ?? ""}
            whatsapp={offer.whatsapp}
            waiting={waiting ? { id: waiting.id, planName: waiting.plan_name, sentOn: waiting.created_at } : null}
          />
        ) : (
          <p className="text-sm text-ink-muted">{t("There is no plan to choose right now. Try again a little later.")}</p>
        )}
      </Card>

      <Card className="mt-4">
        <CardHeader title={t("Your payments")} />
        {offer.payments.length ? (
          <ul className="-mt-1 divide-y divide-line" data-premium-payments="">
            {offer.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm" data-payment={p.id} data-status={p.status}>
                <span className="min-w-0">
                  <span className="block break-words font-medium text-ink">{p.plan_name}</span>
                  <span className="block tabular-nums text-ink-muted">
                    {t.date(p.created_at)} · {formatMoney(p.amount, p.currency, t.intl)}
                  </span>
                  {p.status === "approved" && p.period_start && p.period_end ? (
                    <span className="block tabular-nums text-ink-muted">{t("Covers {start} to {end}", { start: t.date(p.period_start), end: t.date(p.period_end) })}</span>
                  ) : null}
                  {(p.status === "rejected" || p.status === "voided") && p.reason ? <span className="block break-words text-ink-muted">{t("Reason: {reason}", { reason: p.reason })}</span> : null}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-ink-muted">{t(STATUS_LABELS[p.status])}</span>
                  {p.status === "approved" ? (
                    <Link href={`/premium/confirmation/${p.id}`} className="text-primary hover:underline" data-confirmation-link="">
                      {t("Confirmation")}
                    </Link>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={t("No payments yet")} body={t("Receipts you send, and what was decided, are listed here. Only you can see them.")} />
        )}
      </Card>

      <p className="mt-4 text-sm text-ink-muted" data-premium-help="">
        {t.rich("A question about a payment? <a>Contact us</a>.", {
          a: (c) => (
            <Link key="contact" href="/contact" className="text-primary hover:underline">
              {c}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}
