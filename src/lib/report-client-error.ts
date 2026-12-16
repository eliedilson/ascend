const sent = new Set<string>();

/** Sends one browser error to the server. At most five distinct problems per page load. */
export function reportClientError(error: unknown, digest?: string) {
  try {
    const e = error as { message?: unknown; stack?: unknown } | null;
    const message =
      typeof e?.message === "string" && e.message ? e.message : String(error);
    if (!message || sent.has(message) || sent.size >= 5) return;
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
