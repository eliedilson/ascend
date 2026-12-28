import { Check, X } from "lucide-react";
import Link from "next/link";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { PAYMENT_STATUSES, getAdminPayments, getPayMethods, getPremiumSettings, shortDate, type AdminPaymentStatus } from "@/lib/admin-data";
import { cn } from "@/lib/cn";
import { confirmationNumber, formatMoney } from "@/lib/premium-limits";
import { telegramConfigured, whatsappConfigured } from "@/lib/whatsapp";
import { ManualPremium } from "./manual-premium";
import { PaymentActions } from "./payment-actions";
import { PlansManager } from "./plans-manager";
import { PayMethodsManager } from "./pay-methods-manager";
import { PremiumSettingsForm } from "./settings-form";

const STATUS_TABS: Record<AdminPaymentStatus, string> = { pending: "To review", approved: "Approved", rejected: "Rejected", voided: "Voided" };
const EMPTY: Record<AdminPaymentStatus, [string, string]> = {
  pending: ["No receipts to review", "When a member sends a receipt it appears here, oldest first."],
  approved: ["No approved payments yet", "Payments you approve are listed here, each with its confirmation."],
  rejected: ["No rejected receipts", "Receipts you reject are listed here with the reason you gave."],
  voided: ["No voided payments", "Approvals you take back are listed here with the reason."],
};
const isImage = (path: string) => /\.(jpg|png|webp)$/.test(path);

