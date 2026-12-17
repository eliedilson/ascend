import { isChapterHeading, tidy, TOC_LINE, type RawBlock } from "../parse";
import { canvasBlob, cleanAuthor, cleanLanguage, cleanTitle, COVER_HEIGHT, finishBlocks, pause, titleFromFileName, UploadError, type ParseContext, type ParsedUpload } from "./shared";

/**
 * A PDF with a text layer, read with pdf.js. A PDF is a drawing of pages, not a text: the
 * words are found by where they sit, put back into lines, and the lines into paragraphs.
 * What repeats at the top or bottom of the pages (a running title, a page number) is left
 * out. A PDF that is only pictures of pages has no words to find and is refused.
 *
 * A page set in two or three columns is read column by column (see columnsOf). Chinese and
 * Japanese are joined without the spaces that words in other scripts need. Text written
 * top to bottom (vertical Chinese or Japanese) is not supported: it comes out in the wrong order.
 *
 * pdf.js is not part of the app's own code: its two files are served as they are from
 * /pdfjs (see scripts/copy-pdf-worker.mjs) and fetched only when someone picks a PDF. The
 * character tables (cmaps) and the standard fonts beside them are fetched by pdf.js itself,
 * and only for a PDF that needs them: many Chinese, Japanese and Korean PDFs name a standard
 * table instead of carrying their own, and cannot be read as text without it.
 */

type PdfJs = typeof import("pdfjs-dist");
type PdfDocument = Awaited<ReturnType<PdfJs["getDocument"]>["promise"]>;

export const PDFJS_BASE = "/pdfjs";
const loaded = new Map<string, Promise<PdfJs>>();

function loadPdfJs(base: string): Promise<PdfJs> {
  const known = loaded.get(base);
  if (known) return known;
  // A plain browser import of a file the site serves: the bundler leaves this line alone.
  const address = `${base}/pdf.min.mjs`;
  const request = (import(/* webpackIgnore: true */ address) as Promise<PdfJs>).then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = `${base}/pdf.worker.min.mjs`;
    return pdfjs;
  });
  loaded.set(base, request);
  request.catch(() => loaded.delete(base));
  return request;
}

/** Fewer letters than this in the first pages means the pages are pictures. */
const SCAN_PAGES = 10;
const SCAN_MIN_CHARS = 200;
const MAX_PAGES = 5_000;

/**
 * `rank` is the line's row on its page counted from the top, and `rows` how many rows the
 * page has: together they say whether the line is one of the first or last two.
 * `col` is the column the line was read from, on a page set in columns.
 */
type Line = { text: string; x: number; end: number; y: number; size: number; page: number; height: number; width: number; rank: number; rows: number; col?: number };
type Para = { text: string; size: number; lines: number; page: number; heading?: 1 | 2; weak?: boolean };

const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const PAGE_NUMBER = /^[\[(\-–—\s]*(?:\d{1,4}|[ivxlc]{1,7})[\])\-–—\s.]*$/i;
const PAGE_OF = /^(?:page|p\.|página|pág\.?|pagina|seite)?\s*\d{1,4}\s*(?:of|de|von|\/|\|)\s*\d{1,4}$/i;
const marginKey = (text: string) => text.toLowerCase().replace(/[\d\s.,;:·•*|_—–\-/]+/g, " ").trim();
const key = (text: string) => text.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

type TextItem = { str: string; transform: number[]; width: number; height: number };
type Piece = { str: string; x: number; y: number; w: number; size: number };

