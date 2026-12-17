"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useTransition } from "react";
import { AddBookDialog } from "@/components/library/add-book-dialog";
import { BookCover } from "@/components/library/book-cover";
import { BookLink } from "@/components/library/book-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import { removeUserBook } from "@/lib/library/actions";
import { uploadIdOf, type LibraryBook } from "@/lib/library/types";
import { MAX_USER_BOOKS } from "@/lib/library/upload/shared";

/**
 * The person's own books: a shelf like the others, a way to add one, and a list to remove
 * them from. Private to the person; nothing here is shown to anyone else.
 */
export function MyBooks({ books, onOpen, onNear }: { books: LibraryBook[]; onOpen: (book: LibraryBook, cover: HTMLElement) => void; onNear: (book: LibraryBook) => void }) {
  const t = useT();
  const router = useRouter();
  const section = useRef<HTMLElement>(null);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [removing, startRemoving] = useTransition();

  const closeDialog = useCallback(() => {
    setAdding(false);
    // Focus goes back to where the dialog was opened from.
    window.setTimeout(() => section.current?.querySelector<HTMLElement>("[data-add-book]")?.focus(), 0);
  }, []);
  const added = useCallback(() => {
    closeDialog();
    router.refresh();
  }, [closeDialog, router]);

  const remove = (book: LibraryBook) => {
    const id = uploadIdOf(book.id);
    if (!id) return;
    startRemoving(async () => {
      const result = await removeUserBook(id).catch(() => ({ ok: false as const, error: t("That book could not be removed. Try again.") }));
      setFailed(result.ok ? null : result.error);
      setAsking(null);
      if (result.ok) router.refresh();
    });
  };

  const add = (
    <Button variant="secondary" size="sm" className="max-sm:h-11" data-add-book="" aria-haspopup="dialog" onClick={() => setAdding(true)}>
      {t("Add a book")}
    </Button>
  );

  return (
    <section ref={section} aria-labelledby="library-my-books" data-my-books="">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="library-my-books" className="text-base font-semibold tracking-tight text-ink">
          {t("My books")}
        </h2>
        {books.length ? (
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" className="max-sm:h-11" aria-expanded={managing} aria-controls="library-my-books-manage" data-books-manage="" onClick={() => setManaging((v) => !v)}>
              {managing ? t("Done") : t("Manage")}
            </Button>
            {add}
          </div>
        ) : null}
      </div>

      {books.length ? (
        <>
          <div className="lib-shelf">
            <ul className="lib-shelf-row tabs-scroll">
              {books.map((book) => (
                <li key={book.id}>
                  <BookLink book={book} onOpen={onOpen} onNear={onNear}>
                    <BookCover title={book.title} author={book.author} cover={book.cover} />
                  </BookLink>
                </li>
              ))}
            </ul>
            <div className="lib-shelf-board" aria-hidden />
          </div>
          <p className="mt-3 text-xs text-ink-faint">{t("Only you can see these books.")}</p>

          {managing ? (
            <ul id="library-my-books-manage" className="mt-4 divide-y divide-line rounded-[10px] border border-line bg-surface" data-books-list="">
              {books.map((book) => (
                <li key={book.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3.5 py-2.5" data-book-row={book.id}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{book.title}</p>
                    {book.author ? <p className="truncate text-xs text-ink-muted">{book.author}</p> : null}
                  </div>
                  {asking === book.id ? (
                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("Remove {title}?", { title: book.title })}>
                      <span className="text-xs text-ink-muted">{t("Remove it, and your place in it?")}</span>
                      <Button variant="danger" size="sm" className="max-sm:h-11" disabled={removing} data-book-remove-confirm="" onClick={() => remove(book)}>
                        {t("Remove")}
                      </Button>
                      <Button variant="ghost" size="sm" className="max-sm:h-11" disabled={removing} onClick={() => setAsking(null)}>
                        {t("Keep")}
                      </Button>
                    </div>
                  ) : (
                    <Button variant="ghost" size="sm" className="max-sm:h-11" disabled={removing} data-book-remove="" aria-label={t("Remove {title}", { title: book.title })} onClick={() => setAsking(book.id)}>
                      {t("Remove")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {failed ? (
            <p className="mt-3 text-sm text-ink-muted" role="status">
              {failed}
            </p>
          ) : null}
        </>
      ) : (
        <EmptyState title={t("No books of your own yet")} body={t("Add an EPUB, a PDF or a text file and read it here, like any book on the shelves. It stays private to you.")} action={add} />
      )}

      {adding ? <AddBookDialog full={books.length >= MAX_USER_BOOKS} onClose={closeDialog} onAdded={added} /> : null}
    </section>
  );
}
