"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n/client";

/** A small icon button that copies one value (an email address, a phone number). */
export function CopyValue({ value, label }: { value: string; label: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // No clipboard here: the value is on the page to be read.
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? t("Copied") : label}
        title={copied ? t("Copied") : label}
        data-copy-value=""
        className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] text-ink-faint transition-colors hover:bg-surface-3 hover:text-ink"
      >
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? t("Copied") : ""}
      </span>
    </>
  );
}
