"use client";

import { CloudOff, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import type { LibraryText } from "@/lib/library/types";
import { forgetBook, keepBook, keptBook } from "@/lib/offline/store";

/** In the reader: keeps this book's text on the phone so it can be read without a connection, or lets it go. */
export function KeepBook({ text, userId, className }: { text: LibraryText | null; userId: string; className?: string }) {
  const t = useT();
  const id = text?.book.id ?? null;
  const [kept, setKept] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    if (id) void keptBook(id).then((b) => live && setKept(Boolean(b && b.user === userId)));
    return () => {
      live = false;
    };
  }, [id, userId]);

  const toggle = async () => {
    if (!text) return;
    setFailed(false);
    try {
      if (kept) await forgetBook(text.book.id);
      else await keepBook({ id: text.book.id, user: userId, title: text.book.title, author: text.book.author, keptAt: new Date().toISOString(), text });
      setKept(!kept);
    } catch {
      setFailed(true);
    }
  };

  return (
    <button
      type="button"
      className={cn(className, kept ? "text-primary" : undefined)}
      aria-pressed={kept}
      aria-label={failed ? t("This book could not be kept: the phone’s storage is full or switched off.") : kept ? t("Kept on this device for reading offline. Tap to remove it.") : t("Keep on this device to read offline")}
      title={failed ? t("This book could not be kept: the phone’s storage is full or switched off.") : kept ? t("Kept on this device for reading offline. Tap to remove it.") : t("Keep on this device to read offline")}
      disabled={!text}
      onClick={toggle}
      data-keep-book={failed ? "failed" : kept ? "kept" : "no"}
    >
      {kept ? <CloudOff size={17} aria-hidden /> : <Download size={17} aria-hidden />}
    </button>
  );
}
