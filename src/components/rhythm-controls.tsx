"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { endBreak, pauseChallenge, resumeChallenge, startBreak, welcomeBack } from "@/app/(app)/rhythm/actions";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

type Outcome = { ok: true } | { ok: false; error: string };

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<Outcome>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) return setError(result.error);
      router.refresh();
    });
  return { pending, error, run };
}

const Problem = ({ text }: { text: string | null }) =>
  text ? (
    <p role="alert" className="mt-2 text-sm text-danger">
      {text}
    </p>
  ) : null;

/** Back after a week or more: one click moves every running date forward, or keeps them. */
export function WelcomeBackActions({ days }: { days: number }) {
  const { pending, error, run } = useRun();
  const t = useT();
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => run(() => welcomeBack(true))} data-welcome="move">
          {t("Move my dates forward {n} days", { n: Math.min(days, 90) })}
        </Button>
        <Button variant="secondary" disabled={pending} onClick={() => run(() => welcomeBack(false))} data-welcome="keep">
          {t("Keep my dates")}
        </Button>
      </div>
      <Problem text={error} />
    </div>
  );
}

export function EndBreakButton({ label }: { label?: string }) {
  const { pending, error, run } = useRun();
  const t = useT();
  return (
    <div>
      <Button variant="secondary" disabled={pending} onClick={() => run(endBreak)} data-break="end">
        {label ?? t("End my break")}
      </Button>
      <Problem text={error} />
    </div>
  );
}

const LENGTHS = [3, 7, 14, 30];

export function StartBreak() {
  const { pending, error, run } = useRun();
  const t = useT();
  const [days, setDays] = useState(7);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="break-days" className="sr-only">
          {t("Length of the break")}
        </label>
        <select
          id="break-days"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="h-10 rounded-[10px] border border-line bg-canvas px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {LENGTHS.map((n) => (
            <option key={n} value={n}>
              {t("{n} days", { n })}
            </option>
          ))}
        </select>
        <Button variant="secondary" disabled={pending} onClick={() => run(() => startBreak(days))} data-break="start">
          {t("Start a break")}
        </Button>
      </div>
      <Problem text={error} />
    </div>
  );
}

export function PauseToggle({ id, paused, size = "md" }: { id: string; paused: boolean; size?: "sm" | "md" }) {
  const { pending, error, run } = useRun();
  const t = useT();
  return (
    <div>
      <Button
        variant="secondary"
        size={size}
        disabled={pending}
        onClick={() => run(() => (paused ? resumeChallenge(id) : pauseChallenge(id)))}
        data-pause={paused ? "resume" : "pause"}
      >
        {paused ? t("Resume") : t("Pause this mission")}
      </Button>
      <Problem text={error} />
    </div>
  );
}
