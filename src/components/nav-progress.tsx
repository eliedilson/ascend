"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

/**
 * A thin line across the top of the page from the moment a menu item or a tab is pressed
 * until the new page is there, so a press is answered at once. It is not shown for links
 * that leave the app, open elsewhere, or point at the page already open.
 */
function Bar() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  const here = `${pathname}?${search}`;

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin) return;
      const from = `${window.location.pathname}?${new URLSearchParams(window.location.search).toString()}`;
      const next = `${to.pathname}?${to.searchParams.toString()}`;
      if (next !== from) setWaitingFor(from);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Never left running: a navigation that was cancelled or failed stops showing after a while.
  useEffect(() => {
    if (waitingFor === null) return;
    const timer = window.setTimeout(() => setWaitingFor(null), 12000);
    return () => window.clearTimeout(timer);
  }, [waitingFor]);

  // Shown only while the address is still the one the press was made on.
  if (waitingFor !== here) return null;
  return (
    <div className="nav-progress" role="progressbar" aria-label="Loading" data-nav-progress="">
      <span />
    </div>
  );
}

export function NavProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
