"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { logProgress } from "@/app/(app)/challenges/actions";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";

type Props = { id: string; title: string; unit: string; suggested: number; progress: number; target: number; date: string };

const FLAG = "ascend_done_shortcut";

/** Was the page opened from the installed app (its icon or a shortcut on it), not from a link in a browser? */
function fromInstalledApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** Logs today's share of one challenge: by itself when opened from the app icon's shortcut, otherwise on one tap. */
export function DoneNow({ id, title, unit, suggested, progress, target, date }: Props) {
  const t = useT();
  const [state, setState] = useState<"ready" | "logged">("ready");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tried = useRef(false);

  const log = () =>
    start(async () => {
      setError(null);
      const result = await logProgress(id, { amount: suggested, note: "", logged_on: date });
      if (!result.ok) return setError(result.error);
      setState("logged");
    });

  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    // Once per day and per opening of the app: going back to this page does not log a second time.
    if (!fromInstalledApp() || sessionStorage.getItem(FLAG) === date) return;
    sessionStorage.setItem(FLAG, date);
    log();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const now = Math.min(target, progress + (state === "logged" ? suggested : 0));
  return (
    <div className="rounded-[14px] bg-surface-2/60 p-6 text-center" data-done-now={state}>
      <p className="text-sm text-ink-muted">{state === "logged" ? t("Logged for today") : t("Your next mission")}</p>
      <h1 className="mt-1 text-xl font-semibold leading-snug tracking-tight text-ink">{title}</h1>
      <p className="mt-3 text-3xl font-semibold tabular-nums tracking-tight text-ink" data-done-progress>
        {t.num(now)} <span className="text-base font-normal text-ink-muted">/ {t.num(target)} {unit}</span>
      </p>
      <div className="mx-auto mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${target ? (now / target) * 100 : 0}%` }} />
      </div>
      {error ? (
        <div className="mt-4 text-left">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <div className="mt-5 flex flex-col items-center gap-3">
        {state === "logged" ? (
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-ink" role="status">
            <Check size={16} aria-hidden /> {t("Done today · {n} {unit}", { n: t.num(suggested), unit })}
          </p>
        ) : (
          <Button size="lg" className="w-full" disabled={pending} onClick={log} data-done-today={suggested}>
            <Check size={16} aria-hidden />
            {pending ? t("Logging…") : t("Done today · {n} {unit}", { n: t.num(suggested), unit })}
          </Button>
        )}
        <Link href="/dashboard" className={state === "logged" ? buttonClass("secondary", "md") : "text-sm text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink"}>
          {t("Open Mission Control")}
        </Link>
      </div>
    </div>
  );
}
