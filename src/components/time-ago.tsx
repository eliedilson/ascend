"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/translate";

/** Pass `t` to get the label in the person's language. */
export function timeAgo(iso: string, t?: T): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (!t) {
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    if (minutes < 1440) return `${Math.round(minutes / 60)}h ago`;
    if (minutes < 10_080) return `${Math.round(minutes / 1440)}d ago`;
    return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  }
  if (minutes < 1) return t("just now");
  if (minutes < 60) return t("{n}m ago", { n: minutes });
  if (minutes < 1440) return t("{n}h ago", { n: Math.round(minutes / 60) });
  if (minutes < 10_080) return t("{n}d ago", { n: Math.round(minutes / 1440) });
  return new Date(iso).toLocaleDateString(t.intl, { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * "5m ago", kept current. The server and the browser render it a moment apart, so the
 * words can legitimately differ; the browser's first render keeps the server's text and
 * the label is then refreshed, instead of React treating the difference as an error.
 */
export function TimeAgo({ iso }: { iso: string }) {
  const t = useT();
  const [label, setLabel] = useState(() => timeAgo(iso, t));
  const ref = useRef<HTMLTimeElement>(null);
  useEffect(() => {
    const tick = () => {
      const next = timeAgo(iso, t);
      setLabel(next);
      // After the first render the page can still show the server's wording while React
      // already holds the newer one, so it would never repaint it. Write it directly.
      if (ref.current && ref.current.textContent !== next) ref.current.textContent = next;
    };
    const first = window.setTimeout(tick, 0);
    const every = window.setInterval(tick, 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [iso, t]);
  return (
    <time ref={ref} dateTime={iso} suppressHydrationWarning>
      {label}
    </time>
  );
}
