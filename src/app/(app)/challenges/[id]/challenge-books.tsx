"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { BookCover } from "@/components/library/book-cover";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { chooseChallengeBook, removeChallengeBook } from "@/lib/library/actions";
import { readerHref } from "@/lib/library/cover";
import type { ChallengeBook, ReadingCount, SuggestedBook } from "@/lib/reading";

/**
 * The books of a reading challenge: the ones the person chose, each with a way straight into
 * the reader, and a short list to choose from. Reading a chosen book counts on the challenge.
 */
export function ChallengeBooks({ id, counts, chosen, suggested, editable }: { id: string; counts: ReadingCount; chosen: ChallengeBook[]; suggested: SuggestedBook[]; editable: boolean }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (book: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setError(null);
    setBusy(book);
    start(async () => {
      const result = await action();
      if (!result.ok) setError(result.error);
      setBusy(null);
    });
  };
  const language = (code: string | null) => (code && code !== t.locale ? (code === "en" ? t("In English") : code === "pt" ? t("In Portuguese") : null) : null);

  return (
    <div data-challenge-books={counts}>
      <p className="-mt-2 text-sm leading-relaxed text-ink-muted">
        {counts === "book"
          ? t("Choose what you will read. A chosen book counts by itself when you finish it in the Library.")
          : t("Choose what you will read. Each chapter you read of a chosen book in the Library counts by itself.")}
      </p>

      {chosen.length ? (
        <ul className="mt-4 space-y-2" aria-label={t("Books you chose")} data-chosen-books>
          {chosen.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-[10px] bg-surface-2/60 p-3" data-chosen-book={b.id} data-keep-language="">
              <BookCover title={b.title} author={b.author} cover={b.cover} className="w-11 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{b.title}</p>
                {b.author ? <p className="truncate text-xs text-ink-muted">{b.author}</p> : null}
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={b.percent} aria-label={t("{n}% read", { n: b.percent })}>
                  <div className="h-full rounded-full" style={{ width: `${b.percent}%`, background: "var(--text-muted)" }} />
                </div>
                <p className="mt-1.5 text-xs text-ink-faint" data-book-state="">
                  {b.finished
                    ? counts === "book" && b.counted
                      ? t("Finished and counted")
                      : t("Finished")
                    : b.started
                      ? t("{n}% read", { n: b.percent })
                      : t("Not started")}
                  {counts === "chapter" && b.counted ? ` · ${t.n(b.counted, "{n} chapter counted", "{n} chapters counted")}` : null}
                </p>
              </div>
              <div className="flex w-full items-center justify-end gap-1 sm:w-auto">
              <Link href={readerHref(b.id)} prefetch={false} className={buttonClass(b.finished ? "ghost" : "secondary", "sm")} data-read-book="">
                {b.finished ? t("Read again") : b.started ? t("Continue") : t("Start reading")}
              </Link>
              {editable ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(b.id, () => removeChallengeBook(id, b.id))}
                  aria-label={t("Take {title} off this challenge", { title: b.title })}
                  className="grid size-9 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-3 hover:text-ink disabled:opacity-50"
                  data-remove-book=""
                >
                  <X size={15} aria-hidden />
                </button>
              ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}

      {editable && suggested.length ? (
        <div className="mt-5" data-suggested-books>
          <h3 className="text-sm font-medium text-ink">{chosen.length ? t("Add another") : t("Suggestions for you")}</h3>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {suggested.map((b) => {
              const tag = b.mine ? t("In your books") : language(b.language);
              return (
                <li key={b.id} className="flex items-center gap-3 rounded-[10px] bg-surface-2/60 p-3" data-suggested-book={b.id} data-keep-language="">
                  <BookCover title={b.title} author={b.author} cover={b.cover} className="w-11 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-ink">{b.title}</p>
                    {b.author ? <p className="truncate text-xs text-ink-muted">{b.author}</p> : null}
                    {tag ? (
                      <p className="mt-1 text-xs text-ink-faint" data-book-tag="">
                        {tag}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pending}
                    onClick={() => run(b.id, () => chooseChallengeBook(id, { bookId: b.id, title: b.title, author: b.author, cover: b.cover, source: b.source }))}
                    aria-label={t("Choose {title}", { title: b.title })}
                    data-choose-book=""
                  >
                    {busy === b.id ? t("Adding…") : t("Choose")}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {editable ? (
        <p className="mt-4 text-sm leading-relaxed text-ink-muted" data-books-more>
          {t("Looking for something else? Open any book in the Library, or add your own, and it will be offered here.")}{" "}
          <Link href="/library" className="text-primary hover:underline">
            {t("Open the Library")}
          </Link>
          {". "}
          {t("A book read on paper is logged by hand below.")}
        </p>
      ) : null}
    </div>
  );
}
