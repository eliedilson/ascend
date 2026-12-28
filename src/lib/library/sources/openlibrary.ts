import "server-only";

import { z } from "zod";
import { BookNotFoundError, SEARCH_TIMEOUT_MS, SourceError, clean, getJson, languageCode, openLibraryBase, type SourceText } from "../http";
import type { LibraryBook } from "../types";
import * as archive from "./archive";

/**
 * Open Library's catalogue. It lists many books that can only be borrowed; only those it
 * marks as public scans are kept. The text itself is the Internet Archive's scan.
 *
 * A book's id is `openlibrary:<work>:<scan>[,<scan>…]`: the work, and up to three scans to try.
 */
const Doc = z.object({
  key: z.string(),
  title: z.string().min(1),
  author_name: z.array(z.string()).catch([]),
  first_publish_year: z.number().nullable().catch(null),
  cover_i: z.number().nullable().catch(null),
  ia: z.array(z.string()).catch([]),
  language: z.array(z.string()).catch([]),
  public_scan_b: z.boolean().catch(false),
  ebook_access: z.string().catch(""),
});
const Search = z.object({ docs: z.array(z.unknown()) });
const WORK = /^OL\d{1,12}[WM]$/;

export async function search(query: string, limit: number, only?: string): Promise<LibraryBook[]> {
  const params = new URLSearchParams({
    q: only === "pt" ? `${query} language:por` : query,
    has_fulltext: "true",
    limit: String(Math.min(50, limit * 2)),
    fields: "key,title,author_name,first_publish_year,cover_i,ia,language,public_scan_b,ebook_access",
  });
  const { status, data } = await getJson(`${openLibraryBase()}/search.json?${params}`, SEARCH_TIMEOUT_MS);
  const parsed = Search.safeParse(data);
  if (status !== 200 || !parsed.success) throw new SourceError("Open Library is not answering.");
  const books: LibraryBook[] = [];
  for (const d of parsed.data.docs) {
    const doc = Doc.safeParse(d);
    if (!doc.success) continue;
    const work = doc.data.key.replace(/^\/works\//, "");
    const scans = doc.data.ia.filter((id) => archive.ARCHIVE_ID.test(id)).slice(0, 3);
    if (!(doc.data.ebook_access === "public" || doc.data.public_scan_b) || !WORK.test(work) || !scans.length) continue;
    books.push({
      id: `openlibrary:${work}:${scans.join(",")}`,
      source: "openlibrary",
      title: clean(doc.data.title),
      author: doc.data.author_name.slice(0, 2).join(", ").slice(0, 200) || null,
      cover: doc.data.cover_i ? `https://covers.openlibrary.org/b/id/${doc.data.cover_i}-L.jpg` : null,
      language: languageCode(doc.data.language),
      year: doc.data.first_publish_year,
      sourceUrl: `https://openlibrary.org/works/${work}`,
    });
    if (books.length >= limit) break;
  }
  return books;
}

export async function fetchText(sourceId: string): Promise<SourceText> {
  const [work, list, ...rest] = sourceId.split(":");
  const scans = (list ?? "").split(",").filter(Boolean);
  if (rest.length || !WORK.test(work ?? "") || !scans.length || scans.length > 3 || !scans.every((s) => archive.ARCHIVE_ID.test(s))) throw new BookNotFoundError("That is not an Open Library book.");
  let failure: SourceError | null = null;
  for (const scan of scans) {
    try {
      const text = await archive.fetchText(scan);
      return { ...text, book: { ...text.book, id: `openlibrary:${sourceId}`, source: "openlibrary", sourceUrl: `https://openlibrary.org/works/${work}` } };
    } catch (error) {
      if (error instanceof SourceError) failure = error;
      else if (!(error instanceof BookNotFoundError)) throw error;
    }
  }
  if (failure) throw failure;
  throw new BookNotFoundError("That book cannot be read freely.");
}
