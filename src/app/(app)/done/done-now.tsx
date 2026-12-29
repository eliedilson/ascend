"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { logProgress } from "@/app/(app)/challenges/actions";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";

export type DoneItem = { id: string; title: string; unit: string; suggested: number; progress: number; target: number };

// What was logged on this visit. Logging refreshes the page around this component, and the
// challenge is then no longer "next"; what was just done should stay on screen all the same.
let last: DoneItem | null = null;

/**
 * Was this page opened fresh from the installed app (its icon's shortcut)? Not from a link in
 * a browser, not by reloading, not by going back, and not by moving here from another screen.
 */
function openedFromShortcut(): boolean {
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return installed && !!nav && nav.type === "navigate" && new URL(nav.name).pathname === "/done";
}

/** Logs today's share of one challenge: by itself when opened from the app icon's shortcut, otherwise on one tap. */
export function DoneNow({ next, date, children }: { next: DoneItem | null; date: string; children: React.ReactNode }) {
  const t = useT();
  const [logged, setLogged] = useState<DoneItem | null>(() => last);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tried = useRef(false);

  const log = (item: DoneItem) =>
    start(async () => {
      setError(null);
      const result = await logProgress(item.id, { amount: item.suggested, note: "", logged_on: date });
      if (!result.ok) return setError(result.error);
      last = item;
      setLogged(item);
    });

  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    if (next && !last && openedFromShortcut()) log(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = logged ?? next;
  if (!shown) return <>{children}</>;
  const now = Math.min(shown.target, shown.progress + (logged ? shown.suggested : 0));
  const another = logged && next && next.id !== logged.id ? next : null;
  const label = (item: DoneItem) => t("Done today · {n} {unit}", { n: t.num(item.suggested), unit: item.unit });

  return (
    <div className="rounded-[14px] bg-surface-2/60 p-6 text-center" data-done-now={logged ? "logged" : "ready"}>
      <p className="text-sm text-ink-muted">{logged ? t("Logged for today") : t("Your next mission")}</p>
      <h1 className="mt-1 text-xl font-semibold leading-snug tracking-tight text-ink">{shown.title}</h1>
      <p className="mt-3 text-3xl font-semibold tabular-nums tracking-tight text-ink" data-done-progress>
        {t.num(now)}{" "}
        <span className="text-base font-normal text-ink-muted">
          / {t.num(shown.target)} {shown.unit}
        </span>
      </p>
      <div className="mx-auto mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${shown.target ? (now / shown.target) * 100 : 0}%` }} />
      </div>
      {error ? (
        <div className="mt-4 text-left">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <div className="mt-5 flex flex-col items-center gap-3">
        {logged ? (
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-ink" role="status">
            <Check size={16} aria-hidden /> {label(logged)}
          </p>
        ) : (
          <Button size="lg" className="w-full" disabled={pending} onClick={() => log(shown)} data-done-today={shown.suggested}>
            <Check size={16} aria-hidden />
            {pending ? t("Logging…") : label(shown)}
          </Button>
        )}
        {another ? (
          <Button variant="secondary" className="w-full" disabled={pending} onClick={() => log(another)} data-done-another>
            {pending ? t("Logging…") : `${another.title} · ${label(another)}`}
          </Button>
        ) : null}
        <Link href="/dashboard" className={logged && !another ? buttonClass("secondary", "md") : "text-sm text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink"}>
          {t("Open Mission Control")}
        </Link>
      </div>
    </div>
  );
}
