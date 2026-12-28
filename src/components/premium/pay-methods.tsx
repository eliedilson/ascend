"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { PAY_KIND_LABELS, PAY_NUMBER_LABELS, formatPayNumber, type PayMethod } from "@/lib/premium-limits";

/** The ways to pay, each with a number that can be copied straight into the banking app. */
export function PayMethods({ methods }: { methods: PayMethod[] }) {
  const t = useT();
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (m: PayMethod) => {
    try {
      // Copied without the spaces it is shown with: that is how banking apps want it.
      await navigator.clipboard.writeText(m.number);
      setCopied(m.id);
      window.setTimeout(() => setCopied((c) => (c === m.id ? null : c)), 1500);
    } catch {
      // No clipboard here: the number is on the page to be typed.
    }
  };
  return (
    <ul className="space-y-2" data-pay-methods>
      {methods.map((m) => (
        <li key={m.id} className="rounded-[10px] bg-surface-2/60 px-4 py-3" data-pay-method={m.kind}>
          <p className="text-sm font-medium text-ink">
            {/* A brand or a bank's own name stays as it is; "Bank transfer" and "Another way" are ours to translate. */}
            {m.kind === "other" ? m.label : t(PAY_KIND_LABELS[m.kind])}
            {m.kind !== "other" && m.label ? <span className="font-normal text-ink-muted"> · {m.label}</span> : null}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="min-w-0">
              <p className="text-xs text-ink-faint">{t(PAY_NUMBER_LABELS[m.kind])}</p>
              <p className="break-all font-mono text-base font-semibold tabular-nums text-ink" data-pay-number>
                {formatPayNumber(m.kind, m.number)}
              </p>
            </div>
            <Button variant="secondary" size="sm" className="max-sm:h-11" onClick={() => copy(m)} data-pay-copy>
              {copied === m.id ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
              {copied === m.id ? t("Copied") : t("Copy")}
            </Button>
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            <span className="text-ink-faint">{t("In the name of")}</span> <span className="text-ink" data-pay-holder>{m.holder}</span>
          </p>
          {m.note ? <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-muted">{m.note}</p> : null}
        </li>
      ))}
      <li className="sr-only" role="status" aria-live="polite">
        {copied ? t("Copied") : ""}
      </li>
    </ul>
  );
}