export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const asked = (await searchParams).status;
  const status = PAYMENT_STATUSES.find((s) => s === asked) ?? "pending";
  const [payments, settings, pay] = await Promise.all([getAdminPayments(status), getPremiumSettings(), getPayMethods()]);
  const transport = whatsappConfigured();
  const telegram = telegramConfigured();

  if (!payments || !settings) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Payments</h1>
        <Notice tone="info">
          Premium is not set up in this database yet. Run the file 20270111000001_premium.sql in the Supabase SQL editor, then reload this page. Until then nothing is locked for anyone. See{" "}
          <Link href="/admin/launch" className="text-primary hover:underline">
            Launch check
          </Link>
          .
        </Notice>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-admin-payments="">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Payments</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          Members pay outside ASCEND and send the receipt here. Check each one against your account, then approve or reject it. Receipts and amounts are visible to the member and to admins only.
        </p>
        <p className="mt-2 text-sm text-ink-muted" data-premium-enabled={settings.enabled ? "on" : "off"}>
          Subscriptions are <span className="font-medium text-ink">{settings.enabled ? "on" : "off"}</span>
          {settings.enabled ? "." : ": nothing is locked for anyone, and members cannot send receipts."}
        </p>
      </div>

      <section aria-label="Payments" className="space-y-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Payment status">
          {PAYMENT_STATUSES.map((s) => (
            <Link
              key={s}
              href={s === "pending" ? "/admin/payments" : `/admin/payments?status=${s}`}
              role="tab"
              aria-selected={status === s}
              data-payments-filter={s}
              className={cn("rounded-[8px] border px-3.5 py-1.5 text-sm font-medium", status === s ? "border-primary bg-primary-soft text-ink" : "border-line text-ink-muted hover:text-ink")}
            >
              {STATUS_TABS[s]}
            </Link>
          ))}
        </div>

        {payments.length === 0 ? (
          <EmptyState title={EMPTY[status][0]} body={EMPTY[status][1]} />
        ) : (
          <ul className="space-y-3" data-payments={status}>
            {payments.map((p) => (
              <li key={p.id} className="rounded-[14px] border border-line bg-surface p-4 sm:p-5" data-payment={p.id} data-status={p.status}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="min-w-0 break-words text-sm text-ink">
                    <Link href={`/admin/users/${p.user_id}`} className="font-medium hover:underline">
                      {p.display_name ?? p.username ?? "A former member"}
                    </Link>
                    {p.username ? <span className="text-ink-muted"> @{p.username}</span> : null}
                  </p>
                  <p className="shrink-0 text-xs text-ink-faint">Sent {shortDate(p.created_at)}</p>
                </div>

                <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  {[
                    ["Plan", `${p.plan_name} · ${p.months} ${p.months === 1 ? "month" : "months"}`],
                    ["Amount", formatMoney(p.amount, p.currency, "en-GB")],
                    ["Reference", p.reference],
                    ["Premium now", p.premium_now ? `until ${shortDate(p.until)}` : "none"],
                    ...(p.status === "approved" || p.status === "voided"
                      ? [
                          ["Period", p.period_start && p.period_end ? `${shortDate(p.period_start)} to ${shortDate(p.period_end)}` : "—"],
                          ["Number", confirmationNumber(p.number, p.decided_at)],
                        ]
                      : []),
                    ...(p.status !== "pending" ? [["Decided", `${shortDate(p.decided_at)}${p.decided_by_name ? ` by ${p.decided_by_name}` : ""}`]] : []),
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-3 sm:block">
                      <dt className="text-ink-faint">{label}</dt>
                      <dd className="min-w-0 break-words text-right tabular-nums text-ink sm:text-left">{value}</dd>
                    </div>
                  ))}
                </dl>

                {p.note ? (
                  <p className="mt-3 whitespace-pre-wrap break-words rounded-[10px] bg-surface-2/60 px-3.5 py-2.5 text-sm text-ink-muted" data-payment-note="">
                    <span className="text-ink-faint">Member&rsquo;s note: </span>
                    {p.note}
                  </p>
                ) : null}
                {p.reason ? (
                  <p className="mt-3 whitespace-pre-wrap break-words text-sm text-ink-muted">
                    <span className="text-ink-faint">Reason given: </span>
                    {p.reason}
                  </p>
                ) : null}

                <div className="mt-4" data-receipt="">
                  {!p.receipt_url ? (
                    <p className="text-sm text-ink-muted">The receipt could not be opened. Reload the page; if it stays like this, the file is no longer in storage.</p>
                  ) : isImage(p.receipt_path) ? (
                    <div>
                      <a href={p.receipt_url} target="_blank" rel="noopener noreferrer" className="block w-fit">
                        {/* eslint-disable-next-line @next/next/no-img-element -- a private file behind a link that expires */}
                        <img src={p.receipt_url} alt={`Receipt from ${p.display_name ?? p.username ?? "the member"}`} data-receipt-image="" className="max-h-80 w-auto max-w-full rounded-[10px] border border-line" />
                      </a>
                      <a href={p.receipt_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-primary hover:underline">
                        Open full size
                      </a>
                    </div>
                  ) : (
                    <a href={p.receipt_url} target="_blank" rel="noopener noreferrer" data-receipt-link="" className="text-sm font-medium text-primary hover:underline">
                      Open the receipt
                    </a>
                  )}
                </div>

                {p.status === "approved" ? (
                  <p className="mt-4 text-sm">
                    <Link href={`/premium/confirmation/${p.id}`} className="text-primary hover:underline" data-confirmation-link="">
                      Confirmation document
                    </Link>
                  </p>
                ) : null}
                {p.status === "pending" || p.status === "approved" ? <PaymentActions id={p.id} status={p.status} months={p.months} /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader eyebrow="One member" title="Premium by hand" />
          <ManualPremium />
        </Card>

        <Card data-premium-plans="">
          <CardHeader eyebrow="What members can choose" title="Plans" />
          <PlansManager plans={settings.plans} />
        </Card>

        <Card data-premium-pay-methods="">
          <CardHeader eyebrow="Where members send the money" title="Ways to pay" />
          <PayMethodsManager methods={pay.methods} ready={pay.ready} />
        </Card>
      </div>

      <Card>
        <CardHeader eyebrow="For everyone" title="Settings" />
        <PremiumSettingsForm enabled={settings.enabled} instructions={settings.instructions ?? ""} whatsapp={settings.whatsapp ?? ""} />

        <div className="mt-6 border-t border-line pt-5" data-whatsapp-configured={transport ?? "none"}>
          <h3 className="text-sm font-medium text-ink">WhatsApp messages to you</h3>
          <p className="mt-2 flex gap-3 text-sm">
            <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${transport ? "bg-success/15 text-success" : "bg-surface-3 text-ink-faint"}`}>
              {transport ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}
            </span>
            <span className="text-ink-muted">
              <span className="block text-ink">
                {transport === "cloud"
                  ? "Set up on this server, through the WhatsApp Cloud API."
                  : transport === "callmebot"
                    ? "Set up on this server, through CallMeBot."
                    : "Not set up on this server. New receipts still appear here and in your notifications."}
              </span>
              To set it up, add WHATSAPP_ADMIN_TO (your number, digits only) and either CALLMEBOT_API_KEY, or WHATSAPP_TOKEN, WHATSAPP_PHONE_ID and WHATSAPP_TEMPLATE, to the hosting settings and redeploy. The message carries the member&rsquo;s reference
              and the plan&rsquo;s name, never a name, an amount or the receipt.
            </span>
          </p>
        </div>

        <div className="mt-5 border-t border-line pt-5" data-telegram-configured={telegram ? "yes" : "no"}>
          <h3 className="text-sm font-medium text-ink">Telegram messages to you</h3>
          <p className="mt-2 flex gap-3 text-sm">
            <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${telegram ? "bg-success/15 text-success" : "bg-surface-3 text-ink-faint"}`}>
              {telegram ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}
            </span>
            <span className="text-ink-muted">
              <span className="block text-ink">{telegram ? "Set up on this server." : "Not set up on this server."}</span>
              To set it up, create a bot with @BotFather in Telegram, send your bot any message, then add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to the hosting settings and redeploy. The message is the same short one: the member&rsquo;s reference and
              the plan&rsquo;s name.
            </span>
          </p>
        </div>
      </Card>
    </div>
  );
}
