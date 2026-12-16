import type { LibraryBlock, LibraryChapter, LibraryText } from "./types";

/**
 * Splitting a chapter into real pages. Nothing here touches the DOM: the caller passes a
 * measurer that lays text out in a hidden page of the right size and says whether it fits.
 */

/** A place in a book that survives re-pagination: chapter, block and the character inside the block. */
export type Anchor = { chapter: number; block: number; char: number };

/** A piece of one block on one page. */
export type Slice = {
  block: number;
  kind: LibraryBlock["kind"];
  start: number;
  end: number;
  /** The block began on an earlier page: no paragraph indent. */
  cont: boolean;
  /** The block goes on on the next page: the last line is set full width. */
  cut: boolean;
};

export type Page = { slices: Slice[]; /** The first page of a chapter, which carries the chapter title. */ opening: boolean };

export interface PageMeasure {
  /** Start an empty page; `opening` is the chapter title drawn at the top of a chapter's first page. */
  begin(opening: string | null): void;
  /** Append a piece. True when the page still fits. */
  add(kind: LibraryBlock["kind"], text: string, cont: boolean, cut: boolean): boolean;
  /** Replace the text of the piece added last. True when the page still fits. */
  set(text: string, cut: boolean): boolean;
  /** Remove the piece added last. */
  drop(): void;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A chapter whose first block repeats its title: the title is drawn once, as the chapter opening. */
export function firstBlock(chapter: LibraryChapter): number {
  const first = chapter.blocks[0];
  return first && first.kind === "heading" && same(first.text, chapter.title) ? 1 : 0;
}

/**
 * The places after `from` where a block may be cut: line starts for verse, word starts
 * otherwise, and any character for text written without spaces.
 */
export function cutPoints(text: string, from: number, kind: LibraryBlock["kind"]): number[] {
  const points: number[] = [];
  if (kind === "verse") {
    for (let i = from + 1; i < text.length; i++) if (text[i - 1] === "\n" && text[i] !== "\n") points.push(i);
    if (points.length) return points;
  }
  for (let i = from + 1; i < text.length; i++) {
    if (/\s/.test(text[i - 1]) && !/\s/.test(text[i])) points.push(i);
  }
  const rest = text.length - from;
  if (rest > 120 && points.length < rest / 40) {
    points.length = 0;
    for (let i = from + 1; i < text.length; i++) points.push(i);
  }
  return points;
}

export function paginateChapter(chapter: LibraryChapter, measure: PageMeasure): Page[] {
  const pages: Page[] = [];
  const blocks = chapter.blocks;
  let page: Page = { slices: [], opening: true };
  measure.begin(chapter.title);
  const close = () => {
    pages.push(page);
    page = { slices: [], opening: false };
    measure.begin(null);
  };

  let b = firstBlock(chapter);
  let at = 0;
  // Every pass either places text or closes a page that has text, so this ends; the guard is for a measurer that misbehaves.
  let guard = 0;
  const limit = blocks.reduce((sum, block) => sum + block.text.length, 0) * 2 + blocks.length * 4 + 16;
  while (b < blocks.length && guard++ < limit) {
    const { kind, text } = blocks[b];
    if (!text.slice(at).trim()) {
      b++;
      at = 0;
      continue;
    }
    const cont = at > 0;
    if (measure.add(kind, text.slice(at), cont, false)) {
      page.slices.push({ block: b, kind, start: at, end: text.length, cont, cut: false });
      b++;
      at = 0;
      continue;
    }

    // The rest of the block does not fit: find the longest beginning that does.
    let best = -1;
    if (kind !== "heading") {
      const points = cutPoints(text, at, kind);
      let low = 0;
      let high = points.length - 1;
      while (low <= high) {
        const middle = (low + high) >> 1;
        if (measure.set(text.slice(at, points[middle]).trimEnd(), true)) {
          best = points[middle];
          low = middle + 1;
        } else high = middle - 1;
      }
      // A page too small for even one word still has to take something.
      if (best < 0 && page.slices.length === 0 && points.length) best = points[0];
    }

    if (best > at) {
      page.slices.push({ block: b, kind, start: at, end: best, cont, cut: true });
      at = best;
      close();
      continue;
    }

    measure.drop();
    if (page.slices.length === 0) {
      // Nothing can be cut and the page is empty: the block goes here whole.
      page.slices.push({ block: b, kind, start: at, end: text.length, cont, cut: false });
      b++;
      at = 0;
    } else {
      // A heading is not left alone at the foot of a page.
      const last = page.slices[page.slices.length - 1];
      if (last.kind === "heading" && page.slices.length > 1 && at === 0) {
        page.slices.pop();
        b = last.block;
      }
    }
    close();
  }
  if (page.slices.length || pages.length === 0) pages.push(page);
  return pages;
}

/** The page that holds an anchor: the last page that starts at or before it. */
export function pageOfAnchor(pages: Page[], block: number, char: number): number {
  let found = 0;
  for (let i = 0; i < pages.length; i++) {
    const first = pages[i].slices[0];
    if (!first) continue;
    if (first.block < block || (first.block === block && first.start <= char)) found = i;
    else break;
  }
  return found;
}

/** Where a page starts. */
export function anchorOfPage(chapter: number, pages: Page[], index: number): Anchor {
  const first = pages[index]?.slices[0];
  return { chapter, block: first?.block ?? 0, char: first?.start ?? 0 };
}

/** Characters before each chapter, and the total, counted over all block text. */
export function chapterOffsets(text: LibraryText): { before: number[]; total: number } {
  const before: number[] = [];
  let total = 0;
  for (const chapter of text.chapters) {
    before.push(total);
    for (const block of chapter.blocks) total += block.text.length;
  }
  return { before, total };
}

/** How far an anchor is through the book, 0 to 100. */
export function percentAt(text: LibraryText, offsets: { before: number[]; total: number }, anchor: Anchor): number {
  if (!offsets.total) return 0;
  const chapter = text.chapters[anchor.chapter];
  if (!chapter) return 0;
  let chars = offsets.before[anchor.chapter] ?? 0;
  for (let i = 0; i < anchor.block && i < chapter.blocks.length; i++) chars += chapter.blocks[i].text.length;
  chars += anchor.char;
  return Math.max(0, Math.min(100, Math.round((chars / offsets.total) * 100)));
}

/** The text of a slice as it is set on the page. */
export function sliceText(chapter: LibraryChapter, slice: Slice): string {
  const text = chapter.blocks[slice.block]?.text ?? "";
  return slice.cut ? text.slice(slice.start, slice.end).trimEnd() : text.slice(slice.start, slice.end);
}
