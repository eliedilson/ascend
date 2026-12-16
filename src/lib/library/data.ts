import "server-only";

import { unstable_cache } from "next/cache";
import { getLocale, getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { BookNotFoundError, SourceError, type SourceText } from "./http";
import { shelf, shelves } from "./shelf";
import * as archive from "./sources/archive";
import * as gutenberg from "./sources/gutenberg";
import * as openlibrary from "./sources/openlibrary";
import * as wikisource from "./sources/wikisource";
import type { LibraryBook, LibrarySearchResponse, LibrarySource, LibraryText, ReadingPosition } from "./types";

export { BookNotFoundError, SourceError };

/** The order in which a book found in several places is kept: the cleanest text first. */
const PREFERENCE: LibrarySource[] = ["gutenberg", "wikisource", "archive", "openlibrary"];
export const isLibrarySource = (v: unknown): v is LibrarySource => typeof v === "string" && (PREFERENCE as string[]).includes(v);
const PER_SOURCE = 20;
const MAX_RESULTS = 40;
export const MAX_BOOK_ID = 300;

// ── shelf ───────────────────────────────────────────────────────────────────

/** Well-known books, with no request to any source. */
export async function getShelf(): Promise<LibraryBook[]> {
  return shelf();
}

/** The same books grouped into named shelves, the names in the reader's language. */
export async function getShelves(): Promise<{ title: string; books: LibraryBook[] }[]> {
  const t = await getT();
  const names: Record<string, string> = {
    "Mind and discipline": t("Mind and discipline"),
    "Money and work": t("Money and work"),
    "Spirit and meaning": t("Spirit and meaning"),
    "Lives worth reading": t("Lives worth reading"),
    "Great stories": t("Great stories"),
    "Em português": t("Em português"),
  };
  return shelves().map((s) => ({ title: names[s.title] ?? s.title, books: s.books }));
}

// ── a person's own reading ──────────────────────────────────────────────────

type Row = { book_id: string; title: string; author: string | null; cover: string | null; source: string; chapter: number; block_offset: number; percent: number | string; updated_at: string; finished_at: string | null };
const COLUMNS = "book_id, title, author, cover, source, chapter, block_offset, percent, updated_at, finished_at";
const toPosition = (r: Row): ReadingPosition | null =>
  isLibrarySource(r.source)
    ? { bookId: r.book_id, title: r.title, author: r.author, cover: r.cover, source: r.source, chapter: r.chapter, offset: r.block_offset, percent: Number(r.percent), updatedAt: r.updated_at, finishedAt: r.finished_at }
    : null;

/** The signed-in person's books, newest first. Empty before the database file is run. */
export async function getReadingList(): Promise<ReadingPosition[]> {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return [];
    const { data, error } = await supabase.from("reading_positions").select(COLUMNS).eq("user_id", auth.user.id).order("updated_at", { ascending: false }).limit(200);
    if (error || !Array.isArray(data)) return [];
    return (data as Row[]).flatMap((r) => toPosition(r) ?? []);
  } catch {
    return [];
  }
}

export async function getReadingPosition(bookId: string): Promise<ReadingPosition | null> {
  try {
    if (typeof bookId !== "string" || !bookId || bookId.length > MAX_BOOK_ID) return null;
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return null;
    const { data, error } = await supabase.from("reading_positions").select(COLUMNS).eq("user_id", auth.user.id).eq("book_id", bookId).maybeSingle();
    if (error || !data) return null;
    return toPosition(data as Row);
  } catch {
    return null;
  }
}

// ── search ──────────────────────────────────────────────────────────────────

function runSearch(source: LibrarySource, query: string, languages: string): Promise<LibraryBook[]> {
  if (source === "gutenberg") return gutenberg.search(query, PER_SOURCE);
  if (source === "archive") return archive.search(query, PER_SOURCE);
  if (source === "openlibrary") return openlibrary.search(query, PER_SOURCE);
  return wikisource.search(query, PER_SOURCE, languages.split(",").filter(wikisource.isWikisourceLanguage));
}
// The same search by anyone within ten minutes is answered from the server's cache.
const cachedSearch = unstable_cache(runSearch, ["library-search-v1"], { revalidate: 600 });
async function searchSource(source: LibrarySource, query: string, languages: string): Promise<LibraryBook[]> {
  try {
    return await cachedSearch(source, query, languages);
  } catch (error) {
    if (error instanceof SourceError) throw error;
    return runSearch(source, query, languages); // the cache is not available here
  }
}

