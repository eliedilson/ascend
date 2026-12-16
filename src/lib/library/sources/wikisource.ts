import "server-only";

import { z } from "zod";
import { BookNotFoundError, SEARCH_TIMEOUT_MS, SourceError, TEXT_TIMEOUT_MS, WIKISOURCE_LANGUAGES, clean, getJson, wikisourceBase, type SourceText, type WikisourceLanguage } from "../http";
import { MAX_BOOK_CHARS, decodeEntities, parseHtml, type ParsedBook } from "../parse";
import type { LibraryBook, LibraryChapter } from "../types";

/**
 * Wikisource: texts transcribed by volunteers, all free to read. A book's id is
 * `wikisource:<language>/<Page title>`. A work kept as one page per chapter is read as
 * its chapters, in the order its front page links to them.
 */
const SearchAnswer = z.object({ query: z.object({ search: z.array(z.unknown()) }) });
const Hit = z.object({ title: z.string().min(1), ns: z.number().catch(0) });
const html = z.union([z.string(), z.object({ "*": z.string() }).transform((v) => v["*"])]);
const ParseAnswer = z.object({ parse: z.object({ title: z.string().min(1), text: html, displaytitle: z.string().catch("") }) });
const ErrorAnswer = z.object({ error: z.object({ code: z.string() }) });

