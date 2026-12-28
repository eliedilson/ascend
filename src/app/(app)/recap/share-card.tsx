"use client";

import { Download, Share2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

const never = () => () => undefined;

/**
 * The card for a status or a story. It is drawn only when asked for, so nobody pays for an
 * image they did not want. Points and the pillar are added only when the person ticks the box.
 */
export function ShareCard({ week, name }: { week: string; name: string }) {
  const t = useT();
  const [detail, setDetail] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canShare = useSyncExternalStore(never, () => typeof navigator.share === "function" && typeof navigator.canShare === "function", () => false);
  const src = `/recap/card?week=${week}${detail ? "&detail=1" : ""}`;
  const fileName = `ascend-${week}.png`;

  const share = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("card");
      const file = new File([await response.blob()], fileName, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: t("My week in ASCEND") });
      else setShown(true);
    } catch (e) {
      // Closing the share sheet is not an error.
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(t("The card could not be made. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-share-card>
      <label className="flex items-start gap-2.5 text-sm text-ink-muted">
        <input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" data-card-detail />
        <span>{t("Also show the XP I earned and the pillar that moved most")}</span>
      </label>
      <div className="mt-4 flex flex-wrap gap-2">
        {canShare ? (
          <Button onClick={share} disabled={busy} data-card-share>
            <Share2 size={15} aria-hidden /> {busy ? t("One moment…") : t("Share")}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={() => setShown(true)} data-card-show>
          {t("See the card")}
        </Button>
        <a href={src} download={fileName} className={buttonClass("secondary")} data-card-download>
          <Download size={15} aria-hidden /> {t("Download")}
        </a>
      </div>
      {error ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {shown ? (
        // Drawn by this app for this person on request: the image optimiser has nothing to add.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={t("{name}’s week in ASCEND, as a card to share", { name })} width={1080} height={1920} className="mt-4 h-auto w-full max-w-[260px] rounded-[14px]" data-card-image />
      ) : null}
    </div>
  );
}
