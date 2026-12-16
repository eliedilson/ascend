import "server-only";

/**
 * A small per-person limit on library requests, kept in this server's memory. It stops one
 * account from making the server hammer the free libraries; it is not a security boundary
 * (each server instance counts for itself).
 */
const hits = new Map<string, number[]>();

export function allowRequest(userId: string, kind: "search" | "book", max: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const key = `${kind}:${userId}`;
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5_000) for (const [k, times] of hits) if (!times.some((at) => now - at < windowMs)) hits.delete(k);
  return true;
}
