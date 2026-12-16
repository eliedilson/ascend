"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLocale } from "@/lib/i18n/actions";
import { useT } from "@/lib/i18n/client";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/config";
import { cn } from "@/lib/cn";

/** Each language is named in its own language, so it can be found by someone who cannot read the current one. */
export function LanguageSwitch({ className }: { className?: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={t("Language")} className={cn("inline-flex items-center gap-1 text-sm", className)} data-language-switch>
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={t.locale === code}
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setLocale(code);
              router.refresh();
            })
          }
          className={cn(
            "rounded-[8px] px-2 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60",
            t.locale === code ? "bg-surface-2 text-ink" : "text-ink-muted hover:text-ink",
          )}
        >
          {LOCALE_NAMES[code]}
        </button>
      ))}
    </div>
  );
}
