"use client";

import Link from "next/link";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { readerHref } from "@/lib/library/cover";
import type { LibraryBook } from "@/lib/library/types";

/** A cover that opens its book: it falls off the shelf and the reader catches it. */
export function BookLink({ book, onOpen, onNear, className, children }: { book: LibraryBook; onOpen: (book: LibraryBook, cover: HTMLElement) => void; onNear: (book: LibraryBook) => void; className?: string; children: ReactNode }) {
  const t = useT();
  const open = (element: HTMLElement) => onOpen(book, element.querySelector<HTMLElement>("[data-book-cover]") ?? element);
  return (
    <Link
      href={readerHref(book.id)}
      prefetch={false}
      data-book={book.id}
      data-keep-language=""
      aria-label={book.author ? t("Read {title}, by {author}", { title: book.title, author: book.author }) : t("Read {title}", { title: book.title })}
      title={book.title}
      className={cn("lib-book-link", className)}
      onPointerEnter={() => onNear(book)}
      onFocus={() => onNear(book)}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        // A new tab or window opens the reader the ordinary way.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        open(event.currentTarget);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLAnchorElement>) => {
        if (event.key !== " ") return;
        event.preventDefault();
        open(event.currentTarget);
      }}
    >
      {children}
    </Link>
  );
}
