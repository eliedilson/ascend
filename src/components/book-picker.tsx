"use client";

import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/field";
import { useLowData } from "@/lib/data-saver/client";
import { useT } from "@/lib/i18n/client";

export type PickedBook = { title: string; author: string };
type Book = { key: string; title: string; author: string; year: number | null; cover: string | null };

/** Looks a book up in Open Library so its title and author are the real ones. Typing by hand always works too. */
export function BookPicker({ id, onPick, label }: { id: string; onPick: (book: PickedBook) => void; label?: string }) {
  const low = useLowData();
  const t = useT();
  const [q, setQ] = useState("");
  const [books, setBooks] = useState<Book[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) return;
    const run = ++latest.current;
    const timer = setTimeout(async () => {
      setBusy(true);
      const response = await fetch(`/api/books/search?q=${encodeURIComponent(text)}`).catch(() => null);
      const body = response ? ((await response.json().catch(() => null)) as { books?: Book[]; error?: string } | null) : null;
      if (run !== latest.current) return;
      setBusy(false);
      if (!response?.ok || !body?.books) {
        setBooks(null);
        return setNote(body?.error ?? t("Book search is not answering right now. You can still type the title yourself."));
      }
      setNote(body.books.length ? null : t("No book found with that title. You can type it yourself below."));
      setBooks(body.books);
    }, 400);
    return () => clearTimeout(timer);
  }, [q, t]);

  const short = q.trim().length < 3;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label ?? t("Find the book")} <span className="font-normal text-ink-faint">{t("(optional)")}</span>
      </label>
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
        <Input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} placeholder={t("Search by title or author")} className="pl-9!" autoComplete="off" aria-describedby={`${id}-status`} />
      </div>
      <p id={`${id}-status`} className="mt-1.5 text-xs text-ink-faint" aria-live="polite">
        {short ? t("Search by Open Library.") : busy ? t("Searching…") : (note ?? t("Pick the right edition’s title, or keep typing."))}
      </p>
      {!short && books?.length ? (
        <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto rounded-[10px] border border-line" aria-label={t("Books found")}>
          {books.map((b) => (
            <li key={b.key}>
              <button
                type="button"
                onClick={() => {
                  onPick({ title: b.title, author: b.author });
                  setQ("");
                  setBooks(null);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-surface-2"
              >
                {b.cover && !low ? (
                  // eslint-disable-next-line @next/next/no-img-element -- small remote cover, not worth an image pipeline
                  <img src={b.cover} alt="" width={28} height={42} loading="lazy" className="h-[42px] w-7 shrink-0 rounded-[3px] bg-surface-3 object-cover" />
                ) : (
                  <span className="h-[42px] w-7 shrink-0 rounded-[3px] bg-surface-3" aria-hidden />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink">{b.title}</span>
                  <span className="block truncate text-xs text-ink-faint">
                    {b.author || t("Unknown author")}
                    {b.year ? ` · ${b.year}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
