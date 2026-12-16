import "server-only";

import { fetchJson, openLibraryBase, ProviderError, type Activity } from "./providers";

// Open Library asks automated clients to identify themselves. Nothing about the person is sent.
const HEADERS = { "User-Agent": "ASCEND (reading integration)", Accept: "application/json" };

export const OL_USERNAME = /^[A-Za-z0-9_-]{2,60}$/;

type Entry = { work?: { title?: string; key?: string; author_names?: string[] }; logged_date?: string };
type Shelf = { reading_log_entries?: Entry[] };

/** Why a shelf could not be read, in words for the person. */
export class ShelfError extends Error {}

async function shelfPage(username: string, page: number): Promise<Entry[]> {
  const { status, data } = await fetchJson<Shelf>(`${openLibraryBase()}/people/${encodeURIComponent(username)}/books/already-read.json?page=${page}`, { headers: HEADERS }, "Open Library");
  if (status === 404) throw new ShelfError("Open Library has no account with that username.");
  if (status === 401 || status === 403) throw new ShelfError("That reading log is private. In Open Library, open Settings → Privacy and make your reading log public, then try again.");
  if (status !== 200 || !data) throw new ProviderError("Open Library did not return the reading log.");
  return data.reading_log_entries ?? [];
}

/** Confirms the username exists and its "Already read" shelf is public. */
export async function checkShelf(username: string): Promise<void> {
  await shelfPage(username, 1);
}

/** Books on the "Already read" shelf, newest first, back to `since`. */
export async function finishedBooks(username: string, since: Date): Promise<Activity[]> {
  const out: Activity[] = [];
  for (let page = 1; page <= 5; page++) {
    const entries = await shelfPage(username, page);
    let older = false;
    for (const e of entries) {
      const key = e.work?.key;
      const title = e.work?.title?.trim();
      // logged_date looks like "2026/12/16, 08:15:00".
      const m = e.logged_date?.match(/^(\d{4})\/(\d{2})\/(\d{2})/);
      if (!key || !title || !m) continue;
      const day = `${m[1]}-${m[2]}-${m[3]}`;
      if (new Date(day) < new Date(since.toISOString().slice(0, 10))) {
        older = true;
        continue;
      }
      const author = e.work?.author_names?.filter(Boolean).slice(0, 2).join(", ");
      out.push({ external_id: key, kind: "book", title: (author ? `${title} — ${author}` : title).slice(0, 200), occurred_on: day });
    }
    if (older || entries.length === 0) break;
  }
  return out;
}

export type BookResult = { key: string; title: string; author: string; year: number | null; cover: string | null };

export async function searchBooks(query: string): Promise<BookResult[]> {
  const q = new URLSearchParams({ q: query, limit: "8", fields: "key,title,author_name,first_publish_year,cover_i" });
  const { status, data } = await fetchJson<{ docs?: { key?: string; title?: string; author_name?: string[]; first_publish_year?: number; cover_i?: number }[] }>(`${openLibraryBase()}/search.json?${q}`, { headers: HEADERS }, "Open Library");
  if (status !== 200 || !data) throw new ProviderError("Open Library search is not answering right now.");
  return (data.docs ?? [])
    .filter((d) => d.key && d.title)
    .map((d) => ({
      key: d.key!,
      title: d.title!.slice(0, 200),
      author: (d.author_name ?? []).slice(0, 2).join(", ").slice(0, 200),
      year: d.first_publish_year ?? null,
      cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-S.jpg` : null,
    }));
}
