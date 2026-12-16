"use client";

import { useSyncExternalStore } from "react";

// The coach chat owns the conversation list and its state. On wide screens it renders that list
// into this slot in the app sidebar (through a portal); on small screens it stays in the page.

const WIDE = "(min-width: 64rem)"; // Tailwind's lg breakpoint, where the sidebar is visible.

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

function setSlot(node: HTMLElement | null) {
  if (slot === node) return;
  slot = node;
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", notify);
  return () => {
    listeners.delete(notify);
    media.removeEventListener("change", notify);
  };
}

/** The sidebar element to render into, or null on small screens, on the server and during hydration. */
export function useCoachSidebarSlot() {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(WIDE).matches ? slot : null),
    () => null,
  );
}

export function CoachSidebarSlot() {
  return <div ref={setSlot} id="coach-sidebar-slot" data-coach-sidebar-slot className="flex min-h-0 flex-1 flex-col empty:hidden" />;
}
