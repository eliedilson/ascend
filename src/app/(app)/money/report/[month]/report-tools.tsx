"use client";

import { Check, Copy, Printer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

export function PrintButton() {
  const t = useT();
  return (
    <Button variant="secondary" size="sm" onClick={() => window.print()} data-money-print>
      <Printer size={15} aria-hidden /> {t("Print or save as PDF")}
    </Button>
  );
}

/** Copies the month in words, without a single amount, to paste as a challenge's reflection. */
export function CopySummary({ text }: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      data-money-copy
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          // No clipboard here: the text is on the page to be selected by hand.
        }
      }}
    >
      {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      <span role="status" aria-live="polite">
        {copied ? t("Copied") : t("Copy this summary")}
      </span>
    </Button>
  );
}
