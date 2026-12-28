import { keptBook } from "@/lib/offline/store";
import { readStoredText } from "./stored-text";
import { isUploadId, type LibraryBookResponse, type LibraryText, type LibraryUploadResponse } from "./types";

/**
 * A book's text, asked for once per visit. The shelf starts the request when a book is
 * picked, and the reader picks up the same request after the fall, so the animation
 * covers the wait instead of adding to it.
 */
const requests = new Map<string, Promise<LibraryText>>();

/**
 * A person's own book: the server says where its stored text is (a short-lived address in
 * their private folder) and the text is fetched from there. It is plain text in JSON, and
 * it is checked again here: nothing but strings ever reaches the reader.
 */
async function loadOwnBook(bookId: string): Promise<LibraryText> {
  const response = await fetch(`/api/library/book?id=${encodeURIComponent(bookId)}`, { headers: { Accept: "application/json" }, cache: "no-store" });
  const body = (await response.json().catch(() => null)) as LibraryUploadResponse | null;
  if (!response.ok || !body || "error" in body) throw new Error(body && "error" in body ? body.error : "");
  if (typeof body.textUrl !== "string" || !body.book) throw new Error("");
  const stored = await fetch(body.textUrl, { cache: "no-store", credentials: "omit" });
  if (!stored.ok) throw new Error("");
  const text = readStoredText(await stored.json().catch(() => null));
  if (!text) throw new Error("");
  return { book: body.book, chapters: text.chapters, length: text.length };
}

export function loadBookText(bookId: string): Promise<LibraryText> {
  const known = requests.get(bookId);
  if (known) return known;
  const fetched = () => (isUploadId(bookId) ? loadOwnBook(bookId) : loadFromLibrary(bookId));
  // A book kept on this device is read from the device: no data is spent on it again.
  const request = keptBook(bookId).then((kept) => (kept?.text?.chapters?.length ? kept.text : fetched()), fetched);
  requests.set(bookId, request);
  // A failed request is forgotten, so "Try again" really asks again.
  request.catch(() => requests.delete(bookId));
  return request;
}

function loadFromLibrary(bookId: string): Promise<LibraryText> {
  return (async () => {
    const response = await fetch(`/api/library/book?id=${encodeURIComponent(bookId)}`, { headers: { Accept: "application/json" } });
    const body = (await response.json().catch(() => null)) as LibraryBookResponse | null;
    if (!response.ok || !body || "error" in body) throw new Error(body && "error" in body ? body.error : "");
    if (!Array.isArray(body.chapters) || !body.chapters.length) throw new Error("");
    return body;
  })();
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
