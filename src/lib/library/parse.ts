/**
 * Turns a book's source (HTML or plain text) into chapters of plain-text blocks.
 *
 * Nothing here ever returns markup: tags are dropped, entities decoded, and what is left is
 * text. Pure functions with no dependency, so they can be checked on their own.
 */
import type { LibraryBlock, LibraryChapter } from "./types";

/** A whole book is cut at this many characters of reading text. */
export const MAX_BOOK_CHARS = 6_000_000;
/** One block is at most about this long, so the reader can always fill a page. */
export const MAX_BLOCK_CHARS = 4_000;
/** A book with no chapters of its own is divided into parts of about this size. */
export const PART_CHARS = 12_000;
const MAX_TITLE = 200;

/** level 1 starts a chapter; level 2 is a heading inside one. `weak` marks a guess (a line in capitals). */
export type RawBlock = { kind: LibraryBlock["kind"]; text: string; level?: 1 | 2; weak?: boolean };
type Raw = RawBlock;

export type ParseOptions = {
  /** The book's title: names the pages that come before the first chapter. */
  title?: string;
  /** Scanned text (Internet Archive): page numbers and running headers are noise, lines break mid-word. */
  ocr?: boolean;
};

export type ParsedBook = {
  chapters: LibraryChapter[];
  /** Total characters over all blocks. */
  length: number;
  /** The book was longer than MAX_BOOK_CHARS and was cut. */
  truncated: boolean;
  /** No chapters were found: the titles are "Part 1", "Part 2"… and may be translated by the caller. */
  autoParts: boolean;
};

// ── entities and whitespace ─────────────────────────────────────────────────

const LATIN1 =
  "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml";
const ENTITIES: Record<string, number> = {
  amp: 38, lt: 60, gt: 62, quot: 34, apos: 39, OElig: 338, oelig: 339, Scaron: 352, scaron: 353, Yuml: 376, circ: 710, tilde: 732,
  ensp: 8194, emsp: 8195, thinsp: 8201, zwnj: 8204, zwj: 8205, lrm: 8206, rlm: 8207, ndash: 8211, mdash: 8212, lsquo: 8216, rsquo: 8217,
  sbquo: 8218, ldquo: 8220, rdquo: 8221, bdquo: 8222, dagger: 8224, Dagger: 8225, bull: 8226, hellip: 8230, permil: 8240, prime: 8242,
  Prime: 8243, lsaquo: 8249, rsaquo: 8250, euro: 8364, trade: 8482, larr: 8592, rarr: 8594, minus: 8722,
};
LATIN1.split(" ").forEach((name, i) => (ENTITIES[name] = 160 + i));

const fromCode = (code: number, whole: string) => {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return whole;
  // Control characters have no place in reading text.
  if (code < 32 || (code >= 127 && code < 160)) return " ";
  return String.fromCodePoint(code);
};

export function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(#[xX][0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z][a-zA-Z0-9]{1,10});/g, (whole, body: string) => {
    if (body[0] === "#") return fromCode(body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10), whole);
    return Object.prototype.hasOwnProperty.call(ENTITIES, body) ? String.fromCodePoint(ENTITIES[body]) : whole;
  });
}

