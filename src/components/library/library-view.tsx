"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { BookCover } from "@/components/library/book-cover";
import { BookLink } from "@/components/library/book-link";
import { MyBooks } from "@/components/library/my-books";
import { dropBook } from "@/components/library/fall";
import { EmptyState } from "@/components/ui/card";
import { Input, Notice } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { removeFromReadingList } from "@/lib/library/actions";
import { bookFromPosition, readerHref } from "@/lib/library/cover";
import { loadBookText, rememberBook } from "@/lib/library/load-text";
import { LIBRARY_SOURCES, type LibraryBook, type LibrarySearchResponse, type LibrarySource, type ReadingPosition } from "@/lib/library/types";

type Shelf = { title: string; books: LibraryBook[] };
type Search = { status: "idle" } | { status: "loading" } | { status: "error" } | { status: "done"; results: LibraryBook[]; failed: LibrarySource[] };

const sourceName = (id: LibrarySource) => LIBRARY_SOURCES.find((s) => s.id === id)?.name ?? id;
const MIN_QUERY = 2;

export function LibraryView({ shelves, reading, myBooks, initialQuery, initialPortuguese = false, bookLimit }: { shelves: Shelf[]; reading: ReadingPosition[]; /** The person's own books, or null where they are not available yet. */ myBooks: LibraryBook[] | null; initialQuery: string; /** The search starts kept to books in Portuguese. */ initialPortuguese?: boolean; /** How many books of their own this person may keep. */ bookLimit?: number }) {
  const t = useT();
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [source, setSource] = useState<LibrarySource | "all">("all");
  const [portuguese, setPortuguese] = useState(initialPortuguese);
  const [search, setSearch] = useState<Search>(initialQuery.trim().length >= MIN_QUERY ? { status: "loading" } : { status: "idle" });
  const [removing, startRemoving] = useTransition();
  const [removeFailed, setRemoveFailed] = useState(false);
  const timer = useRef(0);
  const request = useRef<AbortController | null>(null);
  const falling = useRef(false);

  const ask = useCallback(async (text: string, from: LibrarySource | "all", pt: boolean) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch(`/api/library/search?q=${encodeURIComponent(text)}${from === "all" ? "" : `&source=${from}`}${pt ? "&lang=pt" : ""}`, { signal: controller.signal, headers: { Accept: "application/json" } });
      const body = (await response.json().catch(() => null)) as LibrarySearchResponse | null;
      if (controller.signal.aborted) return;
      if (!response.ok || !body || !Array.isArray(body.results)) setSearch({ status: "error" });
      else setSearch({ status: "done", results: body.results, failed: Array.isArray(body.failed) ? body.failed : [] });
    } catch {
      if (!controller.signal.aborted) setSearch({ status: "error" });
    }
  }, []);

  const run = useCallback(
    (raw: string, from: LibrarySource | "all", pt: boolean) => {
      window.clearTimeout(timer.current);
      const text = raw.trim();
      // The address keeps the search, so coming back from a book returns to the same results.
      window.history.replaceState(null, "", text ? `/library?q=${encodeURIComponent(text)}${pt ? "&lang=pt" : ""}` : "/library");
      if (text.length < MIN_QUERY) {
        request.current?.abort();
        setSearch({ status: "idle" });
        return;
      }
      setSearch({ status: "loading" });
      void ask(text, from, pt);
    },
    [ask],
  );

  // A search that arrives in the address (from a challenge's "Read it in the Library") runs once on arrival.
  useEffect(() => {
    const text = initialQuery.trim();
    if (text.length >= MIN_QUERY) timer.current = window.setTimeout(() => void ask(text, "all", initialPortuguese), 0);
    return () => {
      window.clearTimeout(timer.current);
      request.current?.abort();
    };
  }, [initialQuery, initialPortuguese, ask]);

  const near = useCallback((book: LibraryBook) => router.prefetch(readerHref(book.id)), [router]);

  const open = useCallback(
    (book: LibraryBook, cover: HTMLElement) => {
      if (falling.current) return;
      falling.current = true;
      window.setTimeout(() => (falling.current = false), 4000);
      const href = readerHref(book.id);
      // The reader's page and the book's text are asked for now, so the fall covers the wait.
      rememberBook(book);
      router.prefetch(href);
      void loadBookText(book.id).catch(() => undefined);
      dropBook(cover, book.id, t("Opening…"), () => router.push(href));
    },
    [router, t],
  );

  const chips: { id: LibrarySource | "all"; name: string }[] = [{ id: "all", name: t("All libraries") }, ...LIBRARY_SOURCES.map((s) => ({ id: s.id, name: s.name }))];
  const searching = search.status !== "idle";
  const asking = searching || query.trim().length >= MIN_QUERY;

  return (
    <div className="space-y-10">
      <section aria-label={t("Search the free libraries")}>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            run(query, source, portuguese);
          }}
        >
          <label htmlFor="library-search" className="mb-1.5 block text-sm font-medium text-ink">
            {t("Search the free libraries")}
          </label>
          <Input
            id="library-search"
            type="search"
            data-library-search=""
            value={query}
            maxLength={80}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={t("A title or an author")}
            className="max-w-xl"
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => run(next, source, portuguese), 450);
            }}
          />
          {/* Which library to ask only matters once there is something to ask. */}
          {asking ? (
            <div role="group" aria-label={t("Which library")} className="tabs-scroll -mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0">
              {chips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  data-library-source={chip.id}
                  aria-pressed={source === chip.id}
                  onClick={() => {
                    setSource(chip.id);
                    if (query.trim().length >= MIN_QUERY) run(query, chip.id, portuguese);
                  }}
                  className={cn(
                    "h-9 shrink-0 rounded-[8px] border px-3 text-sm transition-colors",
                    source === chip.id ? "border-line-strong bg-surface-2 font-medium text-ink" : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  {chip.name}
                </button>
              ))}
              <button
                type="button"
                data-library-language="pt"
                aria-pressed={portuguese}
                onClick={() => {
                  setPortuguese(!portuguese);
                  if (query.trim().length >= MIN_QUERY) run(query, source, !portuguese);
                }}
                className={cn(
                  "ml-1.5 h-9 shrink-0 rounded-[8px] border px-3 text-sm transition-colors",
                  portuguese ? "border-line-strong bg-surface-2 font-medium text-ink" : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
                )}
              >
                {t("Only in Portuguese")}
              </button>
            </div>
          ) : null}
        </form>

        {searching ? (
          <div className="mt-6" data-library-results="" data-status={search.status} aria-busy={search.status === "loading"}>
            <h2 className="mb-4 text-base font-semibold tracking-tight text-ink">{t("Results")}</h2>
            {search.status === "loading" ? (
              <div role="status" aria-label={t("Searching the libraries")} className="grid animate-pulse grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="lib-skeleton" />
                ))}
              </div>
            ) : search.status === "error" ? (
              <Notice tone="info">{t("The library search is not answering right now. The shelves below still open.")}</Notice>
            ) : (
              <>
                {search.failed.length ? (
                  <p data-library-failed="" role="status" className="mb-4 rounded-[10px] border border-line bg-surface-2 px-3.5 py-3 text-sm text-ink-muted">
                    {t.n(search.failed.length, "{names} did not answer just now. Results from the other libraries are shown.", "These libraries did not answer just now: {names}. Results from the others are shown.", {
                      names: search.failed.map(sourceName).join(", "),
                    })}
                  </p>
                ) : null}
                {search.results.length ? (
                  <ul className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6">
                    {search.results.map((book) => (
                      <li key={book.id} className="min-w-0">
                        <BookLink book={book} onOpen={open} onNear={near}>
                          <BookCover title={book.title} author={book.author} cover={book.cover} />
                        </BookLink>
                        <p className="mt-2.5 line-clamp-2 text-sm font-medium leading-snug text-ink" data-keep-language="">{book.title}</p>
                        {book.author ? <p className="mt-0.5 truncate text-xs text-ink-muted">{book.author}</p> : null}
                        <p className="mt-0.5 truncate text-xs text-ink-faint">{sourceName(book.source)}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title={t("No books found")} body={t("Try the title alone, or the author’s name, or look in all libraries.")} />
                )}
              </>
            )}
          </div>
        ) : null}
      </section>

      {reading.length ? (
        <section aria-labelledby="library-continue">
          <h2 id="library-continue" className="mb-4 text-base font-semibold tracking-tight text-ink">
            {t("Continue reading")}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-reading-list="">
            {reading.map((place) => {
              const book = bookFromPosition(place);
              const percent = Math.max(0, Math.min(100, Math.round(place.percent)));
              return (
                <li key={place.bookId} className="flex gap-3.5 rounded-[14px] border border-line bg-surface p-3.5" data-reading={place.bookId}>
                  <BookLink book={book} onOpen={open} onNear={near} className="w-14 shrink-0 self-start">
                    <BookCover title={book.title} author={book.author} cover={book.cover} />
                  </BookLink>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-ink" data-keep-language="">{place.title}</p>
                    {place.author ? <p className="mt-0.5 truncate text-xs text-ink-muted">{place.author}</p> : null}
                    <div className="mt-auto pt-3">
                      <div className="flex items-center gap-3">
                        <div className="h-1 flex-1 overflow-hidden rounded-[2px] bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t("How far you are in {title}", { title: place.title })} data-keep-language="">
                          <div className="h-full origin-left bg-primary" style={{ transform: `scaleX(${percent / 100})` }} />
                        </div>
                        <span className="text-xs tabular-nums text-ink-muted">{place.finishedAt ? t("Finished") : `${t.num(percent)}%`}</span>
                      </div>
                      <button
                        type="button"
                        disabled={removing}
                        onClick={() =>
                          startRemoving(async () => {
                            const result = await removeFromReadingList(place.bookId).catch(() => ({ ok: false as const }));
                            setRemoveFailed(!result.ok);
                            if (result.ok) router.refresh();
                          })
                        }
                        className="-ml-1 mt-1.5 rounded-[8px] px-1 py-1 text-xs text-ink-faint transition-colors hover:text-ink disabled:opacity-50"
                        aria-label={t("Take {title} off your list", { title: place.title })}
                        data-keep-language="label"
                      >
                        {t("Take off the list")}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {removeFailed ? <p className="mt-3 text-sm text-ink-muted" role="status">{t("That book could not be taken off the list just now.")}</p> : null}
        </section>
      ) : null}

      {myBooks ? <MyBooks books={myBooks} onOpen={open} onNear={near} limit={bookLimit} /> : null}

      {shelves.length ? (
        shelves.map((shelf) => (
          <section key={shelf.title} aria-label={t(shelf.title)} data-shelf="">
            <h2 className="mb-3 text-base font-semibold tracking-tight text-ink">{t(shelf.title)}</h2>
            <div className="lib-shelf">
              <ul className="lib-shelf-row tabs-scroll">
                {shelf.books.map((book) => (
                  <li key={book.id}>
                    <BookLink book={book} onOpen={open} onNear={near}>
                      <BookCover title={book.title} author={book.author} cover={book.cover} />
                    </BookLink>
                  </li>
                ))}
              </ul>
              <div className="lib-shelf-board" aria-hidden />
            </div>
          </section>
        ))
      ) : (
        <EmptyState title={t("The shelves are empty for now")} body={t("Search above to find a book in the free libraries.")} />
      )}

      <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
        {t.rich("These are free books in the public domain, from <g>Project Gutenberg</g>, <a>Internet Archive</a>, <o>Open Library</o> and <w>Wikisource</w>.", {
          g: (c) => <SourceLink key="g" href={LIBRARY_SOURCES[0].site}>{c}</SourceLink>,
          a: (c) => <SourceLink key="a" href={LIBRARY_SOURCES[1].site}>{c}</SourceLink>,
          o: (c) => <SourceLink key="o" href={LIBRARY_SOURCES[2].site}>{c}</SourceLink>,
          w: (c) => <SourceLink key="w" href={LIBRARY_SOURCES[3].site}>{c}</SourceLink>,
        })}
      </p>
    </div>
  );
}

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink-muted">
      {children}
    </a>
  );
}
