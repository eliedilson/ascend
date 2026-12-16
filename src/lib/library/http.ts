import "server-only";

import { openLibraryBase } from "@/lib/integrations/providers";
import type { LibraryBook, LibraryChapter } from "./types";

/** The source could not be reached, answered with an error, or sent something unreadable. */
export class SourceError extends Error {}
/** There is no such book, or it is not one that may be read freely. */
export class BookNotFoundError extends Error {}

/** A book's text as a source connector returns it. */
export type SourceText = { book: LibraryBook; chapters: LibraryChapter[]; length: number; truncated: boolean; autoParts: boolean };

export const SEARCH_TIMEOUT_MS = 6_000;
export const TEXT_TIMEOUT_MS = 20_000;
/** A source file larger than this is cut while it is being read. */
const MAX_BYTES = 24 * 1024 * 1024;

// The sources ask automated clients to say who they are. Nothing about the person is sent.
const HEADERS = { "User-Agent": "ASCEND (library reader)" };

const env = (name: string) => process.env[name]?.trim() || "";
const base = (name: string, fallback: string) => (env(name) || fallback).replace(/\/+$/, "");

export const gutendexBase = () => base("GUTENDEX_URL", "https://gutendex.com");
export const gutenbergBase = () => base("GUTENBERG_URL", "https://www.gutenberg.org");
export const archiveBase = () => base("ARCHIVE_URL", "https://archive.org");
export { openLibraryBase };
export const WIKISOURCE_LANGUAGES = ["en", "pt"] as const;
export type WikisourceLanguage = (typeof WIKISOURCE_LANGUAGES)[number];
/** One wiki per language. A stand-in set in WIKISOURCE_URL serves them as /en and /pt. */
export const wikisourceBase = (language: WikisourceLanguage) => (env("WIKISOURCE_URL") ? `${base("WIKISOURCE_URL", "")}/${language}` : `https://${language}.wikisource.org`);

/** The only places the library ever fetches from: the sources themselves, and their stand-ins when one is configured. */
const SOURCE_DOMAINS = ["gutenberg.org", "gutendex.com", "archive.org", "openlibrary.org", "wikisource.org"];
const OVERRIDES = ["GUTENDEX_URL", "GUTENBERG_URL", "ARCHIVE_URL", "OPENLIBRARY_URL", "WIKISOURCE_URL"];

const onSourceDomain = (url: URL) => SOURCE_DOMAINS.some((d) => url.hostname === d || url.hostname.endsWith(`.${d}`));
function onOverride(url: URL): boolean {
  for (const name of OVERRIDES) {
    const value = env(name);
    if (!value) continue;
    try {
      const o = new URL(value);
      if (o.protocol === url.protocol && o.host === url.host) return true;
    } catch {}
  }
  return false;
}

/**
 * The URL if the library may fetch it, otherwise null. A book's text address comes from a
 * source's answer, so it is checked here before anything is requested: the server is never
 * sent to an address outside the sources.
 */
export function safeUrl(raw: string, relativeTo?: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw, relativeTo);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (onOverride(url)) return url;
  if (!onSourceDomain(url)) return null;
  if (url.protocol === "http:" && !url.port) url.protocol = "https:";
  if (url.protocol !== "https:" || (url.port && url.port !== "443")) return null;
  return url;
}

/** For a cover: the address as text when it is one of the sources', otherwise null. */
export const safeImage = (raw: string | null | undefined) => (raw ? (safeUrl(raw)?.toString() ?? null) : null);

/** Fetches from a source, following redirects only while they stay inside the sources. */
export async function fetchSource(address: string, options: { timeoutMs: number; accept?: string; signal?: AbortSignal }): Promise<Response> {
  const timeout = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  let url = safeUrl(address);
  for (let hop = 0; hop < 6; hop++) {
    if (!url) throw new SourceError("That address is not one of the library's sources.");
    let response: Response;
    try {
      response = await fetch(url, { headers: { ...HEADERS, Accept: options.accept ?? "*/*" }, redirect: "manual", signal, cache: "no-store" });
    } catch {
      throw new SourceError("The source could not be reached.");
    }
    if (response.status < 300 || response.status >= 400 || response.status === 304) return response;
    const next = response.headers.get("location");
    await response.body?.cancel().catch(() => {});
    if (!next) throw new SourceError("The source sent a redirect with no address.");
    url = safeUrl(next, url.toString());
  }
  throw new SourceError("The source redirected too many times.");
}

