/**
 * The in-app library: free, public-domain or openly licensed books from several sources,
 * read inside ASCEND. This file is the contract between the server (sources, routes,
 * database) and the pages (shelf, search, reader).
 */

/** Where a book comes from. */
export type LibrarySource = "gutenberg" | "archive" | "openlibrary" | "wikisource";

export const LIBRARY_SOURCES: { id: LibrarySource; name: string; site: string }[] = [
  { id: "gutenberg", name: "Project Gutenberg", site: "https://www.gutenberg.org" },
  { id: "archive", name: "Internet Archive", site: "https://archive.org" },
  { id: "openlibrary", name: "Open Library", site: "https://openlibrary.org" },
  { id: "wikisource", name: "Wikisource", site: "https://wikisource.org" },
];

/** A book as shown on a shelf or in search results. `id` is `${source}:${sourceId}` and is safe in a URL after encodeURIComponent. */
export type LibraryBook = {
  id: string;
  source: LibrarySource;
  title: string;
  author: string | null;
  /** Absolute https URL of a cover image, or null: the page then draws a cover from the title. */
  cover: string | null;
  /** Two-letter language code when the source gives one. */
  language: string | null;
  year: number | null;
  /** The book's page at its source, shown as "From Project Gutenberg" with a link. */
  sourceUrl: string;
};

/** One block of a chapter. Plain text only: the server strips all markup, so nothing here is ever rendered as HTML. */
export type LibraryBlock = { kind: "heading" | "paragraph" | "verse" | "quote"; text: string };

export type LibraryChapter = { title: string; blocks: LibraryBlock[] };

/** A whole book, ready to read. */
export type LibraryText = { book: LibraryBook; chapters: LibraryChapter[]; /** Total characters over all blocks, for progress. */ length: number };

/** GET /api/library/search?q=…&source=… (source optional; all sources when absent). */
export type LibrarySearchResponse = { results: LibraryBook[]; /** Sources that did not answer in time; the rest are still shown. */ failed: LibrarySource[] };

/** GET /api/library/book?id=… → LibraryText, or { error } with a 4xx/5xx status. */
export type LibraryBookResponse = LibraryText | { error: string };

/**
 * Where a person is in a book. Saved privately per person and book.
 * `chapter` is an index into chapters; `offset` is the index of the block at the top of
 * the left page; `percent` is 0 to 100 over the whole book.
 */
export type ReadingPosition = {
  bookId: string;
  title: string;
  author: string | null;
  cover: string | null;
  source: LibrarySource;
  chapter: number;
  offset: number;
  percent: number;
  updatedAt: string;
  finishedAt: string | null;
};

/**
 * Server functions the pages may import (implemented in src/lib/library/data.ts, server only):
 *   getShelf(): Promise<LibraryBook[]>                       well-known books, no network needed to list them
 *   getReadingList(): Promise<ReadingPosition[]>             the signed-in person's books, newest first; [] before the database file is run
 *   getReadingPosition(bookId): Promise<ReadingPosition | null>
 * Server actions (src/lib/library/actions.ts, "use server"):
 *   saveReadingPosition(input: { bookId, title, author, cover, source, chapter, offset, percent, finished }): Promise<{ ok: true } | { ok: false; error: string }>
 *   removeFromReadingList(bookId): Promise<{ ok: true } | { ok: false; error: string }>
 */
