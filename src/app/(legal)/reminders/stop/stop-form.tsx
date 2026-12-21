"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { stopReminders } from "./actions";

/** One press, no sign-in. A button, not the link itself, so a mail scanner opening the link changes nothing. */
export function StopForm({ token }: { token: string }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [state, setState] = useState<"ask" | "done" | "failed">("ask");

  if (state === "done") {
    return (
      <p className="mt-6 rounded-[10px] bg-surface-2/60 px-4 py-3.5 text-base text-ink" role="status" data-reminders-stopped>
        {t("Done. We won’t email you about this again.")}
      </p>
    );
  }
  return (
    <div className="mt-6">
      <Button disabled={pending} data-stop-reminders onClick={() => start(async () => setState((await stopReminders(token)) ? "done" : "failed"))}>
        {t("Stop these reminders")}
      </Button>
      {state === "failed" ? (
        <p className="mt-4 text-sm text-ink-muted" role="alert" data-stop-failed>
          {t("This link is no longer valid. If the emails continue, write to us from the contact page.")}
        </p>
      ) : null}
    </div>
  );
}