/** One line of text: odd spaces become plain ones, invisible characters go, runs of spaces collapse. */
export const tidy = (text: string) =>
  text
    .replace(/[\u00ad\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060\ufeff]/g, "")
    .replace(/[\s\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+/g, " ")
    .trim();

// ── what counts as a heading ────────────────────────────────────────────────

const ORDINAL =
  "(?:the\\s+)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|last|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth))?" +
  "|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa]|s[ée]tim[oa]|oitav[oa]|non[oa]|d[ée]cim[oa]|[úu]ltim[oa]";
const KEYED = new RegExp(
  "^(chapter|chap\\.?|book|part|volume|vol\\.?|section|act|scene|canto|letter|stave|lecture|cap[íi]tulo|livro|parte|acto|ato|cena|carta|tomo|chapitre|livre|kapitel)\\s+" +
    "(\\d{1,4}|[ivxlcdm]{1,8}|" + ORDINAL + ")(?![\\p{L}\\p{N}])\\s*(.*)$",
  "iu",
);
const ROMAN = /^(?=[CLXVI])C{0,2}(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;
const NAMED =
  /^(preface|introduction|prologue|epilogue|foreword|afterword|conclusion|postscript|dedication|appendix(?:\s+[a-z\d]{1,4})?|author[’']?s (?:note|preface)|to the reader|pref[áa]cio|introdu[çc][ãa]o|pr[óo]logo|ep[íi]logo|conclus[ãa]o|posf[áa]cio|dedicat[óo]ria|ao leitor|advert[êe]ncia)[.:]?$/i;
const CONTENTS = /^(?:table of contents|contents|list of illustrations|illustrations|[íi]ndice|sum[áa]rio|table des mati[èe]res|inhalt)[.:]?$/i;
const THE_END = /^(?:the end|finis|fim|fin|end)[.!]?$/i;
const hasLetters = (s: string) => /\p{L}.*\p{L}.*\p{L}/u.test(s);
const isCaps = (s: string) => hasLetters(s) && s === s.toUpperCase() && s !== s.toLowerCase();

/** "CHAPTER I", "Chapter 1. Title", "BOOK ONE", "PART II", "Capítulo X"… */
function keyed(line: string): boolean {
  const m = KEYED.exec(line);
  if (!m || line.length > 120) return false;
  const rest = m[3];
  if (!rest) return true;
  if (/^[.:,;—–\-]/.test(rest) || isCaps(line)) return true;
  // "Chapter 1 The Beginning" is a heading; "Book I had read" is a sentence.
  return /^\d/.test(m[2]) && rest.length <= 60 && !/[.!?]\s+\S/.test(rest);
}
const numbered = (line: string) => ROMAN.test(line.replace(/\.$/, "")) || /^\d{1,3}\.?$/.test(line);
/** A heading that names a chapter by number, as opposed to a title in words. */
const strong = (title: string) => keyed(title) || numbered(title);

// ── HTML ────────────────────────────────────────────────────────────────────

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const BLOCK = new Set([
  "address", "article", "aside", "blockquote", "body", "center", "dd", "div", "dl", "dt", "fieldset", "footer", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "hr", "html", "li", "main", "ol", "p", "pre", "section", "tr", "td", "th", "ul",
]);
const SKIP_TAG = new Set([
  "head", "noscript", "template", "svg", "math", "table", "nav", "figure", "figcaption", "iframe", "object", "form", "button", "select", "textarea",
  "audio", "video", "canvas", "map", "title",
]);
const RAW_TEXT = new Set(["script", "style"]);
const SKIP_CLASS =
  /^(?:toc|contents|tableofcontents|pagenum|pageno|pagenumber|page-number|ws-pagenum|pagination|mw-editsection|reference|references|reflist|mw-references-wrap|mw-cite-backlink|noprint|noexport|ws-noexport|navbox|fnanchor|pg-boilerplate|pgheader|pgfooter|printfooter|catlinks|hatnote|licensecontainer|license-container|wst-header|ws-header|header_notes|sisterproject|mw-pt-languages|mw-empty-elt)$/i;
const SKIP_ID = /^(?:toc|pg-header|pg-footer|pg-machine-header|headerContainer|footertemplate|catlinks|mw-navigation|siteSub|contentSub|jump-to-nav)$/i;
const VERSE_CLASS = /^(?:poem|poetry|verse|stanza|poetry-container|ws-poem|wst-poem)$/i;
const TAG = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[!?][^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const BR = "\u0001";

function attr(attrs: string, name: string): string {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : "";
}

type Open = { name: string; skip: boolean; quote: boolean; verse: boolean; pre: boolean; heading: 0 | 1 | 2; link: boolean };

function htmlToRaw(html: string): Raw[] {
  const out: Raw[] = [];
  const stack: Open[] = [];
  let buf = "";
  // Characters of real text in the block, and how many of them sit inside a link to the same page.
  let chars = 0;
  let linked = 0;
  const count = (key: "skip" | "quote" | "verse" | "pre" | "link") => stack.reduce((n, o) => n + (o[key] ? 1 : 0), 0);
  const heading = () => stack.reduce<0 | 1 | 2>((h, o) => o.heading || h, 0);

  const flush = () => {
    const level = heading();
    const inVerse = count("verse") > 0;
    const inQuote = count("quote") > 0;
    const lines = buf
      .replace(/[^\S\u0001]+|\u00a0/g, " ")
      .split(BR)
      .map(tidy)
      .filter(Boolean);
    const allLinked = chars > 0 && linked >= chars;
    buf = "";
    chars = 0;
    linked = 0;
    if (!lines.length) return;
    const joined = lines.join(" ");
    if (level && joined.length <= MAX_TITLE) {
      out.push({ kind: "heading", text: joined, level });
      return;
    }
    // A line that is nothing but a link to another place in the same page is a table of contents entry.
    if (allLinked) return;
    if (inVerse || (lines.length >= 2 && lines.every((l) => l.length <= 80))) out.push({ kind: "verse", text: lines.join("\n") });
    else out.push({ kind: inQuote ? "quote" : "paragraph", text: joined });
  };

  const text = (piece: string) => {
    if (!piece || count("skip")) return;
    const decoded = decodeEntities(piece);
    const value = count("pre") ? decoded.replace(/\r\n?|\n/g, BR) : decoded;
    const real = value.replace(/\s+/g, "").length;
    chars += real;
    if (count("link")) linked += real;
    buf += value;
  };

  let last = 0;
  TAG.lastIndex = 0;
  for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
    text(html.slice(last, m.index));
    last = TAG.lastIndex;
    const name = m[2]?.toLowerCase();
    if (!name) continue; // a comment, doctype or processing instruction
    const closing = m[1] === "/";
    const attrs = m[3] ?? "";

    if (!closing && RAW_TEXT.has(name)) {
      // Script and style may contain "<": jump straight to the closing tag.
      const end = html.toLowerCase().indexOf(`</${name}`, last);
      last = end === -1 ? html.length : end;
      TAG.lastIndex = last;
      continue;
    }
    if (name === "br") {
      if (!count("skip")) buf += BR;
      continue;
    }
    if (closing) {
      const at = stack.map((o) => o.name).lastIndexOf(name);
      if (at === -1) continue;
      if (BLOCK.has(name) || stack.slice(at).some((o) => BLOCK.has(o.name))) flush();
      stack.length = at;
      continue;
    }
    if (BLOCK.has(name)) {
      flush();
      // A paragraph or list item ends where the next one begins.
      const top = stack[stack.length - 1];
      if (top && ((name === "p" && top.name === "p") || (name === "li" && top.name === "li"))) stack.pop();
    }
    if (VOID.has(name) || /\/\s*$/.test(attrs)) continue;
    const classes = attr(attrs, "class").split(/\s+/).filter(Boolean);
    const h = /^h([1-6])$/.exec(name);
    stack.push({
      name,
      skip: SKIP_TAG.has(name) || classes.some((c) => SKIP_CLASS.test(c)) || SKIP_ID.test(attr(attrs, "id")),
      quote: name === "blockquote",
      verse: name === "pre" || classes.some((c) => VERSE_CLASS.test(c)),
      pre: name === "pre",
      heading: h ? (Number(h[1]) <= 3 ? 1 : 2) : 0,
      link: name === "a" && attr(attrs, "href").startsWith("#"),
    });
  }
  text(html.slice(last));
  flush();

  // Poems marked up one line per element: put the lines back together.
  const merged: Raw[] = [];
  const growing = new Set<Raw>();
  for (const raw of out) {
    const prev = merged[merged.length - 1];
    const oneLine = raw.kind === "verse" && !raw.text.includes("\n");
    if (oneLine && prev && growing.has(prev) && prev.text.length + raw.text.length < 1_600 && prev.text.split("\n").length < 24) {
      prev.text += "\n" + raw.text;
      continue;
    }
    if (oneLine) growing.add(raw);
    merged.push(raw);
  }
  return merged;
}

// ── plain text ──────────────────────────────────────────────────────────────

const percentile = (values: number[], p: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
};
export const TOC_LINE = /(?:\.{3,}|\s{3,}|\. \. \.)\s*(?:\d{1,4}|[ivxlc]{1,7})$/i;

function plainToRaw(source: string, ocr: boolean): Raw[] {
  const text = source
    .replace(/^\ufeff/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\f/g, "\n\n")
    .replace(/\t/g, "    ")
    // Control characters left by scanning software.
    .replace(/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/g, " ");

  type Para = { lines: string[]; blanks: number };
  const paras: Para[] = [];
  let current: string[] = [];
  let blanks = 2;
  let pending = 2;
  for (const line of text.split("\n")) {
    if (line.trim() === "") {
      if (current.length) {
        paras.push({ lines: current, blanks });
        current = [];
        pending = 0;
      }
      pending++;
      continue;
    }
    if (!current.length) blanks = pending;
    current.push(line.replace(/\s+$/, ""));
  }
  if (current.length) paras.push({ lines: current, blanks });

  // How wide a full line is in this book, to tell wrapped prose from verse.
  const widths: number[] = [];
  for (const p of paras) for (let i = 0; i < p.lines.length - 1; i++) widths.push(p.lines[i].trim().length);
  const wrap = widths.length >= 20 ? Math.max(30, percentile(widths, 0.9)) : 70;

  // Scans repeat the book's title at the top of every page.
  const repeats = new Map<string, number>();
  const headerKey = (line: string) => line.replace(/[\d\s.,;:·•*|_—–-]+/g, " ").trim().toLowerCase();
  if (ocr) {
    for (const p of paras) {
      if (p.lines.length !== 1) continue;
      const key = headerKey(p.lines[0]);
      if (key.length >= 3 && key.length <= 70) repeats.set(key, (repeats.get(key) ?? 0) + 1);
    }
  }

  const out: Raw[] = [];
  let afterContents = false;
  for (const p of paras) {
    // _italics_ are marked with underscores in Project Gutenberg's plain text.
    const lines = p.lines.map((l) => tidy(l.replace(/_(\S(?:[^_\n]*\S)?)_/g, "$1"))).filter(Boolean);
    if (!lines.length) continue;
    const whole = lines.join(" ");
    if (/^\[(?:Illustration|Ilustra[çc][ãa]o|Frontispiece|Picture)\b[^\]]*\]$/i.test(whole)) continue;
    if (!/[\p{L}\p{N}]/u.test(whole)) continue; // * * * * *, -----, ______
    if (lines.length === 1) {
      const line = lines[0];
      if (ocr) {
        if (/^[\[(\-—–]?\s*(?:\d{1,4}|[ivxlc]{1,7})\s*[\])\-—–]?$/.test(line)) continue; // a page number
        if ((repeats.get(headerKey(line)) ?? 0) >= 5) continue; // a running header
      }
      if (CONTENTS.test(line)) {
        afterContents = true;
        continue;
      }
      if (THE_END.test(line)) {
        out.push({ kind: "heading", text: line, level: 2 });
        continue;
      }
    }

    // Headings: one line, or a numbered line with its title underneath.
    if (lines.length <= 3 && whole.length <= MAX_TITLE) {
      const first = lines[0];
      if (keyed(first) && lines.slice(1).every((l) => l.length <= 80 && !keyed(l))) {
        const rest = lines.slice(1).join(" ");
        out.push({ kind: "heading", text: rest ? `${first}${/[.:—–\-]$/.test(first) ? "" : "."} ${rest}` : first, level: 1 });
        afterContents = false;
        continue;
      }
      if (lines.length === 1) {
        if (numbered(first) || NAMED.test(first)) {
          out.push({ kind: "heading", text: first, level: 1 });
          afterContents = false;
          continue;
        }
        if (isCaps(first) && first.length <= 70 && !/[,;]$/.test(first)) {
          out.push({ kind: "heading", text: first, level: !ocr && p.blanks >= 2 ? 1 : 2, weak: true });
          continue;
        }
      }
    }

    // Tables of contents: lines that are chapter names or end in a page number.
    if (lines.length >= 3 && lines.filter((l) => keyed(l) || numbered(l) || TOC_LINE.test(l)).length >= lines.length * 0.6) continue;
    if (afterContents) {
      if (lines.every((l) => l.length <= 90) && whole.length <= 600) continue;
      afterContents = false;
    }

    const n = lines.length;
    const longest = Math.max(...lines.map((l) => l.length));
    const full = lines.slice(0, -1).filter((l) => l.length >= wrap * 0.8).length;
    if (n >= 2 && full / (n - 1) < 0.25 && longest <= wrap * 0.92) {
      out.push({ kind: "verse", text: lines.join("\n") });
      continue;
    }
    let joined = lines[0];
    for (let i = 1; i < n; i++) {
      const next = lines[i];
      if (/[\p{L}]-$/u.test(joined) && !/--$/.test(joined)) {
        // In a scan, a hyphen at the end of a line is a word broken in two.
        joined = ocr && /^\p{Ll}/u.test(next) ? joined.slice(0, -1) + next : joined + next;
      } else if (/--$/.test(joined) || /—$/.test(joined)) joined += next;
      else joined += " " + next;
    }
    const indented = p.lines.every((l) => /^ {4,}\S/.test(l));
    out.push({ kind: indented && n >= 2 ? "quote" : "paragraph", text: joined });
  }

  if (!ocr) return out;
  // A page break in a scan cuts a paragraph in two: join the halves.
  const joinedUp: Raw[] = [];
  for (const raw of out) {
    const prev = joinedUp[joinedUp.length - 1];
    if (raw.kind === "paragraph" && prev?.kind === "paragraph" && !/[.!?:;"”’)\]]$/.test(prev.text) && /^\p{Ll}/u.test(raw.text)) {
      prev.text = /\p{L}-$/u.test(prev.text) ? prev.text.slice(0, -1) + raw.text : prev.text + " " + raw.text;
    } else joinedUp.push(raw);
  }
  return joinedUp;
}

// ── from blocks to a book ───────────────────────────────────────────────────

const PG_START = /\*{3}\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK|\*END\*?\s*THE SMALL PRINT/i;
const PG_END = /\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK|^End of (?:the |this )?Project Gutenberg(?:'s|’s)? |\*{3}\s*START: FULL LICENSE/i;
const PG_CREDIT =
  /^(?:Produced by|E-?text prepared by|Transcribed (?:from|by)|This e-?text was (?:prepared|produced)|Prepared by|Text file produced by|HTML file produced by|Updated editions will replace|Credits:)/i;

/** Removes Project Gutenberg's header and licence, which wrap every one of its books. */
function withoutBoilerplate(raws: Raw[]): Raw[] {
  let start = -1;
  const lookIn = Math.min(raws.length, Math.max(400, Math.floor(raws.length * 0.4)));
  for (let i = 0; i < lookIn; i++) if (PG_START.test(raws[i].text)) start = i;
  let body = start === -1 ? raws : raws.slice(start + 1);
  const end = body.findIndex((r) => PG_END.test(r.text));
  if (end !== -1) body = body.slice(0, end);
  let lead = 0;
  while (lead < Math.min(6, body.length) && (PG_CREDIT.test(body[lead].text) || /Project Gutenberg|Distributed Proofread|pgdp\.net/i.test(body[lead].text))) lead++;
  body = body.slice(lead);
  return body.filter((r) => !/^\[(?:Illustration|Ilustra[çc][ãa]o)\b[^\]]*\]$/i.test(r.text) && !(r.kind === "heading" && CONTENTS.test(r.text)));
}

function splitLong(block: LibraryBlock): LibraryBlock[] {
  if (block.text.length <= MAX_BLOCK_CHARS) return [block];
  const target = MAX_BLOCK_CHARS * 0.8;
  const pieces: string[] = block.kind === "verse" ? block.text.split(/(?<=\n)/) : (block.text.match(/[^.!?…。！？]+(?:[.!?…。！？]+["'”’»)\]」』）]*\s*|$)/g) ?? [block.text]);
  const parts: string[] = [];
  let acc = "";
  const push = () => {
    if (acc.trim()) parts.push(block.kind === "verse" ? acc.replace(/\n+$/, "") : acc.trim());
    acc = "";
  };
  for (let piece of pieces) {
    // A sentence longer than a block is cut at a space.
    while (piece.length > MAX_BLOCK_CHARS) {
      push();
      let cut = piece.lastIndexOf(" ", MAX_BLOCK_CHARS);
      if (cut < MAX_BLOCK_CHARS / 2) cut = MAX_BLOCK_CHARS;
      parts.push(piece.slice(0, cut).trim());
      piece = piece.slice(cut);
    }
    if (acc.length + piece.length > target && acc) push();
    acc += piece;
  }
  push();
  return parts.filter(Boolean).map((text) => ({ kind: block.kind, text }));
}

function structure(input: Raw[], options: ParseOptions): ParsedBook {
  const raws = withoutBoilerplate(input);
  // When a book numbers its chapters, a line in capitals is not a new chapter.
  if (raws.filter((r) => r.level === 1 && !r.weak && strong(r.text)).length >= 3) for (const r of raws) if (r.weak && r.level === 1) r.level = 2;

  type Draft = { title: string; blocks: LibraryBlock[]; body: number };
  const drafts: Draft[] = [];
  let open: Draft = { title: tidy(options.title ?? "").slice(0, MAX_TITLE), blocks: [], body: 0 };
  let front = true;
  for (const raw of raws) {
    if (raw.kind === "heading" && raw.level === 1) {
      const title = raw.text.slice(0, MAX_TITLE);
      if (!front && open.body === 0) {
        // Two headings in a row: a number and its title belong together; anything else
        // (a table of contents, a title page) leaves nothing to read and is dropped.
        open = strong(open.title) && !strong(title) && !/[\p{L}]{3,}.*[.:—–-]\s+\S/u.test(open.title) ? { title: `${open.title.replace(/[.:\s]+$/, "")}. ${title}`.slice(0, MAX_TITLE), blocks: [], body: 0 } : { title, blocks: [], body: 0 };
        continue;
      }
      if (open.body > 0) drafts.push(open);
      open = { title, blocks: [], body: 0 };
      front = false;
      continue;
    }
    const kind = raw.kind;
    for (const block of splitLong({ kind, text: raw.text })) {
      open.blocks.push(block);
      if (kind !== "heading") open.body += block.text.length;
    }
  }
  if (open.body > 0) drafts.push(open);

  let chapters: LibraryChapter[] = drafts.map((d) => ({ title: d.title, blocks: d.blocks }));
  const size = (blocks: LibraryBlock[]) => blocks.reduce((n, b) => n + b.text.length, 0);
  let autoParts = false;
  const total = chapters.reduce((n, c) => n + size(c.blocks), 0);
  if (chapters.length <= 1 && total > PART_CHARS * 1.5) {
    // No chapters to go by: parts of about the same size, cut between paragraphs.
    const blocks = chapters.flatMap((c) => c.blocks);
    const parts = Math.max(2, Math.round(total / PART_CHARS));
    const each = total / parts;
    chapters = [];
    let acc: LibraryBlock[] = [];
    let accSize = 0;
    for (const block of blocks) {
      if (accSize >= each && chapters.length < parts - 1 && acc.length) {
        chapters.push({ title: `Part ${chapters.length + 1}`, blocks: acc });
        acc = [];
        accSize = 0;
      }
      acc.push(block);
      accSize += block.text.length;
    }
    if (acc.length) chapters.push({ title: `Part ${chapters.length + 1}`, blocks: acc });
    autoParts = true;
  }

  let length = 0;
  let truncated = false;
  const kept: LibraryChapter[] = [];
  for (const chapter of chapters) {
    const blocks: LibraryBlock[] = [];
    for (const block of chapter.blocks) {
      if (length + block.text.length > MAX_BOOK_CHARS) {
        truncated = true;
        break;
      }
      blocks.push(block);
      length += block.text.length;
    }
    if (blocks.length) kept.push({ title: chapter.title, blocks });
    if (truncated) break;
  }
  return { chapters: kept, length, truncated, autoParts };
}

/** Blocks already taken from a document (an EPUB's pages, a PDF's lines) made into chapters, with the same rules and limits. */
export function parseBlocks(blocks: RawBlock[], options: ParseOptions = {}): ParsedBook {
  return structure(blocks, options);
}

/** A line that reads as the start of a chapter: "CHAPTER I", "Chapter 1. Title", "IV", "Preface". */
export const isChapterHeading = (line: string) => line.length <= MAX_TITLE && (keyed(line) || numbered(line) || NAMED.test(line));

export function parseHtml(html: string, options: ParseOptions = {}): ParsedBook {
  return structure(htmlToRaw(html), options);
}

export function parsePlainText(text: string, options: ParseOptions = {}): ParsedBook {
  return structure(plainToRaw(text, Boolean(options.ocr)), options);
}

/** Whether a document is HTML, by how it starts. */
export const looksLikeHtml = (source: string) => /^\s*(?:<!doctype html|<html[\s>]|<\?xml[^>]*>\s*<(?:!doctype html|html)|<(?:div|p|section|body|head)[\s>])/i.test(source.slice(0, 2_000));
