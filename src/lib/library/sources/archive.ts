import "server-only";

import { z } from "zod";
import { BookNotFoundError, SEARCH_TIMEOUT_MS, SourceError, TEXT_TIMEOUT_MS, archiveBase, authorsLine, clean, fetchSource, getJson, languageCode, readText, yearOf, type SourceText } from "../http";
import { parsePlainText } from "../parse";
import type { LibraryBook } from "../types";

/**
 * The Internet Archive. Only scans anyone may read in full are used: items that are lent
 * (a loan and an account are needed) or kept for print-disabled readers are left out, both
 * in the search and again when a book is opened.
 */
const text = z.union([z.string(), z.number().transform(String)]);
const oneOrMany = z.union([text.transform((v) => [v]), z.array(text)]).catch([]);
const Doc = z.object({ identifier: z.string(), title: oneOrMany, creator: oneOrMany, year: oneOrMany, language: oneOrMany });
const Search = z.object({ response: z.object({ docs: z.array(z.unknown()) }) });
const Metadata = z.object({
  metadata: z.object({
    title: oneOrMany,
    creator: oneOrMany,
    language: oneOrMany,
    year: oneOrMany,
    date: oneOrMany,
    mediatype: oneOrMany,
    collection: oneOrMany,
    "access-restricted-item": oneOrMany,
  }),
  files: z.array(z.object({ name: z.string(), format: z.string().optional() })).catch([]),
  is_dark: z.boolean().optional(),
});

export const ARCHIVE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{1,99}$/;
/** Collections whose books are lent or restricted, not open. */
const CLOSED = ["inlibrary", "printdisabled", "lendinglibrary", "internetarchivebooks_restricted"];

const page = (id: string) => `https://archive.org/details/${id}`;
const cover = (id: string) => `${archiveBase()}/services/img/${id}`;

function toBook(id: string, title: string[], creator: string[], language: string[], year: string[]): LibraryBook {
  return { id: `archive:${id}`, source: "archive", title: clean(title[0] ?? id), author: authorsLine(creator), cover: cover(id), language: languageCode(language), year: yearOf(year), sourceUrl: page(id) };
}

export async function search(query: string, limit: number, only?: string): Promise<LibraryBook[]> {
  // The search box speaks Lucene: the person's words are sent as words, never as syntax.
  const words = query.replace(/[^\p{L}\p{N}\s'’]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!words) return [];
  const q = `(title:(${words}) OR creator:(${words})) AND mediatype:texts AND format:(DjVuTXT OR "Full Text") AND -collection:inlibrary AND -collection:printdisabled AND -collection:lendinglibrary AND -access-restricted-item:true${only === "pt" ? " AND language:(por OR Portuguese OR pt)" : ""}`;
  const params = new URLSearchParams({ q, rows: String(Math.min(50, limit * 2)), page: "1", output: "json" });
  for (const field of ["identifier", "title", "creator", "year", "language"]) params.append("fl[]", field);
  params.append("sort[]", "downloads desc");
  const { status, data } = await getJson(`${archiveBase()}/advancedsearch.php?${params}`, SEARCH_TIMEOUT_MS);
  const parsed = Search.safeParse(data);
  if (status !== 200 || !parsed.success) throw new SourceError("The Internet Archive is not answering.");
  return parsed.data.response.docs
    .flatMap((d) => {
      const doc = Doc.safeParse(d);
      return doc.success && ARCHIVE_ID.test(doc.data.identifier) && doc.data.title.length ? [doc.data] : [];
    })
    .slice(0, limit)
    .map((d) => toBook(d.identifier, d.title, d.creator, d.language, d.year));
}

export async function fetchText(sourceId: string): Promise<SourceText> {
  if (!ARCHIVE_ID.test(sourceId)) throw new BookNotFoundError("That is not an Internet Archive book.");
  const deadline = AbortSignal.timeout(TEXT_TIMEOUT_MS);
  const { status, data } = await getJson(`${archiveBase()}/metadata/${encodeURIComponent(sourceId)}`, TEXT_TIMEOUT_MS, deadline);
  if (status === 404) throw new BookNotFoundError("The Internet Archive has no such book.");
  if (status !== 200) throw new SourceError("The Internet Archive is not answering.");
  const parsed = Metadata.safeParse(data);
  // An identifier the Archive does not know is answered with an empty object.
  if (!parsed.success) throw new BookNotFoundError("The Internet Archive has no such book.");
  const { metadata, files, is_dark } = parsed.data;
  const closed = is_dark || metadata["access-restricted-item"].some((v) => v.toLowerCase() === "true") || metadata.collection.some((c) => CLOSED.includes(c.toLowerCase()));
  if (closed || (metadata.mediatype.length > 0 && !metadata.mediatype.includes("texts"))) throw new BookNotFoundError("That book cannot be read freely.");
  const file = files.find((f) => f.format === "DjVuTXT") ?? files.find((f) => /_djvu\.txt$/i.test(f.name));
  if (!file || /[\\]|\.\.|^\//.test(file.name)) throw new BookNotFoundError("That book has no text to read.");

  const address = `${archiveBase()}/download/${encodeURIComponent(sourceId)}/${file.name.split("/").map(encodeURIComponent).join("/")}`;
  const response = await fetchSource(address, { timeoutMs: TEXT_TIMEOUT_MS, accept: "text/plain", signal: deadline });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 401 || response.status === 403 || response.status === 404) throw new BookNotFoundError("That book cannot be read freely.");
    throw new SourceError("The Internet Archive did not send the book.");
  }
  const body = await readText(response);
  const book = toBook(sourceId, metadata.title, metadata.creator, metadata.language, metadata.year.length ? metadata.year : metadata.date);
  const result = parsePlainText(body.text, { title: book.title, ocr: true });
  if (!result.chapters.length) throw new BookNotFoundError("That book has no text to read.");
  return { book, ...result, truncated: result.truncated || body.cut };
}