/** Chinese characters, Japanese kana, and the punctuation and full-width forms set with them: written without spaces between words. */
const CJK = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\u3001-\\u303f\\u30fc\\uff01-\\uff60\\uffe0-\\uffe6";
const CJK_END = new RegExp(`[${CJK}]$`, "u");
const CJK_START = new RegExp(`^[${CJK}]`, "u");
const CJK_APART = new RegExp(`(?<=[${CJK}]) (?=[${CJK}])`, "gu");
const CJK_SPREAD = new RegExp(`(?:(?:^| )[${CJK}](?= )){3}`, "u");
const CJK_LETTERS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
/** A sentence can end a line with one of these (the second group is Chinese and Japanese punctuation). */
const SENTENCE_END = /[.!?:"”’»)\]。！？：」』）】》〉．]$/;

/** One row of pieces, already in order from left to right, as a line of text. */
function lineOf(row: Piece[], page: number, width: number, height: number): Omit<Line, "rank" | "rows"> | null {
  let text = "";
  let end = row[0].x;
  for (const piece of row) {
    const gap = piece.x - end;
    if (text && gap > 0.18 * piece.size && !/\s$/.test(text) && !/^\s/.test(piece.str)) {
      // Chinese and Japanese are set without spaces: a small gap there is the type, not a space.
      const tight = (CJK_END.test(text) || CJK_START.test(piece.str)) && gap <= 0.6 * piece.size;
      if (!tight) text += " ";
    }
    text += piece.str;
    end = Math.max(end, piece.x + piece.w);
  }
  // A line spread out to fill its width has its characters apart: between two of them that is not a space.
  // (A space between words of several characters, as in "第一章 出海", is left alone.)
  let clean = tidy(text);
  if (CJK_SPREAD.test(clean)) clean = clean.replace(CJK_APART, "");
  if (!clean) return null;
  const real = row.filter((p) => p.str.trim());
  const first = real[0] ?? row[0];
  // The line's size is that of most of its letters, so one large initial does not make a heading.
  const size = median(real.flatMap((p) => Array<number>(Math.max(1, Math.min(40, p.str.trim().length))).fill(p.size))) || first.size;
  return { text: clean, x: first.x, end, y: first.y, size, page, height, width };
}

type Columns = { gutters: number[]; left: number; right: number };
type Span = { lo: number; hi: number };

/** The stretches of a row that hold text, where a gap narrower than `join` does not part them. */
function spansOf(row: Piece[], join: number): Span[] {
  const spans: Span[] = [];
  for (const piece of row) {
    if (!piece.str.trim()) continue;
    const last = spans[spans.length - 1];
    if (last && piece.x - last.hi <= join) last.hi = Math.max(last.hi, piece.x + piece.w);
    else spans.push({ lo: piece.x, hi: piece.x + Math.max(0, piece.w) });
  }
  return spans;
}
const columnAt = (x: number, gutters: number[]) => gutters.reduce((n, g) => (x > g ? n + 1 : n), 0);

/**
 * Whether a page is set in two or three columns, and where the white between them runs.
 *
 * For every point across the page it counts the rows that have text there. Between two
 * columns that count falls and rises again: a band at least most of a letter-height wide
 * where at least five rows fewer have text than in the text on either side of it. A line
 * that runs across the band (a title over both columns) does not hide it.
 *
 * One column of text has no such band: lines that end short only make the count fall towards
 * the right, and indents only towards the left. What does make one without being columns
 * is told apart by the look of the two sides: columns are about as wide as each other and
 * most of their lines fill them, which a contents page (titles on the left, page numbers on
 * the right), numbered equations, notes in the margin or a table of short entries do not.
 *
 * `known` holds the bands found on earlier pages. A page with only a few lines in columns
 * (the last page of a chapter) has too little to go by on its own; a band in the same place
 * as on an earlier page is believed with two rows.
 */
function columnsOf(rows: Piece[][], ranks: number[], height: number, known: number[]): Columns | null {
  const count = rows.length;
  const body: Piece[][] = [];
  rows.forEach((row, i) => {
    const y = row[0].y;
    // What may be a running title or a page number is no part of the columns.
    if ((ranks[i] < 2 && y < height * 0.12) || (ranks[i] >= count - 2 && y > height * 0.88)) return;
    body.push(row);
  });
  if (body.length < 3) return null;
  const size = median(body.flatMap((row) => row.filter((p) => p.str.trim()).map((p) => p.size))) || 10;
  const join = Math.max(4, 0.7 * size);
  const spans = body.map((row) => spansOf(row, join)).filter((s) => s.length);
  if (spans.length < 3) return null;
  const from = Math.floor(Math.min(...spans.map((s) => s[0].lo)));
  const to = Math.ceil(Math.max(...spans.map((s) => s[s.length - 1].hi)));
  const n = to - from + 1;
  if (n < 40 || n > 20_000) return null;
  const cover = new Int32Array(n);
  for (const row of spans) for (const span of row) for (let x = Math.max(0, Math.ceil(span.lo) - from); x <= Math.min(n - 1, Math.floor(span.hi) - from); x++) cover[x]++;
  const before = new Int32Array(n);
  const after = new Int32Array(n);
  for (let x = 1; x < n; x++) before[x] = Math.max(before[x - 1], cover[x - 1]);
  for (let x = n - 2; x >= 0; x--) after[x] = Math.max(after[x + 1], cover[x + 1]);
  const depth = (x: number) => Math.min(before[x], after[x]) - cover[x];

  const found: { at: number; sure: boolean }[] = [];
  for (let x = 0; x < n; x++) {
    if (depth(x) < 2) continue;
    let stop = x;
    while (stop + 1 < n && depth(stop + 1) >= 2) stop++;
    // The emptiest stretch of this dip.
    let least = Infinity;
    for (let i = x; i <= stop; i++) least = Math.min(least, cover[i]);
    let best = { lo: 0, hi: -1 };
    for (let i = x; i <= stop; i++) {
      if (cover[i] > least) continue;
      let j = i;
      while (j + 1 <= stop && cover[j + 1] <= least) j++;
      if (j - i > best.hi - best.lo) best = { lo: i, hi: j };
      i = j;
    }
    const middle = Math.floor((best.lo + best.hi) / 2);
    if (best.hi - best.lo + 1 >= join) {
      const at = from + (best.lo + best.hi) / 2;
      const sure = depth(middle) >= 5;
      if (sure || known.some((k) => Math.abs(k - at) <= 3)) found.push({ at, sure });
    }
    x = stop;
  }
  // Four or more columns of anything is a table, not a page of text.
  if (!found.length || found.length > 2) return null;
  const gutters = found.map((f) => f.at);

  // The lines of each column, from the rows that no text crosses the bands in.
  const columns: Span[][] = gutters.map(() => []).concat([[]]);
  for (const row of spans) {
    if (row.some((s) => gutters.some((g) => s.lo < g && s.hi > g))) continue;
    const parts = new Map<number, Span>();
    for (const span of row) {
      const c = columnAt((span.lo + span.hi) / 2, gutters);
      const part = parts.get(c);
      if (part) part.hi = Math.max(part.hi, span.hi);
      else parts.set(c, { lo: span.lo, hi: span.hi });
    }
    for (const [c, part] of parts) columns[c].push(part);
  }
  if (columns.some((lines) => !lines.length)) return null;
  const edges = columns.map((lines) => ({ lo: Math.min(...lines.map((l) => l.lo)), hi: Math.max(...lines.map((l) => l.hi)) }));
  if (found.some((f) => f.sure)) {
    // Not believed from an earlier page alone: the columns must look like columns of text.
    if (!found.every((f) => f.sure)) return null;
    const widths = edges.map((e) => e.hi - e.lo);
    if (Math.min(...widths) < 0.6 * Math.max(...widths)) return null;
    if (columns.some((lines, c) => lines.length < 3 || lines.filter((l) => l.hi - l.lo >= 0.7 * widths[c]).length < 0.35 * lines.length)) return null;
    for (const g of gutters) if (!known.some((k) => Math.abs(k - g) <= 3) && known.length < 64) known.push(g);
  }
  return { gutters, left: edges[0].lo, right: edges[edges.length - 1].hi };
}

/**
 * The words of one page put back into lines, in the order they are read: top to bottom, and
 * on a page set in columns, down each column in turn. A line across the whole page (a title
 * over the columns, a heading between two parts of them) stays where it is: what is above
 * it is read first, column by column, then the line, then what is below.
 */
function linesOf(items: TextItem[], toView: (m: number[]) => number[], page: number, width: number, height: number, known: number[]): Line[] {
  const pieces: Piece[] = [];
  for (const item of items) {
    if (typeof item.str !== "string" || !item.str) continue;
    const m = toView(item.transform);
    // Text set sideways (a watermark, a margin note up the side) is not reading text.
    if (Math.abs(m[1]) > Math.abs(m[0]) * 2 && item.str.trim().length > 1) continue;
    const size = Math.hypot(m[2], m[3]) || item.height || 10;
    pieces.push({ str: item.str, x: m[4], y: m[5], w: item.width || 0, size });
  }
  pieces.sort((a, b) => a.y - b.y || a.x - b.x);

  const grouped: Piece[][] = [];
  for (const piece of pieces) {
    const row = grouped[grouped.length - 1];
    if (row && Math.abs(piece.y - row[0].y) <= Math.max(2, 0.45 * Math.max(piece.size, row[0].size))) row.push(piece);
    else grouped.push([piece]);
  }

  // Each row as one line across the page: all there is to it on a page of one column.
  const rows: Piece[][] = [];
  const whole: Omit<Line, "rank" | "rows">[] = [];
  for (const row of grouped) {
    row.sort((a, b) => a.x - b.x);
    const line = lineOf(row, page, width, height);
    if (!line) continue;
    rows.push(row);
    whole.push(line);
  }
  const count = rows.length;
  const ranks = rows.map((_, i) => i);
  const columns = columnsOf(rows, ranks, height, known);
  if (!columns) return whole.map((line, rank) => ({ ...line, rank, rows: count }));

  const { gutters } = columns;
  const centre = (columns.left + columns.right) / 2;
  const size = median(whole.map((l) => l.size)) || 10;
  const join = Math.max(4, 0.7 * size);
  const lines: Line[] = [];
  let band: { rank: number; parts: Piece[][] }[] = [];
  const flush = () => {
    // Rows that keep to one side of the page are not columns by themselves: the short last line of a paragraph set across the page.
    const sides = new Set(band.flatMap((row) => row.parts.flatMap((part, c) => (part.some((p) => p.str.trim()) ? [c] : []))));
    if (sides.size < 2) {
      for (const row of band) lines.push({ ...whole[row.rank], rank: row.rank, rows: count });
      band = [];
      return;
    }
    for (let c = 0; c <= gutters.length; c++) {
      for (const row of band) {
        const line = row.parts[c].length ? lineOf(row.parts[c], page, width, height) : null;
        if (line) lines.push({ ...line, rank: row.rank, rows: count, col: c });
      }
    }
    band = [];
  };
  rows.forEach((row, rank) => {
    const spans = spansOf(row, join);
    let across = spans.some((s) => gutters.some((g) => s.lo < g && s.hi > g));
    if (!across && spans.length === 1 && gutters.length > 1) {
      // Three columns: a short heading centred on the page sits over the middle one without
      // reaching the others. It stands clear of the lines above and below it in every column,
      // which a line of the middle column itself does not: the columns beside it go on.
      const [span] = spans;
      const clear = 1.6 * size;
      const y = whole[rank].y;
      across = Math.abs((span.lo + span.hi) / 2 - centre) <= Math.max(3, 0.01 * width) && (rank === 0 || y - whole[rank - 1].y > clear) && (rank === count - 1 || whole[rank + 1].y - y > clear);
    }
    if (across) {
      flush();
      lines.push({ ...whole[rank], rank, rows: count });
      return;
    }
    const parts: Piece[][] = gutters.map(() => [] as Piece[]).concat([[]]);
    for (const piece of row) parts[columnAt(piece.x + piece.w / 2, gutters)].push(piece);
    band.push({ rank, parts });
  });
  flush();
  return lines;
}

/** Lines into paragraphs: a wider gap, an indented first line, or a short line that ends a sentence starts a new one. */
function paragraphs(lines: Line[]): Para[] {
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) if (lines[i].page === lines[i - 1].page && lines[i].y > lines[i - 1].y) gaps.push(lines[i].y - lines[i - 1].y);
  const leading = median(gaps) || 14;
  // Each page's own left and right edge of the text: left and right pages are not printed alike.
  // On a page set in columns, each column's own.
  const edgeKey = (line: Line) => `${line.page}:${line.col ?? ""}`;
  const edges = new Map<string, { left: number; right: number }>();
  const byPage = new Map<string, Line[]>();
  for (const line of lines) byPage.set(edgeKey(line), [...(byPage.get(edgeKey(line)) ?? []), line]);
  for (const [page, own] of byPage) {
    const xs = own.map((l) => Math.round(l.x));
    const counts = new Map<number, number>();
    for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
    const common = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
    // Most lines start at the margin; a page of nothing but indented lines takes its leftmost.
    const left = (counts.get(common) ?? 0) >= own.length * 0.3 ? common : Math.min(...xs);
    edges.set(page, { left, right: Math.max(...own.map((l) => l.end)) });
  }

  const out: Para[] = [];
  let open: { parts: string[]; size: number; page: number; last: Line } | null = null;
  const close = () => {
    if (!open) return;
    let text = open.parts[0];
    for (let i = 1; i < open.parts.length; i++) {
      const next = open.parts[i];
      // "exam-" at the end of a line and "ple" at the start of the next are one word.
      if (/\p{L}[-\u2010]$/u.test(text) && /^\p{Ll}/u.test(next)) text = text.slice(0, -1) + next;
      // Chinese and Japanese run on from line to line with no space.
      else if (CJK_END.test(text) || CJK_START.test(next)) text += next;
      else text += " " + next;
    }
    out.push({ text, size: open.size, lines: open.parts.length, page: open.page });
    open = null;
  };

  for (const line of lines) {
    if (open) {
      const prev = open.last;
      const edge = edges.get(edgeKey(line))!;
      const prevEdge = edges.get(edgeKey(prev))!;
      // The top of the next column follows the foot of this one as the next page follows this one.
      const samePage = prev.page === line.page && (prev.col === undefined || line.col === undefined || prev.col === line.col);
      const indent = line.x - edge.left;
      const indented = indent > 0.9 * line.size && indent < 8 * line.size && Math.abs(prev.x - prevEdge.left) < 0.6 * prev.size;
      const textWidth = Math.max(1, prevEdge.right - prevEdge.left);
      const short = prev.end < prevEdge.right - 0.12 * textWidth;
      const ended = SENTENCE_END.test(prev.text);
      const resized = Math.abs(line.size - prev.size) > 0.12 * Math.max(line.size, prev.size);
      const gap = samePage ? line.y - prev.y : 0;
      if (resized || indented || (short && ended) || (samePage && (gap > 1.45 * Math.max(leading, prev.size) || gap < 0))) close();
    }
    if (open) {
      open.parts.push(line.text);
      open.last = line;
    } else open = { parts: [line.text], size: line.size, page: line.page, last: line };
  }
  close();
  return out;
}

