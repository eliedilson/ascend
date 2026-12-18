const sent = new Set<string>();

/** Sends one browser error to the server. At most five distinct problems per page load. */
export function reportClientError(error: unknown, digest?: string) {
  try {
    const e = error as { message?: unknown; stack?: unknown } | null;
    const message =
      typeof e?.message === "string" && e.message ? e.message : String(error);
    if (!message || sent.has(message) || sent.size >= 5) return;
    // A new version went live while this page was open: its buttons point at code the server no longer has.
    // Loading the page again fetches the new version; answers already saved are kept. Once a minute at most, so it cannot loop.
    if (/Server Action .* was not found on the server|ChunkLoadError|Loading chunk \S+ failed|Failed to load chunk/i.test(message)) {
      const last = Number(window.sessionStorage.getItem("ascend_reloaded_at") ?? 0);
      if (Date.now() - last > 60_000) {
        window.sessionStorage.setItem("ascend_reloaded_at", String(Date.now()));
        window.location.reload();
        return;
      }
    }
    // Noise from browser extensions and cancelled navigations is not ours to fix.
    if (
      /^(Script error\.?|ResizeObserver loop|AbortError|Load failed|Failed to fetch|NetworkError)/i.test(
        message,
      )
    )
      return;
    sent.add(message);
    void fetch("/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: message.slice(0, 500),
        stack: typeof e?.stack === "string" ? e.stack.slice(0, 4000) : null,
        path: window.location.pathname.slice(0, 300),
        digest: digest?.slice(0, 100) ?? null,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Reporting must never break the page further.
  }
}
