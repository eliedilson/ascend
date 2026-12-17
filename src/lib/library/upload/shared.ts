/**
 * A person's own book, read on their device: the chosen file is turned into chapters of
 * plain text here, in the browser, and only that text (and a cover picture) is ever stored.
 * The file itself never leaves the device.
 *
 * Nothing in this folder touches the page: documents are parsed with DOMParser into
 * documents of their own, and only their text is read.
 */
import { MAX_BLOCK_CHARS, parseBlocks, tidy, type ParsedBook, type RawBlock } from "../parse";
import { MAX_STORED_BYTES } from "../stored-text";
import type { LibraryBlock, LibraryChapter } from "../types";

/** The largest file a person may choose. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
/** How many books of their own one person may keep at most (with premium, or where subscriptions are off). The free limit is in premium-limits.ts. */
export const MAX_USER_BOOKS = 50;
export const MAX_UPLOAD_TITLE = 200;
export const MAX_UPLOAD_AUTHOR = 120;

export type UploadFormat = "epub" | "pdf" | "txt";
export type UploadProblem = "too-big" | "unsupported" | "scanned" | "protected" | "locked" | "empty" | "unreadable";

/** A file that cannot be added, with the reason as a code the page turns into a sentence. */
export class UploadError extends Error {
  problem: UploadProblem;
  constructor(problem: UploadProblem) {
    super(problem);
    this.name = "UploadError";
    this.problem = problem;
  }
}

export type UploadProgress = { stage: "reading" } | { stage: "pages" | "sections"; done: number; total: number };

export type ParseContext = {
  onProgress: (progress: UploadProgress) => void;
  /** "Part 3", in the reader's language, for a book with no chapters of its own. */
  partTitle: (n: number) => string;
  /** The sentence added at the end of a book that was too long to keep whole. */
  cutNote: string;
  /** Where the page serves pdf.js from. Only the PDF reader uses it. */
  pdfBase?: string;
};

export type ParsedUpload = {
  format: UploadFormat;
  title: string;
  author: string | null;
  language: string | null;
  chapters: LibraryChapter[];
  length: number;
  /** A JPEG no taller than 600px, or null: the page then draws a cloth cover. */
  cover: Blob | null;
};

/** Lets the page draw between two pieces of work. */
export const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function formatOf(file: { name: string; type: string }): UploadFormat | null {
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (ext === "epub" || ext === "pdf" || ext === "txt") return ext;
  if (ext) return null;
  if (file.type === "application/epub+zip") return "epub";
  if (file.type === "application/pdf") return "pdf";
  if (file.type === "text/plain") return "txt";
  return null;
}

/** "pride_and_prejudice-jane.austen.epub" → "pride and prejudice jane.austen" */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[a-z0-9]{1,5}$/i, "");
  return tidy(base.replace(/[_]+/g, " ").replace(/\s*-\s*/g, " - ")).slice(0, MAX_UPLOAD_TITLE) || "Book";
}

export const cleanTitle = (value: string | null | undefined) => tidy(value ?? "").slice(0, MAX_UPLOAD_TITLE);
export const cleanAuthor = (value: string | null | undefined) => tidy(value ?? "").slice(0, MAX_UPLOAD_AUTHOR) || null;
export function cleanLanguage(value: string | null | undefined): string | null {
  const m = /^([a-z]{2})(?:[-_]|$)/i.exec((value ?? "").trim());
  return m ? m[1].toLowerCase() : null;
}

/** The stored file has a size limit in bytes, and some alphabets take two or three bytes a letter: such a book is cut a little earlier. */
function fitStored(chapters: LibraryChapter[]): { chapters: LibraryChapter[]; length: number; cut: boolean } {
  const encoder = new TextEncoder();
  const room = MAX_STORED_BYTES - 3 * MAX_BLOCK_CHARS - 1_000;
  const kept: LibraryChapter[] = [];
  let bytes = 32;
  let length = 0;
  for (const chapter of chapters) {
    bytes += encoder.encode(JSON.stringify(chapter.title)).length + 24;
    const blocks: LibraryBlock[] = [];
    for (const block of chapter.blocks) {
      const size = encoder.encode(JSON.stringify(block.text)).length + 32;
      if (bytes + size > room) {
        if (blocks.length) kept.push({ title: chapter.title, blocks });
        return { chapters: kept, length, cut: true };
      }
      bytes += size;
      length += block.text.length;
      blocks.push(block);
    }
    if (blocks.length) kept.push({ title: chapter.title, blocks });
  }
  return { chapters: kept, length, cut: false };
}

/** The parser's result made final: parts named in the reader's language, and a note where a very long book was cut. */
export function finish(parsed: ParsedBook, context: ParseContext): { chapters: LibraryChapter[]; length: number } {
  const named = parsed.autoParts ? parsed.chapters.map((c, i) => ({ ...c, title: context.partTitle(i + 1) })) : parsed.chapters;
  const fitted = fitStored(named);
  let { chapters, length } = fitted;
  if (!chapters.length || length < 1) throw new UploadError("empty");
  if (parsed.truncated || fitted.cut) {
    const note = context.cutNote.slice(0, MAX_BLOCK_CHARS);
    const last = chapters[chapters.length - 1];
    chapters = [...chapters.slice(0, -1), { ...last, blocks: [...last.blocks, { kind: "paragraph" as const, text: note }] }];
    length += note.length;
  }
  return { chapters, length };
}

export const finishBlocks = (blocks: RawBlock[], title: string, context: ParseContext) => finish(parseBlocks(blocks, { title }), context);

/** Bytes as text: UTF-8 unless a byte-order mark says UTF-16; Windows-1252 when it is not valid UTF-8. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!utf8.includes("\ufffd")) return utf8;
  try {
    return new TextDecoder("windows-1252").decode(bytes);
  } catch {
    return utf8;
  }
}

const COVER_HEIGHT = 600;

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob && blob.size > 0 ? blob : null), "image/jpeg", 0.8);
    } catch {
      resolve(null);
    }
  });
}

/** Any picture drawn again as a JPEG no taller than 600px: small, and certainly a picture. */
export async function coverFromImage(image: Blob): Promise<Blob | null> {
  let source: ImageBitmap | HTMLImageElement | null = null;
  let url = "";
  try {
    if (typeof createImageBitmap === "function") source = await createImageBitmap(image).catch(() => null);
    if (!source) {
      // An image element that is never put in the page: it only decodes the picture.
      url = URL.createObjectURL(image);
      source = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      });
    }
    if (!source) return null;
    const width = "naturalWidth" in source ? source.naturalWidth : source.width;
    const height = "naturalHeight" in source ? source.naturalHeight : source.height;
    if (!width || !height) return null;
    const scale = Math.min(1, COVER_HEIGHT / height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return await canvasBlob(canvas);
  } catch {
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
    if (source && "close" in source) source.close();
  }
}

export { canvasBlob, COVER_HEIGHT };
