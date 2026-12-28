"use client";

import { WifiOff } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { OFFLINE_EVENT, clearOffline, keptBooks, readQueue, readToday } from "@/lib/offline/store";

/** Profile & Settings: what this device holds for offline use, and a way to remove it. */
export function OfflineSection() {
  const t = useT();
  const [state, setState] = useState<{ at: string | null; challenges: number; waiting: number; books: number } | null>(null);
  const load = useCallback(async () => {
    const today = readToday();
    setState({ at: today?.at ?? null, challenges: today?.challenges.length ?? 0, waiting: readQueue().length, books: (await keptBooks()).length });
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    window.addEventListener(OFFLINE_EVENT, load);
    return () => window.removeEventListener(OFFLINE_EVENT, load);
  }, [load]);
  const empty = !state || (!state.at && !state.waiting && !state.books);

  return (
    <div className="flex items-start gap-3" data-offline-section>
      <WifiOff size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{t("Without a connection")}</p>
        <p className="mt-0.5 text-sm text-ink-muted">
          {t("With no connection, ASCEND opens on your running challenges as they last stood. You can log progress, which is sent when the connection is back, and read the books you kept. To keep a book, open it and tap the download button.")}
        </p>
        <p className="mt-2 text-sm text-ink-muted" data-offline-kept>
          {empty
            ? t("Nothing is kept on this device yet. Open Mission Control once with a connection.")
            : t("On this device now: {challenges} running challenges, {books} books, {waiting} entries waiting to be sent.", { challenges: state.challenges, books: state.books, waiting: state.waiting })}
        </p>
        <p className="mt-1 text-xs text-ink-faint">{t("It is removed when you sign out. Do not use this on a phone you share.")}</p>
        {empty ? null : (
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => {
              if (state.waiting && !window.confirm(t("Entries are still waiting to be sent. Removing them loses that progress. Remove anyway?"))) return;
              void clearOffline();
            }}
            data-offline-clear
          >
            {t("Remove what is kept on this device")}
          </Button>
        )}
      </div>
    </div>
  );
}