const TITLE = /^[^\u0000-\u001f\u007f#<>\[\]{}|]{1,255}$/;
/** Pages that are not works: discussion, people's own pages, the wiki's machinery. */
const NAMESPACE =
  /^(?:special|user|talk|file|image|mediawiki|template|help|category|module|media|index|page|author|portal|wikisource|translation|especial|utilizador|usuário|discussão|ficheiro|imagem|predefinição|ajuda|categoria|módulo|galeria|página|índice|anexo|autor|portal|em tradução)(?: talk| discussão)?:/i;
const MAX_CHAPTER_PAGES = 80;

export const isWikisourceLanguage = (v: string): v is WikisourceLanguage => (WIKISOURCE_LANGUAGES as readonly string[]).includes(v);
const page = (language: string, title: string) => `https://${language}.wikisource.org/wiki/${encodeURIComponent(title.replace(/ /g, "_")).replace(/%2F/g, "/")}`;
const plain = (markup: string) => clean(decodeEntities(markup.replace(/<[^>]*>/g, " ")));

function toBook(language: WikisourceLanguage, title: string, author: string | null): LibraryBook {
  return { id: `wikisource:${language}/${title.replace(/ /g, "_")}`, source: "wikisource", title: clean(title), author, cover: null, language, year: null, sourceUrl: page(language, title) };
}

async function searchOne(language: WikisourceLanguage, query: string, limit: number): Promise<LibraryBook[]> {
  const params = new URLSearchParams({ action: "query", list: "search", srsearch: query, srnamespace: "0", srlimit: String(Math.min(50, limit * 3)), srprop: "", format: "json" });
  const { status, data } = await getJson(`${wikisourceBase(language)}/w/api.php?${params}`, SEARCH_TIMEOUT_MS);
  const parsed = SearchAnswer.safeParse(data);
  if (status !== 200 || !parsed.success) throw new SourceError("Wikisource is not answering.");
  return parsed.data.query.search
    .flatMap((h) => {
      const hit = Hit.safeParse(h);
      // A chapter's own page ("Work/Chapter 1") is reached through its work.
      return hit.success && hit.data.ns === 0 && !hit.data.title.includes("/") && TITLE.test(hit.data.title) && !NAMESPACE.test(hit.data.title) ? [hit.data.title] : [];
    })
    .slice(0, limit)
    .map((title) => toBook(language, title, null));
}

/** English Wikisource, and the Portuguese one too for someone reading in Portuguese. */
export async function search(query: string, limit: number, languages: readonly WikisourceLanguage[] = ["en"]): Promise<LibraryBook[]> {
  const settled = await Promise.allSettled(languages.map((l) => searchOne(l, query, limit)));
  const found = settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
  if (!found.length && settled.every((s) => s.status === "rejected")) throw new SourceError("Wikisource is not answering.");
  // The reader's own language first.
  const order = [...languages].reverse();
  return found.sort((a, b) => order.indexOf(a.language as WikisourceLanguage) - order.indexOf(b.language as WikisourceLanguage)).slice(0, limit);
}

type Page = { title: string; markup: string };

async function readPage(language: WikisourceLanguage, title: string, signal: AbortSignal): Promise<Page> {
  const params = new URLSearchParams({ action: "parse", page: title, prop: "text|displaytitle", redirects: "1", disablelimitreport: "1", disableeditsection: "1", format: "json" });
  const { status, data } = await getJson(`${wikisourceBase(language)}/w/api.php?${params}`, TEXT_TIMEOUT_MS, signal);
  if (status === 404) throw new BookNotFoundError("Wikisource has no such page.");
  const answer = ParseAnswer.safeParse(data);
  if (answer.success) return { title: answer.data.parse.title, markup: answer.data.parse.text };
  const failure = ErrorAnswer.safeParse(data);
  if (failure.success && /^(?:missingtitle|invalidtitle|nosuchpageid|pagecannotexist)$/.test(failure.data.error.code)) throw new BookNotFoundError("Wikisource has no such page.");
  throw new SourceError("Wikisource did not send the page.");
}

/** Pages under this one that it links to, in the order they appear: a work's chapters. */
function chapterPages(title: string, markup: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const m of markup.matchAll(/href="\/wiki\/([^"#?]+)"/g)) {
    let target: string;
    try {
      target = decodeURIComponent(decodeEntities(m[1])).replace(/_/g, " ");
    } catch {
      continue;
    }
    if (!target.startsWith(`${title}/`) || target.length === title.length + 1 || seen.has(target) || !TITLE.test(target)) continue;
    seen.add(target);
    found.push(target);
    if (found.length >= MAX_CHAPTER_PAGES) break;
  }
  return found;
}

export async function fetchText(sourceId: string): Promise<SourceText> {
  const slash = sourceId.indexOf("/");
  const language = sourceId.slice(0, slash);
  const asked = sourceId.slice(slash + 1).replace(/_/g, " ").trim();
  if (slash < 1 || !isWikisourceLanguage(language) || !TITLE.test(asked) || NAMESPACE.test(asked) || asked.startsWith(":")) throw new BookNotFoundError("That is not a Wikisource text.");

  const deadline = AbortSignal.timeout(TEXT_TIMEOUT_MS + 10_000);
  const front = await readPage(language, asked, deadline);
  const authorMarkup = /id="header_author_text"[^>]*>([\s\S]{0,600}?)<\/(?:span|div|td)>/i.exec(front.markup)?.[1];
  const author = authorMarkup ? plain(authorMarkup).replace(/^(?:by|por|de)\s+/i, "").slice(0, 200) || null : null;
  const book = toBook(language, front.title, author);
  const whole = (parsed: ParsedBook): SourceText => {
    if (!parsed.chapters.length) throw new BookNotFoundError("That page has no text to read.");
    return { book, ...parsed };
  };

  const subpages = chapterPages(front.title, front.markup);
  if (subpages.length < 2) return whole(parseHtml(front.markup, { title: book.title }));

  // A few pages at a time, so the wiki is not asked for a whole book at once.
  const pages: (Page | null)[] = new Array(subpages.length).fill(null);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < subpages.length; i = next++) {
      try {
        pages[i] = await readPage(language, subpages[i], deadline);
      } catch (error) {
        if (error instanceof BookNotFoundError) continue; // a chapter not transcribed yet
        if (deadline.aborted) throw error;
        pages[i] = await readPage(language, subpages[i], deadline); // one more try
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));

  const chapters: LibraryChapter[] = [];
  let length = 0;
  let truncated = false;
  for (let i = 0; i < pages.length && !truncated; i++) {
    const current = pages[i];
    if (!current) continue;
    const name = clean(subpages[i].slice(front.title.length + 1).replace(/\//g, " · "), 200);
    const parsed = parseHtml(current.markup, { title: name });
    for (const chapter of parsed.chapters) {
      const size = chapter.blocks.reduce((n, b) => n + b.text.length, 0);
      if (length + size > MAX_BOOK_CHARS) {
        truncated = true;
        break;
      }
      const title = parsed.chapters.length === 1 || parsed.autoParts || chapter.title === name ? name : `${name}: ${chapter.title}`.slice(0, 200);
      const last = chapters[chapters.length - 1];
      // A long chapter cut into parts stays one chapter.
      if (parsed.autoParts && last?.title === title) last.blocks.push(...chapter.blocks);
      else chapters.push({ title, blocks: chapter.blocks });
      length += size;
    }
  }
  return whole({ chapters, length, truncated, autoParts: false });
}
