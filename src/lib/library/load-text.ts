import type { LibraryBookResponse, LibraryText } from "./types";

/**
 * A book's text, asked for once per visit. The shelf starts the request when a book is
 * picked, and the reader picks up the same request after the fall, so the animation
 * covers the wait instead of adding to it.
 */
const requests = new Map<string, Promise<LibraryText>>();

export function loadBookText(bookId: string): Promise<LibraryText> {
  const known = requests.get(bookId);
  if (known) return known;
  const request = (async () => {
    const response = await fetch(`/api/library/book?id=${encodeURIComponent(bookId)}`, { headers: { Accept: "application/json" } });
    const body = (await response.json().catch(() => null)) as LibraryBookResponse | null;
    if (!response.ok || !body || "error" in body) throw new Error(body && "error" in body ? body.error : "");
    if (!Array.isArray(body.chapters) || !body.chapters.length) throw new Error("");
    return body;
  })();
  requests.set(bookId, request);
  // A failed request is forgotten, so "Try again" really asks again.
  request.catch(() => requests.delete(bookId));
  return request;
}

export function forgetBookText(bookId: string) {
  requests.delete(bookId);
}

/** Books picked from a shelf, so the reader can draw the closed cover before the text arrives. */
const picked = new Map<string, import("./types").LibraryBook>();

export function rememberBook(book: import("./types").LibraryBook) {
  picked.set(book.id, book);
}

export function knownBook(bookId: string) {
  return picked.get(bookId) ?? null;
}
