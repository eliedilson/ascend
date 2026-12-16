"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Asks the server to import from connected apps when that has not happened for a few hours. Shows nothing. */
export function AutoSync() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    fetch("/api/integrations/sync", { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { outcomes?: { logged?: number }[] } | null) => {
        if (!cancelled && body?.outcomes?.some((o) => (o.logged ?? 0) > 0)) router.refresh();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [router]);
  return null;
}