/** The body as text, in the character set the source names, cut at `limit` bytes. */
export async function readText(response: Response, limit = MAX_BYTES): Promise<{ text: string; cut: boolean }> {
  const charset = /charset\s*=\s*"?([\w-]+)/i.exec(response.headers.get("content-type") ?? "")?.[1] ?? "utf-8";
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  if (!response.body) return { text: "", cut: false };
  const reader = response.body.getReader();
  let text = "";
  let bytes = 0;
  let cut = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
      if (bytes >= limit) {
        cut = true;
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } catch {
    throw new SourceError("The source stopped answering part-way through.");
  }
  return { text: text + decoder.decode(), cut };
}

/** JSON from a source. Anything but a 200 with JSON in it is a failure of the source. */
export async function getJson(address: string, timeoutMs: number, signal?: AbortSignal): Promise<{ status: number; data: unknown }> {
  const response = await fetchSource(address, { timeoutMs, accept: "application/json", signal });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    return { status: response.status, data: null };
  }
  const { text } = await readText(response, 8 * 1024 * 1024);
  try {
    return { status: response.status, data: JSON.parse(text) };
  } catch {
    throw new SourceError("The source did not answer with JSON.");
  }
}

// ── small helpers the connectors share ──────────────────────────────────────

export const clean = (value: string, max = 300) => value.replace(/\s+/g, " ").trim().slice(0, max);

const LANGUAGES: Record<string, string> = {
  english: "en", eng: "en", portuguese: "pt", por: "pt", "português": "pt", french: "fr", fre: "fr", fra: "fr", spanish: "es", spa: "es",
  german: "de", ger: "de", deu: "de", italian: "it", ita: "it", latin: "la", lat: "la", dutch: "nl", dut: "nl", nld: "nl", greek: "el", gre: "el",
  russian: "ru", rus: "ru", chinese: "zh", chi: "zh", zho: "zh", japanese: "ja", jpn: "ja",
};
/** A two-letter language code from whatever the source gives ("eng", "English", "pt-BR"), or null. */
export function languageCode(value: unknown): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return null;
  const v = first.trim().toLowerCase();
  if (/^[a-z]{2}(?:[-_][a-z]{2,4})?$/.test(v)) return v.slice(0, 2);
  return LANGUAGES[v] ?? null;
}

/** "Austen, Jane, 1775-1817" → "Jane Austen". */
export function personName(value: string): string {
  const parts = value
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^\d{3,4}\??\s*-|^-?\s*\d{3,4}\??$|^(?:b\.|d\.|fl\.|ca\.)\s*\d|^\d+(?:st|nd|rd|th) cent/i.test(p) && !/^\d/.test(p));
  // "Marcus Aurelius, Emperor of Rome" is a name and a title, not a surname and a first name.
  if (parts.length >= 2 && !/\b(?:of|emperor|saint|king|queen|pope|bishop|baron|sir|lord|earl|graf|duke|count)\b/i.test(parts[1])) return clean(`${parts[1]} ${parts[0]}`, 120);
  return clean(parts[0] ?? "", 120);
}

export function authorsLine(names: string[]): string | null {
  const line = names.map(personName).filter(Boolean).slice(0, 2).join(", ");
  return line ? line.slice(0, 200) : null;
}

export function yearOf(value: unknown): number | null {
  const first = Array.isArray(value) ? value[0] : value;
  const m = /\b(\d{4})\b/.exec(typeof first === "number" ? String(first) : typeof first === "string" ? first : "");
  if (!m) return null;
  const year = Number(m[1]);
  return year >= 1000 && year <= 2100 ? year : null;
}
