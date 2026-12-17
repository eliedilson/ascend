"use client";

import { Download, Share, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// The browser offers installation once, early. Keep the offer so any screen can use it later.
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

type Mode = "installed" | "prompt" | "ios" | "manual";
function mode(): Mode {
  if (isStandalone()) return "installed";
  if (offer) return "prompt";
  return isIos() ? "ios" : "manual";
}

/** `null` on the server and during the first render, so both agree. */
export function useInstall(): { mode: Mode | null; install: () => Promise<boolean> } {
  const current = useSyncExternalStore<Mode | null>(subscribe, mode, () => null);
  return {
    mode: current,
    install: async () => {
      if (!offer) return false;
      await offer.prompt();
      const { outcome } = await offer.userChoice;
      offer = null;
      emit();
      return outcome === "accepted";
    },
  };
}

/** Registers the service worker and listens for the browser's install offer. Renders nothing. */
export function PwaSetup() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    const onOffer = (e: Event) => {
      e.preventDefault();
      offer = e as InstallEvent;
      emit();
    };
    const onInstalled = () => {
      offer = null;
      emit();
    };
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    const media = window.matchMedia("(display-mode: standalone)");
    media.addEventListener("change", emit);
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
      media.removeEventListener("change", emit);
    };
  }, []);
  return null;
}

export function IosSteps() {
  const t = useT();
  return (
    <span>
      {t.rich("In Safari, tap <share></share>, then <b>Add to Home Screen</b>.", {
        share: () => <Share key="share" size={14} className="mx-0.5 inline align-[-2px]" aria-label={t("Share")} />,
        b: (c) => (
          <span key="b" className="font-medium text-ink">
            {c}
          </span>
        ),
      })}
    </span>
  );
}

const DISMISSED = "ascend-install-dismissed";

/** A one-line invitation on phones, until the app is installed or the person closes it. */
export function InstallBanner() {
  const t = useT();
  const { mode, install } = useInstall();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    // Reading storage after mount keeps the server and first client render identical.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed(localStorage.getItem(DISMISSED) === "1");
  }, []);
  if (dismissed || (mode !== "prompt" && mode !== "ios")) return null;
  const close = () => {
    localStorage.setItem(DISMISSED, "1");
    setDismissed(true);
  };
  return (
    <div role="region" data-install-banner aria-label={t("Install ASCEND")} className="mb-5 flex items-center gap-3 rounded-[14px] border border-line bg-surface p-3 pl-4 lg:hidden">
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-ink">{t("Put ASCEND on your home screen")}</p>
        <p className="text-ink-muted">{mode === "ios" ? <IosSteps /> : t("Opens full screen, like an app.")}</p>
      </div>
      {mode === "prompt" ? (
        <Button size="sm" onClick={() => void install()}>
          <Download size={15} aria-hidden /> {t("Install")}
        </Button>
      ) : null}
      <button type="button" aria-label={t("Not now")} onClick={close} className="grid size-9 shrink-0 place-items-center rounded-[8px] text-ink-muted hover:bg-surface-2 hover:text-ink">
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}
