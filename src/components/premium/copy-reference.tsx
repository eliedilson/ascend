"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

/** The member's own payment reference, with a button that copies it. */
export function CopyReference({ reference }: { reference: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // No clipboard here: the reference is on the page to be typed.
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[10px] bg-surface-2/60 px-4 py-3">
      <span className="text-lg font-semibold tabular-nums tracking-wide text-ink" data-premium-reference="">
        {reference}
      </span>
      <Button variant="secondary" size="sm" className="max-sm:h-11" onClick={copy} data-premium-reference-copy="">
        {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        {copied ? t("Copied") : t("Copy")}
      </Button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? t("Copied") : ""}
      </span>
    </div>
  );
}
