"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { clearOffline, readQueue, writeQueue, writeToday, type OfflineChallenge } from "@/lib/offline/store";

type Result = { client_id: string | null; status: "saved" | "duplicate" | "refused" };

/**
 * Lives in the signed-in layout. Whatever was logged while the phone had no connection is
 * sent as soon as there is one, once. Anything another account left on this device is removed.
 */
export function OfflineSync({ userId }: { userId: string }) {
  const t = useT();
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const busy = useRef(false);

  const flush = useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    const mine = readQueue().filter((q) => q.user === userId);
    if (!mine.length) return;
    busy.current = true;
    try {
      const response = await fetch("/api/offline/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: mine.map((q) => ({ client_id: q.client_id, user_challenge_id: q.user_challenge_id, amount: q.amount, logged_on: q.logged_on })) }),
      });
      if (!response.ok) return; // Still waiting: they are tried again at the next visit.
      const { results } = (await response.json()) as { results: Result[] };
      const settled = new Set(results.map((r) => r.client_id));
      // Entries added while this was being sent stay in the queue.
      writeQueue(readQueue().filter((q) => !settled.has(q.client_id)));
      const saved = results.filter((r) => r.status !== "refused").length;
      const refused = results.length - saved;
      const parts = [
        saved ? t.n(saved, "What you logged offline was saved.", "The {n} entries you logged offline were saved.", { n: String(saved) }) : "",
        refused ? t.n(refused, "One entry could not be saved: its challenge is no longer running.", "{n} entries could not be saved: their challenges are no longer running.", { n: String(refused) }) : "",
      ].filter(Boolean);
      setNote(parts.join(" "));
      router.refresh();
    } catch {
      // No connection after all.
    } finally {
      busy.current = false;
    }
  }, [router, t, userId]);

  useEffect(() => {
    void clearOffline(userId).then(flush);
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [flush, userId]);

  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), 8000);
    return () => window.clearTimeout(timer);
  }, [note]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 lg:bottom-6" data-offline-sync={note ? "done" : "idle"}>
      {note ? <p className="pointer-events-auto max-w-md rounded-[10px] border border-line-strong bg-surface-2 px-4 py-3 text-sm text-ink shadow-lg">{note}</p> : null}
    </div>
  );
}

/** Mission Control leaves a copy of the running challenges on the phone, for the offline page. Renders nothing. */
export function OfflineSnapshot({ userId, name, challenges }: { userId: string; name: string; challenges: OfflineChallenge[] }) {
  const key = JSON.stringify(challenges);
  useEffect(() => {
    writeToday({ v: 1, user: userId, name, at: new Date().toISOString(), challenges: JSON.parse(key) as OfflineChallenge[] });
  }, [userId, name, key]);
  return null;
}
