"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";

/** Confirms an account deletion after the redirect to the landing page. */
export function DeletedNotice() {
  const t = useT();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deleted") !== "1")
      return;
    window.history.replaceState(null, "", window.location.pathname);
    const id = window.setTimeout(() => setShow(true), 0);
    return () => window.clearTimeout(id);
  }, []);
  if (!show) return null;
  return (
    <div
      role="status"
      className="relative border-b border-line bg-surface-2 px-5 py-3 text-center text-sm text-ink"
    >
      {t("Your account and everything in it has been deleted.")}
    </div>
  );
}
