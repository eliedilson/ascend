"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { BookCover } from "@/components/library/book-cover";
import { premiumLink } from "@/components/premium/premium-note";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { addUserBook } from "@/lib/library/actions";
import { storedTextJson } from "@/lib/library/stored-text";
import { MAX_UPLOAD_AUTHOR, MAX_UPLOAD_TITLE, MAX_USER_BOOKS, parseBookFile, UploadError, type ParsedUpload, type UploadProblem, type UploadProgress } from "@/lib/library/upload";
import { createClient } from "@/lib/supabase/client";

type Step = "pick" | "reading" | "confirm" | "saving";
type Failure = { message: string; retry: "save" | "pick"; /** Refused because of the limit without premium: a link to premium is shown. */ premium?: boolean };

const ACCEPT = ".epub,.pdf,.txt,application/epub+zip,application/pdf,text/plain";

function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Adds a book of the person's own. The file is read here, on the device; what is sent is
 * its text and a cover picture, to the person's private folder. The dialog walks through
 * choosing the file, reading it, checking its name, and putting it on the shelf.
 */
export function AddBookDialog({ full, limit = MAX_USER_BOOKS, premium = false, onClose, onAdded }: { /** The person already has as many books as they may keep. */ full: boolean; /** How many that is, for this person. */ limit?: number; /** The limit is the one without premium: say so, with a link. */ premium?: boolean; onClose: () => void; onAdded: () => void }) {
  const t = useT();
  const heading = useId();
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const bookId = useRef("");
  const [step, setStep] = useState<Step>("pick");
  const [progress, setProgress] = useState<UploadProgress>({ stage: "reading" });
  const [failure, setFailure] = useState<Failure | null>(null);
  const [book, setBook] = useState<ParsedUpload | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [over, setOver] = useState(false);
  const busy = step === "saving";

  const problem = useCallback(
    (code: UploadProblem): string => {
      if (code === "too-big") return t("That file is larger than 20 MB. Choose a smaller one.");
      if (code === "unsupported") return t("That kind of file cannot be added. Choose an EPUB, a PDF or a plain text file.");
      if (code === "scanned") return t("This PDF is made of pictures of pages, with no text to read. Only a PDF with real text can be added.");
      if (code === "protected") return t("This EPUB is copy-protected, so it cannot be opened here.");
      if (code === "locked") return t("This PDF is locked with a password, so it cannot be opened here.");
      if (code === "empty") return t("No text was found in that file.");
      return t("That file could not be read as a book.");
    },
    [t],
  );

  // The cover preview is a picture held by this page: let go of it when it changes or the dialog closes.
  useEffect(() => {
    if (!book?.cover) return;
    const url = URL.createObjectURL(book.cover);
    const shown = window.setTimeout(() => setCover(url), 0);
    return () => {
      window.clearTimeout(shown);
      setCover(null);
      URL.revokeObjectURL(url);
    };
  }, [book]);

  // Focus goes into the dialog when it opens, and to the first field of each step.
  useEffect(() => {
    const first = panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current;
    first?.focus({ preventScroll: true });
  }, [step, failure]);

  // A parse still running when the dialog closes is ignored.
  useEffect(() => {
    const counter = run;
    return () => {
      counter.current++;
    };
  }, []);

  const read = useCallback(
    async (file: File) => {
      const mine = ++run.current;
      setFailure(null);
      setBook(null);
      bookId.current = "";
      setProgress({ stage: "reading" });
      setStep("reading");
      try {
        const parsed = await parseBookFile(file, {
          onProgress: (next) => {
            if (mine === run.current) setProgress(next);
          },
          partTitle: (n) => t("Part {n}", { n }),
          cutNote: t("This book is very long, so only the first part of it is kept here."),
        });
        if (mine !== run.current) return;
        setBook(parsed);
        setTitle(parsed.title);
        setAuthor(parsed.author ?? "");
        setStep("confirm");
      } catch (error) {
        if (mine !== run.current) return;
        setFailure({ message: problem(error instanceof UploadError ? error.problem : "unreadable"), retry: "pick" });
        setStep("pick");
      }
    },
    [problem, t],
  );

  const save = useCallback(async () => {
    if (!book || !title.trim()) return;
    setFailure(null);
    setStep("saving");
    const failed = (message: string, premium = false) => {
      setFailure({ message, retry: "save", premium });
      setStep("confirm");
    };
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return failed(t("Your session has expired. Sign in again."));
      // The same id on a second try, so a half-finished first try is simply written over.
      const id = (bookId.current ||= newId());
      const folder = `${auth.user.id}/${id}`;
      const storage = supabase.storage.from("books");
      const text = new TextEncoder().encode(storedTextJson(book.chapters));
      const sent = await storage.upload(`${folder}/text.json`, text.buffer as ArrayBuffer, { contentType: "application/json", upsert: true });
      if (sent.error) return failed(t("The book could not be uploaded. Check your connection and try again."));
      let hasCover = false;
      if (book.cover) {
        // A book without its cover is still a book: the shelf draws one.
        const picture = await storage.upload(`${folder}/cover.jpg`, await book.cover.arrayBuffer(), { contentType: "image/jpeg", upsert: true });
        hasCover = !picture.error;
      }
      const result = await addUserBook({ id, title: title.trim(), author: author.trim() || null, language: book.language, format: book.format, cover: hasCover });
      if (!result.ok) return failed(result.error, "premium" in result);
      onAdded();
    } catch {
      failed(t("The book could not be uploaded. Check your connection and try again."));
    }
  }, [book, title, author, t, onAdded]);

  const close = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab" || !panel.current) return;
    // Tab stays inside the dialog.
    const stops = [...panel.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]):not([type=file]), a[href]")].filter((e) => e.offsetParent !== null);
    if (!stops.length) return event.preventDefault();
    const first = stops[0];
    const last = stops[stops.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file && step === "pick" && !full) void read(file);
  };

  const percent = progress.stage === "reading" ? 0 : Math.round((progress.done / Math.max(1, progress.total)) * 100);
  const quarter = Math.floor(percent / 25) * 25;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" data-upload-dialog="">
      <div className="absolute inset-0 bg-scrim" onClick={close} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="relative flex max-h-[92dvh] w-full flex-col rounded-t-[14px] border border-line bg-surface outline-none sm:max-w-md sm:rounded-[14px]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-line py-2 pl-5 pr-2">
          <h2 id={heading} className="text-base font-semibold tracking-tight text-ink">
            {t("Add a book")}
          </h2>
          <button type="button" onClick={close} disabled={busy} aria-label={t("Close")} className="flex h-11 w-11 items-center justify-center rounded-[10px] text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50">
            <X size={18} aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {failure ? (
            <div data-upload-error="">
              <Notice tone="error">{failure.message}</Notice>
              {failure.premium ? (
                <p className="mt-2 text-sm text-ink-muted" data-premium-note-lock="books">
                  {t.rich("<a>See premium</a>", { a: premiumLink })}
                </p>
              ) : null}
            </div>
          ) : null}

          {step === "pick" ? (
            full ? (
              premium ? (
                <div data-premium-note-lock="books">
                  <Notice tone="info">{t.rich("Without premium you can keep up to {n} books of your own. <a>Premium</a> raises this to {m}. The books you already have stay.", { a: premiumLink }, { n: limit, m: MAX_USER_BOOKS })}</Notice>
                </div>
              ) : (
                <Notice tone="info">{t("You already have {n} books of your own. Remove one to add another.", { n: limit })}</Notice>
              )
            ) : (
              <>
                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setOver(true);
                  }}
                  onDragLeave={() => setOver(false)}
                  onDrop={onDrop}
                  data-upload-drop=""
                  className={cn("rounded-[10px] border border-dashed px-4 py-7 text-center transition-colors", over ? "border-primary bg-surface-2" : "border-line-strong")}
                >
                  <p className="text-sm font-medium text-ink">{t("Drop a book here, or choose a file")}</p>
                  <p className="mx-auto mt-1 max-w-xs text-sm text-ink-muted">{t("EPUB, PDF with text, or plain text. Up to 20 MB.")}</p>
                  <Button variant="secondary" className="mt-4" data-autofocus="" onClick={() => input.current?.click()}>
                    {failure ? t("Choose another file") : t("Choose a file")}
                  </Button>
                </div>
                <p className="text-sm leading-relaxed text-ink-muted">{t("Add only books you have the right to use. They stay private: only you can see and read them.")}</p>
                <p className="text-xs leading-relaxed text-ink-faint">{t("The file is read on this device and is not sent anywhere. Only its text and its cover are stored, in your account.")}</p>
              </>
            )
          ) : null}

          {/* Kept in the page through every step, so the same file can be chosen again after an error. */}
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-label={t("Choose a file")}
            data-upload-input=""
            disabled={step !== "pick" || full}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void read(file);
            }}
          />

          {step === "reading" ? (
            <div data-upload-progress="" data-autofocus="" tabIndex={-1} className="py-4 outline-none">
              <p className="text-sm font-medium text-ink" aria-hidden>
                {progress.stage === "reading" ? t("Reading the file…") : progress.stage === "pages" ? t("Page {x} of {y}", { x: t.num(progress.done), y: t.num(progress.total) }) : t("Section {x} of {y}", { x: t.num(progress.done), y: t.num(progress.total) })}
              </p>
              <div className="mt-3 h-1 overflow-hidden rounded-[2px] bg-surface-3" aria-hidden>
                <div className="h-full origin-left bg-primary transition-transform duration-150" style={{ transform: `scaleX(${percent / 100})` }} />
              </div>
              <p className="mt-3 text-xs text-ink-faint">{t("This happens on your device. A long book can take a little while.")}</p>
              {/* Said aloud a few times, not once for every page. */}
              <p className="sr-only" role="status" aria-live="polite">
                {quarter > 0 ? t("{n}% of the file read", { n: quarter }) : t("Reading the file…")}
              </p>
            </div>
          ) : null}

          {(step === "confirm" || step === "saving") && book ? (
            <form
              data-upload-confirm=""
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <div className="flex gap-4">
                <div className="w-20 shrink-0">
                  <BookCover title={title.trim() || book.title} author={author.trim() || null} cover={cover} eager />
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                  <Field label={t("Title")} htmlFor="upload-title">
                    <Input id="upload-title" data-upload-title="" data-autofocus="" value={title} maxLength={MAX_UPLOAD_TITLE} required disabled={busy} autoComplete="off" onChange={(event) => setTitle(event.target.value)} />
                  </Field>
                  <Field label={t("Author")} htmlFor="upload-author">
                    <Input id="upload-author" data-upload-author="" value={author} maxLength={MAX_UPLOAD_AUTHOR} disabled={busy} autoComplete="off" onChange={(event) => setAuthor(event.target.value)} />
                  </Field>
                </div>
              </div>
              <p className="text-sm tabular-nums text-ink-muted" data-upload-chapters="">
                {t.n(book.chapters.length, "{n} chapter found.", "{n} chapters found.")} {t("It will be private to you.")}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" disabled={busy} onClick={close}>
                  {t("Cancel")}
                </Button>
                <Button type="submit" disabled={busy || !title.trim()} data-upload-save="">
                  {busy ? t("Adding…") : failure?.retry === "save" ? t("Try again") : t("Add to my books")}
                </Button>
              </div>
              <p className="sr-only" role="status" aria-live="polite">
                {busy ? t("Adding…") : ""}
              </p>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
