"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, List, Maximize, Minimize, PanelLeft, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type TouchEvent } from "react";
import { BookCover } from "@/components/library/book-cover";
import { KeepBook } from "@/components/offline/keep-book";
import { closedCoverWidth, FOCUS_EVENT, FOCUS_KEY, prefersReducedMotion, readingFocus, takeLanding } from "@/components/library/fall";
import { domMeasure } from "@/components/library/measure";
import { Button, buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { saveReadingPosition } from "@/lib/library/actions";
import { forgetBookText, knownBook, loadBookText } from "@/lib/library/load-text";
import { anchorOfPage, chapterOffsets, pageOfAnchor, paginateChapter, percentAt, sliceText, type Anchor, type Page } from "@/lib/library/paginate";
import { LIBRARY_SOURCES, type LibraryBook, type LibraryText, type ReadingPosition } from "@/lib/library/types";

/** Text sizes in pixels. The second is the default. */
const SIZES = [15, 17, 19, 21];
const SIZE_KEY = "ascend_library_text_size";
const placeKey = (bookId: string) => `ascend_library_place:${bookId}`;
/** Height of the running head and of the foot of a page. */
const HEAD = 38;
const FLIP_MS = 660;
const SLIDE_MS = 320;

type Layout = { spread: boolean; pageW: number; pageH: number; padX: number; bodyW: number; bodyH: number; font: number };
/** A place in the paginated book: the chapter and the page shown on the left (or alone). */
type Spot = { chapter: number; index: number };
type Flip = { key: number; dir: 1 | -1; to: Spot };
type View = { layout: Layout; pages: Record<number, Page[]>; at: Spot; flip: Flip | null };
/** What is kept on this device, and sent to the account. */
type Place = { chapter: number; offset: number; char: number; percent: number; finished: boolean; updatedAt: string };

const icon = "inline-flex size-11 shrink-0 items-center justify-center rounded-[10px] text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-40";

const noSubscription = () => () => {};
/** Whether the app menu is put away while reading: a choice kept on this device, changed from the reader's top bar. */
const onFocusChange = (changed: () => void) => {
  window.addEventListener(FOCUS_EVENT, changed);
  return () => window.removeEventListener(FOCUS_EVENT, changed);
};

function readPlace(bookId: string): Place | null {
  try {
    const raw = JSON.parse(localStorage.getItem(placeKey(bookId)) ?? "null") as Partial<Place> | null;
    if (!raw || typeof raw.chapter !== "number" || typeof raw.offset !== "number") return null;
    return { chapter: raw.chapter, offset: raw.offset, char: typeof raw.char === "number" ? raw.char : 0, percent: raw.percent ?? 0, finished: Boolean(raw.finished), updatedAt: raw.updatedAt ?? "" };
  } catch {
    return null;
  }
}

/** Where to open the book: the newer of the place saved to the account and the one kept on this device. */
function startAnchor(text: LibraryText, saved: ReadingPosition | null, local: Place | null): Anchor {
  let anchor: Anchor = { chapter: 0, block: 0, char: 0 };
  if (saved) anchor = { chapter: saved.chapter, block: saved.offset, char: 0 };
  if (local && (!saved || local.updatedAt > saved.updatedAt || (local.chapter === saved.chapter && local.offset === saved.offset))) {
    anchor = { chapter: local.chapter, block: local.offset, char: local.char };
  }
  if (!Number.isInteger(anchor.chapter) || anchor.chapter < 0 || anchor.chapter >= text.chapters.length) return { chapter: 0, block: 0, char: 0 };
  return { chapter: anchor.chapter, block: Math.max(0, anchor.block | 0), char: Math.max(0, anchor.char | 0) };
}

/** One page of the book: running head, text, page number. `mark` puts the attributes other code looks pages up by. */
function PageView({ text, chapter, page, number, side, mark = false }: { text: LibraryText; chapter: number; page: Page | undefined; number: number; side: "left" | "right" | "single"; mark?: boolean }) {
  const data = text.chapters[chapter];
  const marks = mark ? { "data-page": side, "data-page-number": page ? number : undefined } : {};
  if (!page || !data) return <div className="lib-page" data-side={side} {...marks} />;
  return (
    <article className="lib-page" data-side={side} {...marks}>
      <div className="lib-head" aria-hidden data-keep-language="">
        {page.opening ? null : <span>{side === "left" ? text.book.title : data.title}</span>}
      </div>
      <div className="lib-body" lang={text.book.language ?? undefined} data-keep-language="">
        {page.opening ? <h2 className="lib-opening">{data.title}</h2> : null}
        {page.slices.map((slice) => (
          <p key={`${slice.block}:${slice.start}`} className="lib-block" data-kind={slice.kind} data-cont={slice.cont ? "" : undefined} data-cut={slice.cut ? "" : undefined}>
            {sliceText(data, slice)}
          </p>
        ))}
      </div>
      <div className="lib-foot" aria-hidden>
        {number}
      </div>
    </article>
  );
}

type PageProps = Omit<Parameters<typeof PageView>[0], "side" | "mark">;

/**
 * The page being turned, in an open book. Forward, the right page lifts and turns over the
 * spine to become the next left page; backward is the mirror. Front and back are the two
 * sides of one sheet, and the pages beneath darken where its shadow falls.
 */
function Flipper({ id, dir, front, back, onDone }: { id: number; dir: 1 | -1; front: PageProps; back: PageProps; onDone: (key: number) => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  const frontShade = useRef<HTMLDivElement>(null);
  const backShade = useRef<HTMLDivElement>(null);
  const castNear = useRef<HTMLDivElement>(null);
  const castFar = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = sheet.current;
    if (!element || typeof element.animate !== "function") {
      onDone(id);
      return;
    }
    const timing: KeyframeAnimationOptions = { duration: FLIP_MS, fill: "forwards" };
    const turn = element.animate([{ transform: "rotateY(0deg)" }, { transform: `rotateY(${dir > 0 ? -180 : 180}deg)` }], { ...timing, easing: "cubic-bezier(0.42, 0.02, 0.26, 1)" });
    const others = [
      frontShade.current?.animate([{ opacity: 0 }, { opacity: 0.62, offset: 0.5 }, { opacity: 0.62 }], timing),
      backShade.current?.animate([{ opacity: 0.62 }, { opacity: 0.62, offset: 0.5 }, { opacity: 0 }], timing),
      // The shadow under the leaf draws in toward the spine as the leaf stands up, and spreads out from it as the leaf comes down.
      castNear.current?.animate([{ opacity: 0, transform: "scaleX(1)" }, { opacity: 0.6, transform: "scaleX(0.9)", offset: 0.2 }, { opacity: 0, transform: "scaleX(0.3)", offset: 0.52 }, { opacity: 0, transform: "scaleX(0.3)" }], timing),
      castFar.current?.animate([{ opacity: 0, transform: "scaleX(0.3)" }, { opacity: 0, transform: "scaleX(0.3)", offset: 0.48 }, { opacity: 0.5, transform: "scaleX(0.8)", offset: 0.76 }, { opacity: 0, transform: "scaleX(1)" }], timing),
    ];
    turn.onfinish = () => onDone(id);
    // A page that for any reason never reports the end of its turn is still put down.
    const safety = window.setTimeout(() => onDone(id), FLIP_MS + 250);
    return () => {
      window.clearTimeout(safety);
      turn.onfinish = null;
      turn.cancel();
      for (const animation of others) animation?.cancel();
    };
  }, [id, dir, onDone]);

  const near = dir > 0 ? "right" : "left";
  const far = dir > 0 ? "left" : "right";
  return (
    <>
      <div ref={castNear} className="lib-cast" data-side={near} aria-hidden />
      <div ref={castFar} className="lib-cast" data-side={far} aria-hidden />
      <div ref={sheet} className="lib-flip" data-dir={dir > 0 ? "next" : "prev"} aria-hidden>
        <div className="lib-face" data-face="front">
          <PageView {...front} side={near} />
          <div ref={frontShade} className="lib-face-shade" />
        </div>
        <div className="lib-face" data-face="back">
          <PageView {...back} side={far} />
          <div ref={backShade} className="lib-face-shade" />
        </div>
      </div>
    </>
  );
}

