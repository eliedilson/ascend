import type { LibraryBook, ReadingPosition } from "./types";

/** How many cloth colours globals.css defines (--cloth-1 … --cloth-6). */
export const CLOTH_TONES = 6;

/** The same title always gets the same cloth. */
export function clothTone(title: string): number {
  let hash = 0;
  for (let i = 0; i < title.length; i++) hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  return (hash % CLOTH_TONES) + 1;
}

export const readerHref = (bookId: string) => `/library/read/${encodeURIComponent(bookId)}`;

/** A book on the reading list, in the shape the shelf draws. */
export function bookFromPosition(position: ReadingPosition): LibraryBook {
  return {
    id: position.bookId,
    source: position.source,
    title: position.title,
    author: position.author,
    cover: position.cover,
    language: null,
    year: null,
    sourceUrl: "",
  };
}