async function outlinePages(pdf: PdfDocument): Promise<{ title: string; page: number }[]> {
  type Node = { title: string; dest: string | unknown[] | null; items: Node[] };
  let nodes: Node[] = [];
  try {
    nodes = ((await pdf.getOutline()) ?? []) as Node[];
  } catch {
    return [];
  }
  // One entry at the top that only holds the others is the book itself, not a chapter.
  if (nodes.length === 1 && nodes[0].items?.length >= 2) nodes = nodes[0].items;
  const out: { title: string; page: number }[] = [];
  for (const node of nodes.slice(0, 400)) {
    const title = tidy(node.title ?? "").slice(0, 200);
    if (!title || !node.dest) continue;
    try {
      const dest = typeof node.dest === "string" ? await pdf.getDestination(node.dest) : node.dest;
      const ref = Array.isArray(dest) ? dest[0] : null;
      if (ref === null || ref === undefined) continue;
      const page = typeof ref === "number" ? ref : await pdf.getPageIndex(ref as Parameters<PdfDocument["getPageIndex"]>[0]);
      if (Number.isInteger(page) && page >= 0) out.push({ title, page: page + 1 });
    } catch {
      // A bookmark that leads nowhere.
    }
  }
  return out;
}

export async function parsePdf(file: File, context: ParseContext): Promise<ParsedUpload> {
  context.onProgress({ stage: "reading" });
  const base = context.pdfBase ?? PDFJS_BASE;
  const [pdfjs, buffer] = await Promise.all([loadPdfJs(base), file.arrayBuffer()]);
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    enableXfa: false,
    disableFontFace: true,
    verbosity: 0,
    // Where pdf.js finds the standard character tables and fonts a PDF may name without carrying them.
    cMapUrl: `${base}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}/standard_fonts/`,
  });
  let pdf: PdfDocument;
  try {
    pdf = await task.promise;
  } catch (error) {
    await task.destroy().catch(() => undefined);
    throw new UploadError((error as { name?: string } | null)?.name === "PasswordException" ? "locked" : "unreadable");
  }

  try {
    const total = Math.min(pdf.numPages, MAX_PAGES);
    const pages: Line[][] = [];
    let chars = 0;
    // What counts towards "this PDF has text": a Chinese or Japanese character says as much as a short word.
    let weight = 0;
    const gutters: number[] = [];
    for (let n = 1; n <= total; n++) {
      context.onProgress({ stage: "pages", done: n, total });
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const lines = linesOf(content.items as TextItem[], (m) => pdfjs.Util.transform(viewport.transform, m), n, viewport.width, viewport.height, gutters);
      pages.push(lines);
      for (const line of lines) {
        const letters = line.text.replace(/\s+/g, "");
        chars += letters.length;
        weight += letters.length + 2 * (letters.match(CJK_LETTERS)?.length ?? 0);
      }
      page.cleanup();
      if (n === Math.min(SCAN_PAGES, total) && weight < SCAN_MIN_CHARS) throw new UploadError("scanned");
      // The longest books are cut at the same length as any other: no need to read past it.
      if (chars > 7_000_000) break;
      if (n % 4 === 0) await pause();
    }

    // What sits in the top or bottom margin and says the same thing on many pages is not the book.
    const seen = new Map<string, number>();
    const inMargin = (line: Line) => (line.y < line.height * 0.12 && line.rank < 2 ? "top" : line.y > line.height * 0.88 && line.rank >= line.rows - 2 ? "bottom" : null);
    for (const lines of pages) {
      lines.forEach((line) => {
        const zone = inMargin(line);
        const text = marginKey(line.text);
        if (zone && text && line.text.length <= 120) seen.set(`${zone}:${text}`, (seen.get(`${zone}:${text}`) ?? 0) + 1);
      });
    }
    const often = Math.max(3, Math.min(8, Math.ceil(pages.length * 0.3)));
    const body: Line[] = [];
    for (const lines of pages) {
      lines.forEach((line) => {
        const zone = inMargin(line);
        if (zone) {
          if (PAGE_NUMBER.test(line.text) || PAGE_OF.test(line.text)) return;
          const text = marginKey(line.text);
          if (text && (seen.get(`${zone}:${text}`) ?? 0) >= often) return;
        }
        body.push(line);
      });
    }

    const paras = paragraphs(body).filter((p) => !TOC_LINE.test(p.text));
    // The size most of the book is set in.
    const weights = new Map<number, number>();
    for (const p of paras) weights.set(Math.round(p.size * 2) / 2, (weights.get(Math.round(p.size * 2) / 2) ?? 0) + p.text.length);
    const bodySize = [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;

    // Chapters: the PDF's own bookmarks when it has them, otherwise headings found in the text.
    const marks = await outlinePages(pdf);
    const bookmarked = new Set(marks.map((m) => m.page)).size >= 2;
    const blocks: RawBlock[] = [];
    if (bookmarked) {
      const starts = new Map<number, string[]>();
      for (const mark of marks) starts.set(mark.page, [...(starts.get(mark.page) ?? []), mark.title]);
      let at = 0;
      for (const [page, titles] of [...starts].sort((a, b) => a[0] - b[0])) {
        while (at < paras.length && paras[at].page < page) at++;
        let from = at;
        for (const title of titles) {
          // The bookmark's own words on the page, if they are there, are the heading.
          let hit = -1;
          for (let i = from; i < paras.length && paras[i].page === page; i++) {
            const text = key(paras[i].text);
            if (paras[i].text.length <= 200 && text && (key(title).includes(text) || text.includes(key(title)))) {
              hit = i;
              break;
            }
          }
          if (hit === -1) {
            // Not printed on the page: the bookmark's title stands at the top of it.
            paras.splice(from, 0, { text: title, size: bodySize, lines: 1, page, heading: 1 });
            from++;
          } else {
            // A title printed on two lines ("CHAPTER I" above "The Lamp") is one heading.
            let last = hit;
            while (last + 1 < paras.length && paras[last + 1].page === page && paras[last + 1].text.length <= 200 && key(paras[last + 1].text) && key(title).includes(key(paras[last + 1].text))) last++;
            paras.splice(hit, last - hit + 1, { text: title, size: bodySize, lines: 1, page, heading: 1 });
            from = hit + 1;
          }
        }
      }
    }
    for (const p of paras) {
      if (p.heading) {
        blocks.push({ kind: "heading", text: p.text.slice(0, 200), level: p.heading });
        continue;
      }
      const brief = p.lines <= 3 && p.text.length <= 160;
      if (brief && p.lines <= 2 && isChapterHeading(p.text)) blocks.push({ kind: "heading", text: p.text, level: bookmarked ? 2 : 1 });
      else if (brief && p.size > bodySize * 1.18 && /\p{L}/u.test(p.text)) blocks.push({ kind: "heading", text: p.text, level: bookmarked ? 2 : 1, weak: true });
      else blocks.push({ kind: "paragraph", text: p.text });
    }

    // Its name: what the PDF says of itself, when that is a name and not a file or a program.
    let named = "";
    let author: string | null = null;
    let language: string | null = null;
    try {
      const info = ((await pdf.getMetadata()).info ?? {}) as { Title?: unknown; Author?: unknown; Language?: unknown };
      const raw = cleanTitle(typeof info.Title === "string" ? info.Title.replace(/^Microsoft Word\s*-\s*/i, "") : "");
      if (raw.length >= 2 && /\p{L}/u.test(raw) && !/^untitled\b/i.test(raw) && !/\.(?:docx?|pdf|indd|tex|dvi|rtf|odt|pages|qxd)$/i.test(raw)) named = raw;
      const by = cleanAuthor(typeof info.Author === "string" ? info.Author : "");
      if (by && by.length >= 2 && /\p{L}/u.test(by)) author = by;
      language = cleanLanguage(typeof info.Language === "string" ? info.Language : null);
    } catch {
      // No description: the file's name will do.
    }
    const title = named || titleFromFileName(file.name);
    const { chapters, length } = finishBlocks(blocks, title, context);

    // The first page, drawn small, is the cover.
    let cover: Blob | null = null;
    try {
      const page = await pdf.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, COVER_HEIGHT / Math.max(1, base.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const context2d = canvas.getContext("2d");
      if (context2d) {
        await page.render({ canvas, canvasContext: context2d, viewport } as Parameters<typeof page.render>[0]).promise;
        cover = await canvasBlob(canvas);
      }
      page.cleanup();
    } catch {
      cover = null;
    }

    return { format: "pdf", title, author, language, chapters, length, cover };
  } finally {
    await task.destroy().catch(() => undefined);
  }
}
