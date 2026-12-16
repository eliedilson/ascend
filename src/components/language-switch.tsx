"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLocale } from "@/lib/i18n/actions";
import { useT } from "@/lib/i18n/client";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/config";
import { cn } from "@/lib/cn";

/**
 * Each language is named in its own language, so it can be found by someone
 * who cannot read the current one. `compact` shows the two-letter codes, for
 * a page header where space is short; the full name is still read aloud.
 */
export function LanguageSwitch({ className, compact }: { className?: string; compact?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={t("Language")} className={cn("inline-flex items-center text-sm", compact ? "gap-0.5" : "gap-1", className)} {...(compact ? { "data-language-switch-compact": "" } : { "data-language-switch": "" })}>
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-label={compact ? LOCALE_NAMES[code] : undefined}
          title={compact ? LOCALE_NAMES[code] : undefined}
          aria-pressed={t.locale === code}
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setLocale(code);
              router.refresh();
            })
          }
          className={cn(
            "rounded-[8px] py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60",
            compact ? "px-1.5 text-xs font-medium tracking-wide" : "px-2",
            t.locale === code ? "bg-surface-2 text-ink" : "text-ink-muted hover:text-ink",
          )}
        >
          {compact ? code.toUpperCase() : LOCALE_NAMES[code]}
        </button>
      ))}
    </div>
  );
}
