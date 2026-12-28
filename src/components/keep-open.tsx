"use client";

import { useEffect } from "react";

const KEY = "ascend_more_open";

/** Remembers, on this device, whether "Everything else" on Mission Control was left open. Renders nothing. */
export function KeepOpen() {
  useEffect(() => {
    const details = document.querySelector<HTMLDetailsElement>("[data-more-progress]");
    if (!details) return;
    try {
      if (window.localStorage.getItem(KEY) === "1") details.open = true;
    } catch {}
    const onToggle = () => {
      try {
        window.localStorage.setItem(KEY, details.open ? "1" : "0");
      } catch {}
    };
    details.addEventListener("toggle", onToggle);
    return () => details.removeEventListener("toggle", onToggle);
  }, []);
  return null;
}