const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** "The Odyssey: a new translation" and "Odyssey" are the same title. */
const titleKey = (title: string) =>
  fold(title.split(/\s*[:;(\[]/)[0] || title)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(?:the|a|an|o|a|os|as|um|uma|le|la|les|el|los|las|der|die|das) /, "");
/** "Austen, Jane" and "Jane Austen" are the same author. */
const authorKey = (author: string | null) =>
  author
    ? fold(author.split(/,\s*(?=\p{Lu})|;|&| and /u)[0] ?? "")
        .replace(/[^a-z]+/g, " ")
        .trim()
        .split(" ")
        .filter((w) => w.length > 1)
        .sort()
        .join(" ")
    : "";

/**
 * Searches every source at once (or the one named). A source that fails or is slow is
 * listed in `failed`; the others' books are still returned.
 */
export async function searchLibrary(q: string, source?: LibrarySource): Promise<LibrarySearchResponse> {
  const query = q.replace(/\s+/g, " ").trim().slice(0, 120);
  if (query.length < 2) return { results: [], failed: [] };
  const sources = source ? [source] : PREFERENCE;
  const languages = (await getLocale()) === "pt" ? "en,pt" : "en";
  const settled = await Promise.allSettled(sources.map((s) => searchSource(s, query.toLowerCase(), languages)));

  const failed: LibrarySource[] = [];
  const lists: LibraryBook[][] = [];
  const titles = new Map<string, Set<string>>();
  settled.forEach((result, i) => {
    if (result.status === "rejected") {
      failed.push(sources[i]);
      return;
    }
    const kept: LibraryBook[] = [];
    for (const book of result.value) {
      const title = titleKey(book.title);
      const author = authorKey(book.author);
      const seen = titles.get(title);
      // The same title by the same author, or by nobody in particular, is the same book.
      if (seen && (seen.has(author) || author === "" || seen.has(""))) continue;
      titles.set(title, (seen ?? new Set()).add(author));
      kept.push(book);
    }
    lists.push(kept);
  });

  // One from each source in turn, so no source fills the page alone.
  const results: LibraryBook[] = [];
  for (let i = 0; results.length < MAX_RESULTS && lists.some((l) => i < l.length); i++) {
    for (const list of lists) if (i < list.length && results.length < MAX_RESULTS) results.push(list[i]);
  }
  return { results, failed };
}

// ── a book's text ───────────────────────────────────────────────────────────

function fetchFromSource(id: string): Promise<SourceText> {
  const at = id.indexOf(":");
  const source = id.slice(0, at);
  const sourceId = id.slice(at + 1);
  if (at < 1 || !sourceId || id.length > MAX_BOOK_ID) throw new BookNotFoundError("That is not a library book.");
  if (source === "gutenberg") return gutenberg.fetchText(sourceId);
  if (source === "archive") return archive.fetchText(sourceId);
  if (source === "openlibrary") return openlibrary.fetchText(sourceId);
  if (source === "wikisource") return wikisource.fetchText(sourceId);
  throw new BookNotFoundError("That is not a library book.");
}

// A book just fetched is kept in memory for a few minutes, so that people opening the
// same book at the same moment cause one request to its source, not several.
const recent = new Map<string, { at: number; json: Promise<string> }>();
function bookJson(id: string): Promise<string> {
  const now = Date.now();
  for (const [key, entry] of recent) if (now - entry.at > 10 * 60_000) recent.delete(key);
  const hit = recent.get(id);
  if (hit) return hit.json;
  const json = (async () => JSON.stringify(await fetchFromSource(id)))();
  recent.set(id, { at: now, json });
  json.catch(() => recent.delete(id));
  while (recent.size > 6) recent.delete(recent.keys().next().value as string);
  return json;
}

/**
 * Next's cache holds at most 2 MB in one entry and a long book is larger, so a book is
 * cached as slices of its JSON. It is fetched from its source once a month at most.
 */
const SLICE = 900_000;
const cachedSlice = unstable_cache(
  async (id: string, index: number) => {
    const json = await bookJson(id);
    return { slices: Math.max(1, Math.ceil(json.length / SLICE)), json: json.slice(index * SLICE, (index + 1) * SLICE) };
  },
  ["library-text-v1"],
  { revalidate: 60 * 60 * 24 * 30 },
);

async function sourceText(id: string): Promise<SourceText> {
  try {
    const first = await cachedSlice(id, 0);
    const rest = await Promise.all(Array.from({ length: first.slices - 1 }, (_, i) => cachedSlice(id, i + 1)));
    if (rest.every((r) => r.slices === first.slices)) return JSON.parse(first.json + rest.map((r) => r.json).join("")) as SourceText;
  } catch (error) {
    if (error instanceof SourceError || error instanceof BookNotFoundError) throw error;
    // The cache is not available, or its slices are from two different fetches: read it afresh.
  }
  return JSON.parse(await bookJson(id)) as SourceText;
}

/**
 * A whole book, ready to read. Throws BookNotFoundError when there is no such free book
 * and SourceError when its source did not answer.
 */
export async function getBookText(id: string): Promise<LibraryText> {
  if (typeof id !== "string") throw new BookNotFoundError("That is not a library book.");
  const text = await sourceText(id.trim());
  const t = await getT();
  let chapters = text.autoParts ? text.chapters.map((c, i) => ({ ...c, title: t("Part {n}", { n: i + 1 }) })) : text.chapters;
  let length = text.length;
  if (text.truncated && chapters.length) {
    const note = t("This book is very long, so only the first part of it is shown here. The whole book is at its source.");
    const last = chapters[chapters.length - 1];
    chapters = [...chapters.slice(0, -1), { ...last, blocks: [...last.blocks, { kind: "paragraph", text: note }] }];
    length += note.length;
  }
  return { book: text.book, chapters, length };
}

/** The same, with the failure as a sentence for the person instead of an exception. */
export async function loadBook(id: string): Promise<{ ok: true; text: LibraryText } | { ok: false; status: 404 | 502; error: string }> {
  try {
    return { ok: true, text: await getBookText(id) };
  } catch (error) {
    const t = await getT();
    if (error instanceof BookNotFoundError) return { ok: false, status: 404, error: t("That book was not found in the free libraries.") };
    return { ok: false, status: 502, error: t("The library that holds this book is not answering right now. Try again in a moment.") };
  }
}
