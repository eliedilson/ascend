"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";

/**
 * Counts up to a number once, when it appears. The final value is in the HTML from the
 * start, so it is correct without JavaScript, for screen readers, and with reduced motion.
 */
export function CountUp({ value, prefix = "", suffix = "", duration = 900 }: { value: number; prefix?: string; suffix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const intl = useT().intl;
  const final = `${prefix}${value.toLocaleString(intl)}${suffix}`;

  useEffect(() => {
    const el = ref.current;
    if (!el || value <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = `${prefix}${Math.round(value * eased).toLocaleString(intl)}${suffix}`;
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      el.textContent = `${prefix}${value.toLocaleString(intl)}${suffix}`;
    };
  }, [value, prefix, suffix, duration, intl]);

  return (
    <span aria-label={final}>
      <span ref={ref} aria-hidden data-count-up={value}>
        {final}
      </span>
    </span>
  );
}
