"use client";

import { FileText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { cancelPayment, submitPayment } from "@/app/(app)/premium/actions";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Notice, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { formatMoney, PAYMENT_NOTE_MAX, RECEIPT_ACCEPT, RECEIPT_BUCKET, RECEIPT_MAX_BYTES, RECEIPT_TYPES, type PremiumPlan, type ReceiptType } from "@/lib/premium-limits";
import { createClient } from "@/lib/supabase/client";

function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type Waiting = { id: string; planName: string; sentOn: string };

/**
 * Choosing a plan and sending the receipt. The file goes from this device straight to the
 * member's own private folder; the server then records the payment. While a receipt is
 * waiting for review, this shows that instead, with a way to take it back.
 */
export function PremiumForm({ plans, reference, whatsapp, waiting }: { plans: PremiumPlan[]; reference: string; whatsapp: string | null; waiting: Waiting | null }) {
  const t = useT();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSent, setJustSent] = useState(false);
  const [withdrawing, startWithdraw] = useTransition();

  const months = (n: number) => t.n(n, "{n} month", "{n} months");

  const choose = (picked: File | undefined) => {
    if (!picked) return;
    setError(null);
    if (!(picked.type in RECEIPT_TYPES)) return setError(t("Choose a photo (JPG, PNG or WebP) or a PDF of the receipt."));
    if (picked.size > RECEIPT_MAX_BYTES) return setError(t("That file is larger than 5 MB. Choose a smaller one."));
    if (picked.size === 0) return setError(t("That file is empty. Choose another one."));
    setFile(picked);
  };

  const send = async () => {
    const plan = plans.find((p) => p.id === planId);
    if (!plan || !file || sending) return;
    setError(null);
    setSending(true);
    const failed = t("Your receipt could not be sent. Check your connection and try again.");
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return setError(t("Your session has expired. Sign in again."));
      const id = newId();
      const ext = RECEIPT_TYPES[file.type as ReceiptType];
      const path = `${auth.user.id}/${id}/receipt.${ext}`;
      const storage = supabase.storage.from(RECEIPT_BUCKET);
      const sent = await storage.upload(path, await file.arrayBuffer(), { contentType: file.type });
      if (sent.error) return setError(failed);
      const result = await submitPayment({ id, planId: plan.id, ext, note: note.trim() }).catch(() => null);
      if (!result) {
        // The server did not answer: the file is not left behind.
        await storage.remove([path]).catch(() => undefined);
        return setError(failed);
      }
      if (!result.ok) return setError(result.error);
      setFile(null);
      setNote("");
      setJustSent(true);
      router.refresh();
    } catch {
      setError(failed);
    } finally {
      setSending(false);
    }
  };

  const withdraw = (id: string) =>
    startWithdraw(async () => {
      setError(null);
      const result = await cancelPayment(id).catch(() => ({ ok: false as const, error: t("Your receipt could not be withdrawn. Try again.") }));
      if (!result.ok) return setError(result.error);
      setJustSent(false);
      router.refresh();
    });

  if (waiting) {
    const text = t("Hello. I sent a payment receipt on ASCEND. Reference {reference}, plan {plan}.", { reference, plan: waiting.planName });
    return (
      <div data-premium-sent="" className="space-y-4">
        {error ? (
          <div data-premium-error="">
            <Notice>{error}</Notice>
          </div>
        ) : null}
        <div className="rounded-[10px] bg-surface-2/60 px-4 py-3.5">
          <p className="text-sm font-medium text-ink">{justSent ? t("Your receipt was sent.") : t("Your receipt is waiting for review.")}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            {t("Plan {plan}, sent on {date}. A person checks each receipt; you get a notification as soon as it is done.", { plan: waiting.planName, date: t.date(waiting.sentOn) })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {whatsapp ? (
            <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" data-premium-whatsapp="" className={buttonClass("secondary", "md")}>
              {t("Tell us on WhatsApp")}
            </a>
          ) : null}
          <Button variant="ghost" disabled={withdrawing} data-premium-withdraw="" onClick={() => withdraw(waiting.id)}>
            {withdrawing ? t("Withdrawing…") : t("Withdraw the receipt")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      data-premium-form=""
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {error ? (
        <div data-premium-error="">
          <Notice>{error}</Notice>
        </div>
      ) : null}

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">{t("The plan you paid for")}</legend>
        <ul className="grid gap-2 sm:grid-cols-2">
          {plans.map((plan) => (
            <li key={plan.id}>
              <label
                data-premium-plan={plan.id}
                className={cn(
                  "flex h-full cursor-pointer items-start gap-3 rounded-[10px] border px-3.5 py-3 transition-colors",
                  planId === plan.id ? "border-primary bg-primary-soft" : "border-line hover:border-line-strong",
                )}
              >
                <input type="radio" name="plan" value={plan.id} checked={planId === plan.id} disabled={sending} onChange={() => setPlanId(plan.id)} className="mt-1 accent-[var(--primary)]" />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-ink">{plan.name}</span>
                  <span className="mt-0.5 block text-sm tabular-nums text-ink-muted">
                    {months(plan.months)} · {formatMoney(plan.price, plan.currency, t.intl)}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div>
        <p className="mb-2 text-sm font-medium text-ink">{t("The receipt")}</p>
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            if (!sending) choose(event.dataTransfer.files?.[0]);
          }}
          data-receipt-drop=""
          className={cn("rounded-[10px] border border-dashed px-4 py-6 text-center transition-colors", over ? "border-primary bg-surface-2" : "border-line-strong")}
        >
          {file ? (
            <p className="flex items-center justify-center gap-2 text-sm text-ink" data-receipt-chosen="">
              <FileText size={16} className="shrink-0 text-ink-muted" aria-hidden />
              <span className="min-w-0 truncate">{file.name}</span>
            </p>
          ) : (
            <p className="text-sm font-medium text-ink">{t("Drop the receipt here, or choose a file")}</p>
          )}
          <p className="mx-auto mt-1 max-w-xs text-sm text-ink-muted">{t("A photo or a PDF, up to 5 MB.")}</p>
          <Button variant="secondary" className="mt-4" disabled={sending} onClick={() => input.current?.click()}>
            {file ? t("Choose another file") : t("Choose a file")}
          </Button>
          <input
            ref={input}
            type="file"
            accept={RECEIPT_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-label={t("Choose a file")}
            data-premium-receipt=""
            disabled={sending}
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = "";
              choose(picked);
            }}
          />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-faint">{t("Only you and ASCEND’s admins can see your receipt. It is used to confirm the payment and for nothing else.")}</p>
      </div>

      <Field label={t("Note (optional)")} htmlFor="premium-note" hint={`${note.length}/${PAYMENT_NOTE_MAX}`}>
        <Textarea id="premium-note" data-premium-note="" value={note} maxLength={PAYMENT_NOTE_MAX} disabled={sending} onChange={(event) => setNote(event.target.value)} className="min-h-20!" />
      </Field>

      <Button type="submit" disabled={sending || !file || !planId} data-premium-send="">
        {sending ? t("Sending…") : t("Send receipt")}
      </Button>
      <p className="sr-only" role="status" aria-live="polite">
        {sending ? t("Sending…") : ""}
      </p>
    </form>
  );
}
