import { MAX_BLOCK_CHARS, MAX_BOOK_CHARS } from "./parse";
import type { LibraryBlock, LibraryChapter, StoredText } from "./types";

/**
 * The stored form of a person's own book: chapters of plain-text blocks as JSON. It is
 * written by the browser that read the file and read back by the reader, so it is checked
 * on the way in: strings only, the four kinds of block, the same limits as any other book.
 */

/** Room for the note added to a book that was cut. */
export const MAX_STORED_CHARS = MAX_BOOK_CHARS + 2 * MAX_BLOCK_CHARS;
/** The stored file's size limit (the bucket's own is a little above this). */
export const MAX_STORED_BYTES = 7_500_000;
export const MAX_STORED_CHAPTERS = 10_000;
export const STORED_TITLE = 200;
const KINDS = new Set<LibraryBlock["kind"]>(["heading", "paragraph", "verse", "quote"]);

export const storedTextJson = (chapters: LibraryChapter[]) => JSON.stringify({ v: 1, chapters: chapters.map((c) => ({ title: c.title, blocks: c.blocks.map((b) => ({ kind: b.kind, text: b.text })) })) } satisfies StoredText);

/** Whatever was fetched, as chapters of text: anything that is not text is left out, and null means there was no book in it. */
export function readStoredText(value: unknown): { chapters: LibraryChapter[]; length: number } | null {
  if (!value || typeof value !== "object") return null;
  const list = (value as { chapters?: unknown }).chapters;
  if (!Array.isArray(list)) return null;
  const chapters: LibraryChapter[] = [];
  let length = 0;
  for (const item of list.slice(0, MAX_STORED_CHAPTERS)) {
    if (!item || typeof item !== "object") continue;
    const { title, blocks } = item as { title?: unknown; blocks?: unknown };
    if (!Array.isArray(blocks)) continue;
    const kept: LibraryBlock[] = [];
    for (const block of blocks) {
      if (!block || typeof block !== "object") continue;
      const { kind, text } = block as { kind?: unknown; text?: unknown };
      if (typeof text !== "string" || !text || !KINDS.has(kind as LibraryBlock["kind"])) continue;
      const cut = text.slice(0, MAX_BLOCK_CHARS);
      if (length + cut.length > MAX_STORED_CHARS) break;
      kept.push({ kind: kind as LibraryBlock["kind"], text: cut });
      length += cut.length;
    }
    if (kept.length) chapters.push({ title: typeof title === "string" ? title.slice(0, STORED_TITLE) : "", blocks: kept });
    if (length >= MAX_STORED_CHARS) break;
  }
  return chapters.length ? { chapters, length } : null;
}
