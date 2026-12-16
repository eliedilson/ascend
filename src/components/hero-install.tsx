"use client";

import { Check, Download } from "lucide-react";
import { useState } from "react";
import { IosSteps, PwaSetup, useInstall } from "@/components/pwa";
import { Button } from "@/components/ui/button";

const STORES = ["App Store", "Google Play"];

/**
 * "Download the app" for the landing page. ASCEND installs from the browser,
 * so the button uses the browser's own install offer where there is one and
 * shows the steps for this device where there is not.
 */
export function HeroInstall() {
  const { mode, install } = useInstall();
  const [help, setHelp] = useState(false);

  async function download() {
    if (mode === "prompt") {
      await install();
      return;
    }
    setHelp(true);
  }

  return (
    <div className="relative mt-6 flex flex-col items-center text-center" data-install-mode={mode ?? "loading"}>
      <PwaSetup />
      {mode === "installed" ? (
        <p className="inline-flex items-center gap-2 text-sm text-ink-muted">
          <Check size={16} aria-hidden /> ASCEND is installed on this device.
        </p>
      ) : (
        <>
          <Button variant="secondary" size="lg" onClick={() => void download()} aria-expanded={mode === "prompt" ? undefined : help}>
            <Download size={17} aria-hidden /> Download the app
          </Button>
          <p className="mt-3 max-w-[300px] text-xs leading-relaxed text-ink-faint" aria-live="polite">
            {help && mode === "ios" ? (
              <IosSteps />
            ) : help ? (
              "Open your browser’s menu and choose Install app or Add to Home screen."
            ) : (
              "Installs straight from your browser. No app store needed."
            )}
          </p>
        </>
      )}
      {/* Not in the stores yet, so these are labels, not links. */}
      <ul className="mt-5 flex flex-wrap justify-center gap-2.5" aria-label="App stores">
        {STORES.map((store) => (
          <li
            key={store}
            data-store={store}
            className="min-w-[132px] rounded-[10px] border border-line bg-surface px-4 py-2 text-left"
          >
            <span className="block text-[10px] uppercase tracking-[0.12em] text-ink-faint">Coming soon to</span>
            <span className="block text-sm font-medium text-ink-muted">{store}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
