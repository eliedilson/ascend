"use client";

import { Check, Download } from "lucide-react";
import { useState } from "react";
import { IosSteps, useInstall } from "@/components/pwa";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";

const STORES = ["App Store", "Google Play"];

/**
 * "Download the app" for the landing page. ASCEND installs from the browser,
 * so the button uses the browser's own install offer where there is one and
 * shows the steps for this device where there is not.
 *
 * `row` lays it out left-aligned on one line (beside the hero text on wide
 * screens); `stack` centres it (under the phone on narrow ones).
 */
export function HeroInstall({ layout, className }: { layout: "row" | "stack"; className?: string }) {
  const t = useT();
  const { mode, install } = useInstall();
  const [help, setHelp] = useState(false);
  const row = layout === "row";

  async function download() {
    if (mode === "prompt") {
      await install();
      return;
    }
    setHelp(true);
  }

  return (
    <div className={cn(row ? "text-left" : "text-center", className)} data-install-mode={mode ?? "loading"} data-install-layout={layout}>
      <div className={cn("flex flex-wrap items-center gap-2.5", row ? "justify-start" : "flex-col justify-center gap-4")}>
        {mode === "installed" ? (
          <p className="inline-flex h-12 items-center gap-2 text-sm text-ink-muted">
            <Check size={16} aria-hidden /> {t("ASCEND is installed on this device.")}
          </p>
        ) : (
          <Button variant="secondary" size="lg" onClick={() => void download()} aria-expanded={mode === "prompt" ? undefined : help}>
            <Download size={17} aria-hidden /> {t("Download the app")}
          </Button>
        )}
        {/* Not in the stores yet, so these are labels, not links. */}
        <ul className="flex flex-wrap justify-center gap-2.5" aria-label={t("App stores")}>
          {STORES.map((store) => (
            <li key={store} data-store={store} className="flex h-12 min-w-[132px] flex-col justify-center rounded-[10px] border border-line bg-surface px-4 text-left">
              <span className="block text-[10px] uppercase leading-tight tracking-[0.12em] text-ink-faint">{t("Coming soon to")}</span>
              <span className="block text-sm font-medium leading-tight text-ink-muted">{store}</span>
            </li>
          ))}
        </ul>
      </div>
      {mode === "installed" ? null : (
        <p className={cn("mt-3 text-xs leading-relaxed text-ink-faint", row ? "max-w-md" : "mx-auto max-w-[300px]")} aria-live="polite">
          {help && mode === "ios" ? (
            <IosSteps />
          ) : help ? (
            t("Open your browser’s menu and choose Install app or Add to Home screen.")
          ) : (
            t("Installs straight from your browser. No app store needed.")
          )}
        </p>
      )}
    </div>
  );
}
