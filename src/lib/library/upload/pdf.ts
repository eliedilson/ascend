import { isChapterHeading, tidy, TOC_LINE, type RawBlock } from "../parse";
import { canvasBlob, cleanAuthor, cleanLanguage, cleanTitle, COVER_HEIGHT, finishBlocks, pause, titleFromFileName, UploadError, type ParseContext, type ParsedUpload } from "./shared";

/**
 * A PDF with a text layer, read with pdf.js. A PDF is a drawing of pages, not a text: the
 * words are found by where they sit, put back into lines, and the lines into paragraphs.
 * What repeats at the top or bottom of the pages (a running title, a page number) is left
 * out. A PDF that is only pictures of pages has no words to find and is refused.
 *
 * pdf.js is not part of the app's own code: its two files are served as they are from
 * /pdfjs (see scripts/copy-pdf-worker.mjs) and fetched only when someone picks a PDF.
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

type Line = { text: string; x: number; end: number; y: number; size: number; page: number; height: number; width: number };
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

/** The words of one page put back into lines, top to bottom. */
function linesOf(items: TextItem[], toView: (m: number[]) => number[], page: number, width: number, height: number): Line[] {
  type Piece = { str: string; x: number; y: number; w: number; size: number };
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

  const rows: Piece[][] = [];
  for (const piece of pieces) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(piece.y - row[0].y) <= Math.max(2, 0.45 * Math.max(piece.size, row[0].size))) row.push(piece);
    else rows.push([piece]);
  }

  const lines: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    let end = row[0].x;
    for (const piece of row) {
      const gap = piece.x - end;
      if (text && gap > 0.18 * piece.size && !/\s$/.test(text) && !/^\s/.test(piece.str)) text += " ";
      text += piece.str;
      end = Math.max(end, piece.x + piece.w);
    }
    const clean = tidy(text);
    if (!clean) continue;
    const real = row.filter((p) => p.str.trim());
    const first = real[0] ?? row[0];
    // The line's size is that of most of its letters, so one large initial does not make a heading.
    const size = median(real.flatMap((p) => Array<number>(Math.max(1, Math.min(40, p.str.trim().length))).fill(p.size))) || first.size;
    lines.push({ text: clean, x: first.x, end, y: first.y, size, page, height, width });
  }
  return lines;
}

/** Lines into paragraphs: a wider gap, an indented first line, or a short line that ends a sentence starts a new one. */
function paragraphs(lines: Line[]): Para[] {
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) if (lines[i].page === lines[i - 1].page && lines[i].y > lines[i - 1].y) gaps.push(lines[i].y - lines[i - 1].y);
  const leading = median(gaps) || 14;
  // Each page's own left and right edge of the text: left and right pages are not printed alike.
  const edges = new Map<number, { left: number; right: number }>();
  const byPage = new Map<number, Line[]>();
  for (const line of lines) byPage.set(line.page, [...(byPage.get(line.page) ?? []), line]);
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
      if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(next)) text = text.slice(0, -1) + next;
      else text += " " + next;
    }
    out.push({ text, size: open.size, lines: open.parts.length, page: open.page });
    open = null;
  };

  for (const line of lines) {
    if (open) {
      const prev = open.last;
      const edge = edges.get(line.page)!;
      const prevEdge = edges.get(prev.page)!;
      const samePage = prev.page === line.page;
      const indent = line.x - edge.left;
      const indented = indent > 0.9 * line.size && indent < 8 * line.size && Math.abs(prev.x - prevEdge.left) < 0.6 * prev.size;
      const textWidth = Math.max(1, prevEdge.right - prevEdge.left);
      const short = prev.end < prevEdge.right - 0.12 * textWidth;
      const ended = /[.!?:"”’»)\]]$/.test(prev.text);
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
  const [pdfjs, buffer] = await Promise.all([loadPdfJs(context.pdfBase ?? PDFJS_BASE), file.arrayBuffer()]);
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), enableXfa: false, disableFontFace: true, verbosity: 0 });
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
    for (let n = 1; n <= total; n++) {
      context.onProgress({ stage: "pages", done: n, total });
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const lines = linesOf(content.items as TextItem[], (m) => pdfjs.Util.transform(viewport.transform, m), n, viewport.width, viewport.height);
      pages.push(lines);
      for (const line of lines) chars += line.text.replace(/\s+/g, "").length;
      page.cleanup();
      if (n === Math.min(SCAN_PAGES, total) && chars < SCAN_MIN_CHARS) throw new UploadError("scanned");
      // The longest books are cut at the same length as any other: no need to read past it.
      if (chars > 7_000_000) break;
      if (n % 4 === 0) await pause();
    }

    // What sits in the top or bottom margin and says the same thing on many pages is not the book.
    const seen = new Map<string, number>();
    const inMargin = (line: Line, index: number, count: number) => (line.y < line.height * 0.12 && index < 2 ? "top" : line.y > line.height * 0.88 && index >= count - 2 ? "bottom" : null);
    for (const lines of pages) {
      lines.forEach((line, i) => {
        const zone = inMargin(line, i, lines.length);
        const text = marginKey(line.text);
        if (zone && text && line.text.length <= 120) seen.set(`${zone}:${text}`, (seen.get(`${zone}:${text}`) ?? 0) + 1);
      });
    }
    const often = Math.max(3, Math.min(8, Math.ceil(pages.length * 0.3)));
    const body: Line[] = [];
    for (const lines of pages) {
      lines.forEach((line, i) => {
        const zone = inMargin(line, i, lines.length);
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