/** On a phone: the page slides off to the left over the next one, or the previous one slides back in. */
function Slider({ id, dir, page, onDone }: { id: number; dir: 1 | -1; page: PageProps; onDone: (key: number) => void }) {
  const moving = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = moving.current;
    if (!element || typeof element.animate !== "function") {
      onDone(id);
      return;
    }
    const off = "translateX(-104%)";
    const slide = element.animate(dir > 0 ? [{ transform: "translateX(0)" }, { transform: off }] : [{ transform: off }, { transform: "translateX(0)" }], {
      duration: SLIDE_MS,
      fill: "forwards",
      easing: "cubic-bezier(0.3, 0, 0.2, 1)",
    });
    slide.onfinish = () => onDone(id);
    const safety = window.setTimeout(() => onDone(id), SLIDE_MS + 250);
    return () => {
      window.clearTimeout(safety);
      slide.onfinish = null;
      slide.cancel();
    };
  }, [id, dir, onDone]);
  return (
    <div ref={moving} className="lib-slide" aria-hidden>
      <PageView {...page} side="single" />
    </div>
  );
}

export function Reader({ bookId, saved, userId }: { bookId: string; saved: ReadingPosition | null; userId: string }) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const contentsRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const [text, setText] = useState<LibraryText | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<View | null>(null);
  const [phase, setPhase] = useState<"closed" | "opening" | "open">("closed");
  const [coverWidth, setCoverWidth] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [full, setFull] = useState(false);
  // The book as the shelf knew it, so the closed cover is the one that just fell.
  const [picked] = useState<LibraryBook | null>(() => knownBook(bookId));
  // On a wide screen the app menu steps aside for the book. The server draws it that way, so nothing jumps on arrival.
  const focused = useSyncExternalStore(onFocusChange, readingFocus, () => true);
  const canFull = useSyncExternalStore(
    noSubscription,
    () => document.fullscreenEnabled === true,
    () => false,
  );

  const textRef = useRef<LibraryText | null>(null);
  const viewRef = useRef<View | null>(null);
  const anchorRef = useRef<Anchor>({ chapter: 0, block: 0, char: 0 });
  const sizeRef = useRef<number | null>(null);
  const flipKey = useRef(0);
  const placeRef = useRef<Place | null>(null);
  const sentRef = useRef<Place | null>(null);
  const saveTimer = useRef(0);
  const frame = useRef(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swipedAt = useRef(0);

  const offsets = useMemo(() => (text ? chapterOffsets(text) : null), [text]);

  const commit = useCallback((next: View) => {
    viewRef.current = next;
    setView(next);
  }, []);

  /** The hidden page everything is measured in, set to a layout. */
  const measurer = useCallback((layout: Layout) => {
    const host = measureRef.current;
    if (!host) return null;
    let body = host.firstElementChild as HTMLElement | null;
    if (!body) {
      body = document.createElement("div");
      body.className = "lib-body";
      host.appendChild(body);
    }
    body.style.setProperty("--lib-body-w", `${layout.bodyW}px`);
    body.style.setProperty("--lib-body-h", `${layout.bodyH}px`);
    body.style.setProperty("--lib-font", `${layout.font}px`);
    const language = textRef.current?.book.language;
    if (language) body.lang = language;
    return domMeasure(body);
  }, []);

  /** The pages of a chapter, paginated the first time they are needed. */
  const withChapter = useCallback(
    (layout: Layout, pages: Record<number, Page[]>, chapter: number): Record<number, Page[]> => {
      const book = textRef.current;
      if (pages[chapter] || !book?.chapters[chapter]) return pages;
      const measure = measurer(layout);
      if (!measure) return pages;
      const made = paginateChapter(book.chapters[chapter], measure);
      measure.begin(null);
      return { ...pages, [chapter]: made };
    },
    [measurer],
  );

  const save = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    const place = placeRef.current;
    const book = textRef.current?.book;
    if (!place || !book || place === sentRef.current) return;
    sentRef.current = place;
    saveReadingPosition({ bookId, title: book.title, author: book.author, cover: book.cover, source: book.source, chapter: place.chapter, offset: place.offset, percent: place.percent, finished: place.finished })
      .then((result) => setUnsaved(!result.ok))
      .catch(() => setUnsaved(true));
  }, [bookId]);

  /** Remember a new place: on this device at once, in the account about two seconds after the last turn. */
  const remember = useCallback(
    (next: View, to: Spot) => {
      const book = textRef.current;
      const pages = next.pages[to.chapter];
      if (!book || !pages) return;
      const anchor = anchorOfPage(to.chapter, pages, to.index);
      anchorRef.current = anchor;
      const finished = to.chapter === book.chapters.length - 1 && to.index + (next.layout.spread ? 2 : 1) >= pages.length;
      const percent = finished ? 100 : Math.min(99, percentAt(book, chapterOffsets(book), anchor));
      const place: Place = { chapter: anchor.chapter, offset: anchor.block, char: anchor.char, percent, finished, updatedAt: new Date().toISOString() };
      placeRef.current = place;
      try {
        localStorage.setItem(placeKey(bookId), JSON.stringify(place));
      } catch {
        // Private browsing: the account still gets it.
      }
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(save, 2000);
    },
    [bookId, save],
  );

  /** Size the reader to the window and, when the page size or the text size changed, paginate again at the same place. */
  const relayout = useCallback(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return;
    const fullscreen = document.fullscreenElement === root;
    const main = root.closest("main");
    const below = fullscreen || !main ? 0 : parseFloat(getComputedStyle(main).paddingBottom) || 0;
    const above = fullscreen ? 32 : root.getBoundingClientRect().top + window.scrollY;
    const height = Math.max(440, window.innerHeight - above - below);
    // 32 = the two gaps between the bars and the book, and the reader's own padding.
    root.style.minHeight = `${height}px`;
    const stageW = stage.clientWidth;
    const stageH = height - (topRef.current?.offsetHeight ?? 0) - (bottomRef.current?.offsetHeight ?? 0) - 32;
    const closed = closedCoverWidth(stageW);
    setCoverWidth(closed);
    // Also set by hand, at once: the book that fell is slid onto this cover's place, measured before the next render.
    if (coverRef.current) coverRef.current.style.width = `${closed}px`;

    const book = textRef.current;
    if (!book) return;
    if (sizeRef.current === null) {
      let stored = 1;
      try {
        stored = Number(localStorage.getItem(SIZE_KEY) ?? 1);
      } catch {
        // Keep the default.
      }
      sizeRef.current = Number.isInteger(stored) && stored >= 0 && stored < SIZES.length ? stored : 1;
    }
    const spread = window.innerWidth >= 900 && stageW >= 660;
    const pageW = Math.floor(spread ? Math.min((stageW - 16) / 2, 540, stageH * 0.78) : Math.min(stageW, 560));
    const pageH = Math.floor(Math.max(360, Math.min(stageH, pageW * (spread ? 1.5 : 1.75))));
    const padX = Math.round(Math.max(18, Math.min(46, pageW * 0.09)));
    const layout: Layout = { spread, pageW, pageH, padX, bodyW: pageW - 2 * padX, bodyH: pageH - 2 * HEAD, font: SIZES[sizeRef.current] };

    const current = viewRef.current;
    if (current && JSON.stringify(current.layout) === JSON.stringify(layout)) return;
    const anchor = anchorRef.current;
    const pages = withChapter(layout, {}, anchor.chapter);
    const made = pages[anchor.chapter];
    if (!made) return;
    let index = pageOfAnchor(made, anchor.block, anchor.char);
    if (spread) index -= index % 2;
    commit({ layout, pages, at: { chapter: anchor.chapter, index }, flip: null });
  }, [commit, withChapter]);

  const queueRelayout = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(relayout);
  }, [relayout]);

  // Open the book: take over the cover that fell, fetch the text, wait for the fonts, lay out.
  useEffect(() => {
    let alive = true;
    relayout();
    rootRef.current?.focus({ preventScroll: true });
    const landing = takeLanding(bookId);
    const handed = landing ? landing.settle(coverRef.current?.getBoundingClientRect() ?? null) : Promise.resolve();
    const fonts = document.fonts?.ready ?? Promise.resolve();
    Promise.all([loadBookText(bookId), fonts, handed])
      .then(([loaded]) => {
        if (!alive) return;
        textRef.current = loaded;
        anchorRef.current = startAnchor(loaded, saved, readPlace(bookId));
        setText(loaded);
        relayout();
        const first = viewRef.current;
        if (first) remember(first, first.at);
        setPhase(prefersReducedMotion() ? "open" : "opening");
      })
      .catch((error: unknown) => {
        if (alive) setFailed(error instanceof Error ? error.message : "");
      });
    return () => {
      alive = false;
    };
    // `saved` is where the book opens, read once; later copies of it from the server change nothing here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, attempt, relayout, remember]);

  // The cover has swung open: the book is open. The timer is for a browser that skips the animation.
  useEffect(() => {
    if (phase !== "opening") return;
    const timer = window.setTimeout(() => setPhase("open"), 520);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return;
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(queueRelayout);
    observer?.observe(stage);
    const onFull = () => {
      setFull(document.fullscreenElement === root);
      queueRelayout();
    };
    window.addEventListener("resize", queueRelayout);
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame.current);
      window.removeEventListener("resize", queueRelayout);
      document.removeEventListener("fullscreenchange", onFull);
    };
  }, [queueRelayout]);

  // The place is also sent when the tab is hidden or the reader is left.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [save]);

  /** Put the turning page down. */
  const finishFlip = useCallback(
    (key: number) => {
      const current = viewRef.current;
      if (!current?.flip || current.flip.key !== key) return;
      commit({ ...current, at: current.flip.to, flip: null });
    },
    [commit],
  );

  /** Go straight to a place, without a turn. */
  const jump = useCallback(
    (chapter: number, where: "start" | "end") => {
      const current = viewRef.current;
      if (!current) return;
      const pages = withChapter(current.layout, current.pages, chapter);
      const made = pages[chapter];
      if (!made) return;
      const last = made.length - 1;
      const to: Spot = { chapter, index: where === "start" ? 0 : current.layout.spread ? last - (last % 2) : last };
      const next: View = { ...current, pages, at: to, flip: null };
      commit(next);
      remember(next, to);
    },
    [commit, remember, withChapter],
  );

  /**
   * Turn one page (two in an open book). A turn asked for while a page is still in the air
   * puts that page down first and starts the new turn from there, so quick presses each count
   * and the book is never left half turned.
   */
  const turn = useCallback(
    (dir: 1 | -1) => {
      const current = viewRef.current;
      const book = textRef.current;
      if (!current || !book) return;
      const from = current.flip ? current.flip.to : current.at;
      const step = current.layout.spread ? 2 : 1;
      let pages = current.pages;
      let to: Spot | null = null;
      if (dir > 0) {
        if (from.index + step < (pages[from.chapter]?.length ?? 0)) to = { chapter: from.chapter, index: from.index + step };
        else if (from.chapter + 1 < book.chapters.length) {
          pages = withChapter(current.layout, pages, from.chapter + 1);
          if (pages[from.chapter + 1]) to = { chapter: from.chapter + 1, index: 0 };
        }
      } else if (from.index - step >= 0) to = { chapter: from.chapter, index: from.index - step };
      else if (from.chapter > 0) {
        pages = withChapter(current.layout, pages, from.chapter - 1);
        const made = pages[from.chapter - 1];
        if (made) {
          const last = made.length - 1;
          to = { chapter: from.chapter - 1, index: current.layout.spread ? last - (last % 2) : last };
        }
      }
      if (!to) return;
      const still = prefersReducedMotion();
      const next: View = { layout: current.layout, pages, at: still ? to : from, flip: still ? null : { key: ++flipKey.current, dir, to } };
      commit(next);
      remember(next, to);
    },
    [commit, remember, withChapter],
  );

  const resize = useCallback(
    (by: 1 | -1) => {
      const size = Math.max(0, Math.min(SIZES.length - 1, (sizeRef.current ?? 1) + by));
      if (size === sizeRef.current) return;
      sizeRef.current = size;
      try {
        localStorage.setItem(SIZE_KEY, String(size));
      } catch {
        // The size still applies to this visit.
      }
      relayout();
    },
    [relayout],
  );

  const closeSheet = useCallback(() => {
    setSheet(false);
    contentsRef.current?.focus();
  }, []);

  useEffect(() => {
    if (sheet) closeRef.current?.focus();
  }, [sheet]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (sheet) {
        if (event.key === "Escape") closeSheet();
        return;
      }
      const current = viewRef.current;
      if (!current) return;
      const where = current.flip ? current.flip.to : current.at;
      const onControl = Boolean(target?.closest("button, a, [role='button']"));
      if (event.key === "ArrowRight" || event.key === "PageDown") turn(1);
      else if (event.key === "ArrowLeft" || event.key === "PageUp") turn(-1);
      else if (event.key === " " && !onControl) turn(event.shiftKey ? -1 : 1);
      else if (event.key === "Home") jump(where.chapter, "start");
      else if (event.key === "End") jump(where.chapter, "end");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, turn, jump, closeSheet]);

  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    swipe.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const onTouchEnd = (event: TouchEvent) => {
    const start = swipe.current;
    const touch = event.changedTouches[0];
    swipe.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    swipedAt.current = Date.now();
    turn(dx < 0 ? 1 : -1);
  };
  /** A tap on the outer edge of a page turns it, unless it was the end of a swipe that already did. */
  const tapZone = (dir: 1 | -1) => {
    if (Date.now() - swipedAt.current > 400) turn(dir);
  };

  const toggleFocus = () => {
    try {
      localStorage.setItem(FOCUS_KEY, focused ? "0" : "1");
    } catch {
      // Without storage the choice cannot be kept, and the menu stays away.
    }
    window.dispatchEvent(new Event(FOCUS_EVENT));
  };

  const toggleFull = () => {
    const root = rootRef.current;
    if (!root) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void root.requestFullscreen().catch(() => undefined);
  };

  const book = text?.book ?? picked;
  const title = book?.title ?? saved?.title ?? "";
  const author = book?.author ?? saved?.author ?? null;
  const cover = book ? book.cover : (saved?.cover ?? null);
  const source = book ? LIBRARY_SOURCES.find((s) => s.id === book.source) : undefined;

  // What the chrome reports is where the reader is going, not the page still in the air.
  const shown = view ? (view.flip ? view.flip.to : view.at) : null;
  const chapterPages = view && shown ? (view.pages[shown.chapter] ?? []) : [];
  const step = view?.layout.spread ? 2 : 1;
  const atStart = !shown || (shown.chapter === 0 && shown.index === 0);
  const atEnd = !shown || !text || (shown.chapter === text.chapters.length - 1 && shown.index + step >= chapterPages.length);
  const percent = !view || !shown || !text || !offsets ? 0 : atEnd ? 100 : Math.min(99, percentAt(text, offsets, anchorOfPage(shown.chapter, chapterPages, shown.index)));
  const pageNumber = shown ? shown.index + 1 : 0;
  const sizeIndex = view ? SIZES.indexOf(view.layout.font) : -1;

  const pageAt = (spot: Spot, offset: 0 | 1): PageProps | null => (text && view ? { text, chapter: spot.chapter, page: view.pages[spot.chapter]?.[spot.index + offset], number: spot.index + offset + 1 } : null);

  let pagesNode = null;
  if (text && view) {
    const { at, flip, layout } = view;
    if (layout.spread) {
      const left = pageAt(flip && flip.dir < 0 ? flip.to : at, 0);
      const right = pageAt(flip && flip.dir > 0 ? flip.to : at, 1);
      const front = flip ? pageAt(at, flip.dir > 0 ? 1 : 0) : null;
      const back = flip ? pageAt(flip.to, flip.dir > 0 ? 0 : 1) : null;
      pagesNode = (
        <>
          <div className="lib-leaf">{left ? <PageView {...left} side="left" mark /> : null}</div>
          <div className="lib-leaf">{right ? <PageView {...right} side="right" mark /> : null}</div>
          {flip && front && back ? <Flipper key={flip.key} id={flip.key} dir={flip.dir} front={front} back={back} onDone={finishFlip} /> : null}
        </>
      );
    } else {
      // Forward, the page slides away and uncovers the next; backward, the earlier page slides back over this one.
      const under = pageAt(flip && flip.dir > 0 ? flip.to : at, 0);
      const moving = flip ? pageAt(flip.dir > 0 ? at : flip.to, 0) : null;
      pagesNode = (
        <>
          <div className="lib-leaf">{under ? <PageView {...under} side="single" mark /> : null}</div>
          {flip && moving ? <Slider key={flip.key} id={flip.key} dir={flip.dir} page={moving} onDone={finishFlip} /> : null}
        </>
      );
    }
  }

  const bookStyle = view
    ? ({
        "--lib-page-w": `${view.layout.pageW}px`,
        "--lib-page-h": `${view.layout.pageH}px`,
        "--lib-pad-x": `${view.layout.padX}px`,
        "--lib-body-w": `${view.layout.bodyW}px`,
        "--lib-body-h": `${view.layout.bodyH}px`,
        "--lib-head-h": `${HEAD}px`,
        "--lib-font": `${view.layout.font}px`,
      } as React.CSSProperties)
    : undefined;

  const challengeHref = `/challenges/new?title=${encodeURIComponent(t("Read “{title}”", { title }).slice(0, 120))}`;

  return (
    <div
      ref={rootRef}
      className="lib-reader"
      tabIndex={-1}
      role="region"
      aria-label={title ? t("Reading {title}", { title }) : t("Reader")}
      data-keep-language="label"
      data-reader=""
      data-phase={phase}
      data-focus={focused ? "" : undefined}
      data-layout={view ? (view.layout.spread ? "spread" : "single") : undefined}
      data-turning={view?.flip ? "" : undefined}
      data-chapter={shown ? shown.chapter : undefined}
    >
      <div ref={topRef} className="flex items-center gap-1">
        {full ? null : (
          <button type="button" className={cn(icon, "-ml-2 max-lg:hidden")} aria-label={focused ? t("Show the menu") : t("Hide the menu")} aria-expanded={!focused} onClick={toggleFocus} data-reader-focus="">
            <PanelLeft size={18} aria-hidden />
          </button>
        )}
        <Link href="/library" className={cn(icon, "w-auto gap-1.5 px-2 text-sm font-medium max-lg:-ml-2")} aria-label={t("Back to the Library")}>
          <ArrowLeft size={17} aria-hidden />
          <span className="hidden sm:inline">{t("Library")}</span>
        </Link>
        <div className="min-w-0 flex-1 px-1">
          <h1 className="truncate text-sm font-medium text-ink" data-keep-language={title ? "" : undefined}>{title || t("Library")}</h1>
          {author ? <p className="truncate text-xs text-ink-faint">{author}</p> : null}
        </div>
        <div role="group" aria-label={t("Text size")} className="flex" data-text-size={sizeIndex < 0 ? undefined : sizeIndex}>
          <button type="button" className={icon} aria-label={t("Smaller text")} disabled={sizeIndex <= 0} onClick={() => resize(-1)} data-text-size-down="">
            <span aria-hidden className="text-xs font-medium">A</span>
          </button>
          <button type="button" className={icon} aria-label={t("Larger text")} disabled={sizeIndex < 0 || sizeIndex >= SIZES.length - 1} onClick={() => resize(1)} data-text-size-up="">
            <span aria-hidden className="text-lg font-medium leading-none">A</span>
          </button>
        </div>
        <KeepBook text={text} userId={userId} className={icon} />
        <button ref={contentsRef} type="button" className={icon} aria-label={t("Contents")} aria-haspopup="dialog" aria-expanded={sheet} disabled={!text} onClick={() => setSheet(true)} data-reader-contents="">
          <List size={18} aria-hidden />
        </button>
        {canFull ? (
          <button type="button" className={cn(icon, "max-sm:hidden")} aria-label={full ? t("Leave full screen") : t("Full screen")} aria-pressed={full} onClick={toggleFull} data-reader-fullscreen="">
            {full ? <Minimize size={17} aria-hidden /> : <Maximize size={17} aria-hidden />}
          </button>
        ) : null}
      </div>

      <div ref={stageRef} className="lib-stage">
        {failed !== null ? (
          <div className="w-full max-w-md" data-reader-failed="">
            <EmptyState
              title={t("This book could not be opened")}
              body={failed || t("The library that holds it did not answer. Try again in a moment.")}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      forgetBookText(bookId);
                      setFailed(null);
                      setAttempt((n) => n + 1);
                    }}
                  >
                    {t("Try again")}
                  </Button>
                  <Link href="/library" className={buttonClass("ghost", "sm")}>
                    {t("Back to the Library")}
                  </Link>
                </div>
              }
            />
          </div>
        ) : (
          <>
            {view ? (
              <div className="lib-book" data-layout={view.layout.spread ? "spread" : "single"} data-phase={phase} style={bookStyle} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
                {pagesNode}
                <button type="button" className="lib-zone" data-zone="prev" tabIndex={-1} aria-hidden onClick={() => tapZone(-1)} />
                <button type="button" className="lib-zone" data-zone="next" tabIndex={-1} aria-hidden onClick={() => tapZone(1)} />
              </div>
            ) : null}
            {phase !== "open" ? (
              <div className="lib-closed" data-phase={phase} data-reader-closed="">
                <div ref={coverRef} className="lib-closed-cover" style={{ width: coverWidth || undefined, visibility: coverWidth ? undefined : "hidden" }} onAnimationEnd={() => setPhase("open")}>
                  <BookCover title={title} author={author} cover={cover} eager />
                </div>
                <p role="status" className="text-sm text-ink-muted" style={{ visibility: phase === "closed" ? undefined : "hidden" }}>
                  {t("Opening…")}
                </p>
              </div>
            ) : null}
          </>
        )}
      </div>

      <div ref={bottomRef}>
        <div className="flex items-center gap-2">
          <button type="button" className={cn(icon, "border border-line")} aria-label={t("Previous page")} disabled={atStart} onClick={() => turn(-1)} data-reader-prev="">
            <ChevronLeft size={18} aria-hidden />
          </button>
          <div className="min-w-0 flex-1" data-reader-progress="" data-percent={percent}>
            <div className="h-[3px] overflow-hidden rounded-[2px] bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t("How far you are in this book")}>
              <div className="h-full origin-left bg-primary transition-transform duration-300" style={{ transform: `scaleX(${percent / 100})` }} />
            </div>
            <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-ink-muted">
              <span>{`${t.num(percent)}%`}</span>
              {shown && chapterPages.length ? <span data-reader-page-count="">{t("Page {x} of {y} in this chapter", { x: pageNumber, y: chapterPages.length })}</span> : null}
            </p>
          </div>
          <button type="button" className={cn(icon, "border border-line")} aria-label={t("Next page")} disabled={atEnd} onClick={() => turn(1)} data-reader-next="">
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
        {/* One line, always: a second line here would change the height of the page above it. */}
        <p className="mt-1 h-5 truncate text-center text-xs text-ink-faint">
          {text && atEnd && phase === "open" ? <span data-reader-end="">{t("The end of the book")}</span> : null}
          {source && book?.sourceUrl ? (
            <span className={unsaved || (text && atEnd) ? "max-sm:hidden" : undefined}>
              {text && atEnd && phase === "open" ? " · " : null}
              <a href={book.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-4 hover:text-ink" data-reader-source="">
                {t("From {source}", { source: source.name })}
              </a>
            </span>
          ) : null}
          {unsaved ? <span data-reader-unsaved=""><span className={text && atEnd ? undefined : "max-sm:hidden"}> · </span>{t("Your place is kept on this device for now.")}</span> : null}
        </p>
      </div>

      <p className="sr-only" role="status" aria-live="polite" data-reader-announce="">
        {shown && chapterPages.length && phase === "open" ? t("Page {x} of {y}", { x: pageNumber, y: chapterPages.length }) : ""}
      </p>
      <div ref={measureRef} className="lib-measure" aria-hidden />

      {sheet && text ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-scrim" onClick={closeSheet} aria-hidden />
          <div role="dialog" aria-modal="true" aria-label={t("Contents")} className="relative flex h-full w-[min(22rem,88vw)] flex-col border-l border-line bg-surface" data-reader-sheet="">
            <div className="flex items-center justify-between gap-2 border-b border-line py-2 pl-5 pr-2">
              <h2 className="text-base font-semibold tracking-tight text-ink">{t("Contents")}</h2>
              <button ref={closeRef} type="button" className={icon} aria-label={t("Close")} onClick={closeSheet}>
                <X size={18} aria-hidden />
              </button>
            </div>
            <ol className="min-h-0 flex-1 overflow-y-auto p-2">
              {text.chapters.map((chapter, index) => {
                const here = shown?.chapter === index;
                return (
                  <li key={index}>
                    <button
                      type="button"
                      data-reader-chapter={index}
                      aria-current={here ? "true" : undefined}
                      onClick={() => {
                        jump(index, "start");
                        setSheet(false);
                        rootRef.current?.focus({ preventScroll: true });
                      }}
                      className={cn("flex min-h-11 w-full items-center rounded-[10px] px-3 py-2 text-left text-sm transition-colors", here ? "bg-surface-2 font-medium text-ink" : "text-ink-muted hover:bg-surface-2/60 hover:text-ink")}
                      data-keep-language={chapter.title ? "" : undefined}
                    >
                      {chapter.title || t("Chapter {n}", { n: index + 1 })}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="space-y-2 border-t border-line p-4 text-sm">
              <Link href={challengeHref} className="block font-medium text-primary hover:text-primary-hover" data-reader-challenge="">
                {t("Start a reading challenge for this book")}
              </Link>
              <p className="text-xs leading-relaxed text-ink-faint">{t("Reading here earns no XP by itself. XP comes from the proof you give in a challenge: a summary or a quiz.")}</p>
              {source && book?.sourceUrl ? (
                <a href={book.sourceUrl} target="_blank" rel="noopener noreferrer" className="block pt-1 text-xs text-ink-muted underline decoration-line-strong underline-offset-4 hover:text-ink">
                  {t("From {source}", { source: source.name })}
                </a>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
