import "server-only";

import { z } from "zod";
import { BookNotFoundError, SEARCH_TIMEOUT_MS, SourceError, TEXT_TIMEOUT_MS, authorsLine, clean, fetchSource, getJson, gutenbergBase, gutendexBase, languageCode, readText, safeImage, type SourceText } from "../http";
import { looksLikeHtml, parseHtml, parsePlainText } from "../parse";
import { shelfBook } from "../shelf";
import type { LibraryBook } from "../types";

/**
 * Project Gutenberg, searched through Gutendex (a public catalogue of it). Only books
 * Gutendex marks as text and as out of copyright are listed.
 */
const Entry = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1),
  authors: z.array(z.object({ name: z.string() })).catch([]),
  languages: z.array(z.string()).catch([]),
  copyright: z.boolean().nullable().catch(null),
  media_type: z.string().catch("Text"),
  formats: z.record(z.string(), z.string()).catch({}),
});
type Entry = z.infer<typeof Entry>;
const Page = z.object({ results: z.array(z.unknown()) });

export const GUTENBERG_ID = /^[1-9]\d{0,6}$/;
export const gutenbergCover = (id: number | string) => `${gutenbergBase()}/cache/epub/${id}/pg${id}.cover.medium.jpg`;
const page = (id: number | string) => `https://www.gutenberg.org/ebooks/${id}`;

const textFormats = (formats: Record<string, string>) => {
  const usable = Object.entries(formats).filter(([, url]) => !/\.zip(?:$|\?)/i.test(url));
  const html = usable.filter(([type]) => type.startsWith("text/html")).map(([, url]) => url);
  const utf8 = usable.filter(([type]) => /^text\/plain/.test(type) && /utf-?8/i.test(type)).map(([, url]) => url);
  const plain = usable.filter(([type]) => /^text\/plain/.test(type) && !/utf-?8/i.test(type)).map(([, url]) => url);
  return [...html, ...utf8, ...plain];
};

function toBook(e: Entry): LibraryBook {
  return {
    id: `gutenberg:${e.id}`,
    source: "gutenberg",
    title: clean(e.title),
    author: authorsLine(e.authors.map((a) => a.name)),
    cover: safeImage(e.formats["image/jpeg"]) ?? gutenbergCover(e.id),
    language: languageCode(e.languages),
    year: null,
    sourceUrl: page(e.id),
  };
}

async function catalogue(query: string): Promise<Entry[]> {
  const { status, data } = await getJson(`${gutendexBase()}/books/?${query}`, SEARCH_TIMEOUT_MS);
  const parsed = Page.safeParse(data);
  if (status !== 200 || !parsed.success) throw new SourceError("Project Gutenberg's catalogue is not answering.");
  return parsed.data.results.flatMap((r) => {
    const entry = Entry.safeParse(r);
    return entry.success ? [entry.data] : [];
  });
}

export async function search(query: string, limit: number, only?: string): Promise<LibraryBook[]> {
  const entries = await catalogue(new URLSearchParams({ search: query, ...(only ? { languages: only } : {}) }).toString());
  return entries
    .filter((e) => e.media_type.toLowerCase() === "text" && e.copyright === false && textFormats(e.formats).length > 0)
    .slice(0, limit)
    .map(toBook);
}

/** What the file says about itself, for when the catalogue is not answering. */
function describedInFile(id: string, source: string): LibraryBook {
  const head = source.slice(0, 6_000);
  let title = /^Title:\s*(.+)$/m.exec(head)?.[1] ?? "";
  let author = /^Author:\s*(.+)$/m.exec(head)?.[1] ?? "";
  const language = /^Language:\s*(.+)$/m.exec(head)?.[1] ?? "";
  if (!title) {
    const m = /<title[^>]*>([\s\S]{1,400}?)<\/title>/i.exec(head);
    const text = clean((m?.[1] ?? "").replace(/<[^>]*>/g, " ")).replace(/^The Project Gutenberg e-?book of\s+/i, "").replace(/\s*\|\s*Project Gutenberg$/i, "");
    const by = /^(.*?),? by (.+)$/i.exec(text);
    title = by ? by[1] : text;
    author = author || (by ? by[2] : "");
  }
  return {
    id: `gutenberg:${id}`,
    source: "gutenberg",
    title: clean(title) || `Project Gutenberg #${id}`,
    author: clean(author, 200) || null,
    cover: gutenbergCover(id),
    language: languageCode(language),
    year: null,
    sourceUrl: page(id),
  };
}

export async function fetchText(sourceId: string): Promise<SourceText> {
  if (!GUTENBERG_ID.test(sourceId)) throw new BookNotFoundError("That is not a Project Gutenberg book.");
  let entry: Entry | null = null;
  let listed = false;
  try {
    const entries = await catalogue(`ids=${sourceId}`);
    listed = true;
    entry = entries.find((e) => String(e.id) === sourceId) ?? null;
  } catch {
    // The catalogue is down: the book's files can still be read from Project Gutenberg itself.
  }
  if (listed && !entry) throw new BookNotFoundError("Project Gutenberg has no book with that number.");
  if (entry && (entry.copyright === true || entry.media_type.toLowerCase() !== "text")) throw new BookNotFoundError("That book is not a free text.");

  const known = entry ? toBook(entry) : shelfBook(sourceId);
  const candidates = [...(entry ? textFormats(entry.formats) : []), `${gutenbergBase()}/ebooks/${sourceId}.html.images`, `${gutenbergBase()}/ebooks/${sourceId}.txt.utf-8`];
  const deadline = AbortSignal.timeout(TEXT_TIMEOUT_MS);
  let failed = false;
  for (const address of [...new Set(candidates)].slice(0, 5)) {
    if (deadline.aborted) break;
    try {
      const response = await fetchSource(address, { timeoutMs: TEXT_TIMEOUT_MS, accept: "text/html, text/plain;q=0.9", signal: deadline });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        if (response.status !== 404 && response.status !== 410) failed = true;
        continue;
      }
      const { text, cut } = await readText(response);
      const book = known ?? describedInFile(sourceId, text);
      const parsed = looksLikeHtml(text) ? parseHtml(text, { title: book.title }) : parsePlainText(text, { title: book.title });
      if (!parsed.chapters.length) continue;
      return { book, ...parsed, truncated: parsed.truncated || cut };
    } catch (error) {
      if (!(error instanceof SourceError)) throw error;
      failed = true;
    }
  }
  if (failed || deadline.aborted) throw new SourceError("Project Gutenberg did not send the book.");
  throw new BookNotFoundError("Project Gutenberg has no readable text for that book.");
}
