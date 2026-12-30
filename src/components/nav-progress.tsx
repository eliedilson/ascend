"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * A thin line across the top of the page from the moment a menu item or a tab is pressed
 * until the new page is there, so a press is answered at once. It is not shown for links
 * that leave the app, open elsewhere, or point at the page already open.
 */
function Bar({ under }: { under: boolean }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  const here = `${pathname}?${search}`;

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin) return;
      const from = `${window.location.pathname}?${new URLSearchParams(window.location.search).toString()}`;
      const next = `${to.pathname}?${to.searchParams.toString()}`;
      if (next !== from) setWaitingFor(from);
    };
    // Heard on the way down: the app's own links take the press over before it would reach us on the way up.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Never left running: a navigation that was cancelled or failed stops showing after a while.
  useEffect(() => {
    if (waitingFor === null) return;
    const timer = window.setTimeout(() => setWaitingFor(null), 12000);
    return () => window.clearTimeout(timer);
  }, [waitingFor]);

  // Shown only while the address is still the one the press was made on.
  if (waitingFor !== here) return null;
  return <Line under={under} />;
}

function Line({ under }: { under: boolean }) {
  return (
    <div className={under ? "nav-progress nav-progress-under" : "nav-progress nav-progress-top"} role="progressbar" aria-label="Loading" data-nav-progress={under ? "under" : ""}>
      <span />
    </div>
  );
}

/**
 * The same line for the moment a page's placeholder is on screen: the address has already
 * changed, so the bar above has stopped, but the page itself is still on its way.
 */
export function LoadingLine() {
  const [bar, setBar] = useState<Element | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setBar(document.querySelector("header[data-app-chrome]")));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <>
      <Line under={false} />
      {bar ? createPortal(<Line under />, bar) : null}
    </>
  );
}

/** `under` draws it along the bottom edge of the bar it is placed in (the phone's top bar) instead of the top of the window. */
export function NavProgress({ under = false }: { under?: boolean }) {
  return (
    <Suspense fallback={null}>
      <Bar under={under} />
    </Suspense>
  );
}
