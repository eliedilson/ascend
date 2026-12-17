import { unzipSync } from "fflate";
import { tidy, type RawBlock } from "../parse";
import { cleanAuthor, cleanLanguage, cleanTitle, coverFromImage, decodeText, finishBlocks, pause, titleFromFileName, UploadError, type ParseContext, type ParsedUpload } from "./shared";

/**
 * An EPUB is a zip of XHTML pages with a list of their order. It is unzipped here, each
 * page is parsed into a document of its own (never the live page), and only the text of
 * its headings, paragraphs, quotes and verse is kept.
 */

const TEXT_FILE = /\.(?:xml|opf|ncx|xhtml|html|htm)$/i;
const IMAGE_FILE = /\.(?:jpe?g|png|gif|webp)$/i;
const FONT_FILE = /\.(?:otf|ttf|ttc|woff2?|eot)$/i;
/** One file inside the zip may unpack to this much, and all of them together to four times it. */
const MAX_ENTRY = 30 * 1024 * 1024;
const MAX_TOTAL = 120 * 1024 * 1024;
/** Font obfuscation is not protection of the text: books that use it open everywhere. */
const FONT_OBFUSCATION = new Set(["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"]);
const OPS = "http://www.idpf.org/2007/ops";
/** A page with less reading text than this (a title page, a copyright page) is not a chapter of its own at the front of a book. */
const TINY = 300;
const MAX_HEADING = 200;

type Zip = Map<string, Uint8Array>;

function unzip(bytes: Uint8Array): Zip {
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (entry) => {
        if (!(TEXT_FILE.test(entry.name) || IMAGE_FILE.test(entry.name)) || entry.originalSize > MAX_ENTRY) return false;
        total += entry.originalSize;
        if (total > MAX_TOTAL) throw new UploadError("unreadable");
        return true;
      },
    });
  } catch (error) {
    throw error instanceof UploadError ? error : new UploadError("unreadable");
  }
  const zip: Zip = new Map();
  for (const [name, data] of Object.entries(files)) zip.set(name, data);
  return zip;
}

/** A file in the zip by its path; some books get the capitals of a path wrong. */
function entry(zip: Zip, path: string): Uint8Array | null {
  const hit = zip.get(path);
  if (hit) return hit;
  const lower = path.toLowerCase();
  for (const [name, data] of zip) if (name.toLowerCase() === lower) return data;
  return null;
}

/** "OEBPS/text/../images/cover.jpg" → "OEBPS/images/cover.jpg" */
function resolve(base: string, href: string): string {
  let path = href.split("#")[0].split("?")[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // Left as written.
  }
  if (path.startsWith("/")) return path.replace(/^\/+/, "");
  const parts = base.includes("/") ? base.slice(0, base.lastIndexOf("/")).split("/") : [];
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function fragmentOf(href: string): string {
  const at = href.indexOf("#");
  if (at === -1) return "";
  try {
    return decodeURIComponent(href.slice(at + 1));
  } catch {
    return href.slice(at + 1);
  }
}

function xml(bytes: Uint8Array | null): Document | null {
  if (!bytes) return null;
  try {
    const doc = new DOMParser().parseFromString(decodeText(bytes), "application/xml");
    return doc.getElementsByTagName("parsererror").length ? null : doc;
  } catch {
    return null;
  }
}

/** A page of the book as a document that is never shown: XHTML when it is well formed, HTML otherwise. */
function page(bytes: Uint8Array): Document | null {
  const source = decodeText(bytes);
  try {
    const strict = new DOMParser().parseFromString(source, "application/xhtml+xml");
    if (!strict.getElementsByTagName("parsererror").length && strict.getElementsByTagNameNS("*", "body").length) return strict;
  } catch {
    // Not well formed: read it the forgiving way.
  }
  try {
    return new DOMParser().parseFromString(source, "text/html");
  } catch {
    return null;
  }
}

const all = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS("*", name));
const first = (root: Document | Element, name: string) => root.getElementsByTagNameNS("*", name)[0] ?? null;

// ── a page's text ───────────────────────────────────────────────────────────

const BLOCK = new Set([
  "address", "article", "aside", "blockquote", "body", "center", "dd", "div", "dl", "dt", "fieldset", "footer", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "hr", "li", "main", "ol", "p", "pre", "section", "tr", "td", "th", "ul",
]);
const SKIP = new Set([
  "script", "style", "head", "title", "nav", "table", "figure", "figcaption", "svg", "math", "img", "image", "picture", "iframe", "object", "embed", "form",
  "button", "select", "textarea", "input", "audio", "video", "canvas", "map", "template", "noscript", "link", "meta",
]);
const SKIP_TYPE = /(?:^|\s)(?:toc|landmarks|page-list|pagebreak|loi|lot|index)(?:\s|$)/;
const SKIP_CLASS = /(?:^|\s)(?:toc|contents|tableofcontents|pagenum|pageno|pagenumber|page-number|pagebreak|pg-boilerplate|pgheader|pgfooter)(?:\s|$)/i;
const VERSE_CLASS = /(?:^|\s)(?:poem|poetry|verse|stanza|poetry-container)(?:\s|$)/i;
const BR = "\u0001";

/** A block of a page. `h` is the heading's own level (1 to 6); `nav` marks a title taken from the book's table of contents. */
type PageBlock = { kind: RawBlock["kind"]; text: string; h?: number; nav?: boolean };
type Around = { heading: number; quote: boolean; verse: boolean; pre: boolean; link: boolean };

function pageBlocks(body: Element, marks: Map<Element, string>): PageBlock[] {
  const out: PageBlock[] = [];
  let buf = "";
  let chars = 0;
  let linked = 0;

  const flush = (around: Around) => {
    const lines = buf.split(BR).map(tidy).filter(Boolean);
    const allLinked = chars > 0 && linked >= chars;
    buf = "";
    chars = 0;
    linked = 0;
    if (!lines.length) return;
    const joined = lines.join(" ");
    if (around.heading && joined.length <= MAX_HEADING) {
      out.push({ kind: "heading", text: joined, h: around.heading });
      return;
    }
    // A line that is nothing but a link into the book is an entry of a table of contents.
    if (allLinked) return;
    if (around.verse || (lines.length >= 2 && lines.every((l) => l.length <= 80))) out.push({ kind: "verse", text: lines.join("\n") });
    else out.push({ kind: around.quote ? "quote" : "paragraph", text: joined });
  };

  const walk = (node: Node, around: Around) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3 || child.nodeType === 4) {
        const value = child.nodeValue ?? "";
        const real = value.replace(/\s+/g, "").length;
        chars += real;
        if (around.link) linked += real;
        buf += around.pre ? value.replace(/\r\n?|\n/g, BR) : value;
        continue;
      }
      if (child.nodeType !== 1) continue;
      const element = child as Element;
      const name = element.localName.toLowerCase();
      const title = marks.get(element);
      if (title) {
        flush(around);
        out.push({ kind: "heading", text: title, nav: true });
      }
      if (name === "br") {
        buf += BR;
        continue;
      }
      if (SKIP.has(name) || element.hasAttribute("hidden") || element.getAttribute("aria-hidden") === "true") continue;
      const type = element.getAttributeNS(OPS, "type") ?? element.getAttribute("epub:type") ?? "";
      const classes = element.getAttribute("class") ?? "";
      if (SKIP_TYPE.test(type) || SKIP_CLASS.test(classes)) continue;
      const h = /^h([1-6])$/.exec(name);
      const href = name === "a" ? (element.getAttribute("href") ?? "") : "";
      const inside: Around = {
        heading: h ? Number(h[1]) : around.heading,
        quote: around.quote || name === "blockquote",
        verse: around.verse || name === "pre" || VERSE_CLASS.test(classes),
        pre: around.pre || name === "pre",
        link: around.link || (href !== "" && !/^(?:https?:|mailto:)/i.test(href)),
      };
      if (BLOCK.has(name)) {
        flush(around);
        walk(element, inside);
        flush(inside);
      } else walk(element, inside);
    }
  };
  const start: Around = { heading: 0, quote: false, verse: false, pre: false, link: false };
  walk(body, start);
  flush(start);
  return out;
}

// ── the book's own lists ────────────────────────────────────────────────────

type NavEntry = { title: string; fragment: string };

function readNav(zip: Zip, path: string, into: Map<string, NavEntry[]>) {
  const data = entry(zip, path);
  const doc = data ? page(data) : null;
  if (!doc) return;
  const navs = all(doc, "nav");
  const toc = navs.find((n) => /(?:^|\s)toc(?:\s|$)/.test(n.getAttributeNS(OPS, "type") ?? n.getAttribute("epub:type") ?? "")) ?? navs[0];
  if (!toc) return;
  for (const link of all(toc, "a")) {
    const href = link.getAttribute("href") ?? "";
    const title = tidy(link.textContent ?? "").slice(0, MAX_HEADING);
    if (!href || !title || /^[a-z][a-z0-9+.-]*:/i.test(href)) continue;
    const file = href.startsWith("#") ? path : resolve(path, href);
    into.set(file, [...(into.get(file) ?? []), { title, fragment: fragmentOf(href) }]);
  }
}

function readNcx(zip: Zip, path: string, into: Map<string, NavEntry[]>) {
  const doc = xml(entry(zip, path));
  if (!doc) return;
  for (const point of all(doc, "navPoint")) {
    // Its own label and target are its direct children; the points inside it are read in their turn.
    const label = Array.from(point.children).find((c) => c.localName === "navLabel");
    const content = Array.from(point.children).find((c) => c.localName === "content");
    const src = content?.getAttribute("src") ?? "";
    const title = tidy(label?.textContent ?? "").slice(0, MAX_HEADING);
    if (!src || !title) continue;
    const file = resolve(path, src);
    into.set(file, [...(into.get(file) ?? []), { title, fragment: fragmentOf(src) }]);
  }
}

/** A book is protected when its pages are encrypted. Scrambled fonts alone do not count. */
function isProtected(zip: Zip): boolean {
  const data = entry(zip, "META-INF/encryption.xml");
  if (!data) return false;
  const doc = xml(data);
  // An encryption list that cannot be read is taken at its word.
  if (!doc) return true;
  for (const item of all(doc, "EncryptedData")) {
    const method = first(item, "EncryptionMethod")?.getAttribute("Algorithm") ?? "";
    const uri = first(item, "CipherReference")?.getAttribute("URI") ?? "";
    if (FONT_OBFUSCATION.has(method) || FONT_FILE.test(uri.split("?")[0])) continue;
    return true;
  }
  return false;
}

const key = (text: string) => text.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export async function parseEpub(file: File, context: ParseContext): Promise<ParsedUpload> {
  context.onProgress({ stage: "reading" });
  const zip = unzip(new Uint8Array(await file.arrayBuffer()));
  await pause();
  if (isProtected(zip)) throw new UploadError("protected");

  const container = xml(entry(zip, "META-INF/container.xml"));
  const opfPath = (container ? all(container, "rootfile").map((r) => r.getAttribute("full-path") ?? "").find(Boolean) : null) ?? [...zip.keys()].find((name) => /\.opf$/i.test(name)) ?? "";
  const opf = xml(entry(zip, opfPath));
  if (!opf) throw new UploadError("unreadable");

  const metadata = first(opf, "metadata");
  const meta = (name: string) => (metadata ? all(metadata, name).map((e) => tidy(e.textContent ?? "")).filter(Boolean) : []);
  const title = cleanTitle(meta("title")[0]) || titleFromFileName(file.name);
  const author = cleanAuthor(meta("creator").slice(0, 3).join(", "));
  const language = cleanLanguage(meta("language")[0]);

  type Item = { id: string; path: string; type: string; properties: string };
  const items = new Map<string, Item>();
  for (const item of all(opf, "item")) {
    const id = item.getAttribute("id") ?? "";
    const href = item.getAttribute("href") ?? "";
    if (id && href) items.set(id, { id, path: resolve(opfPath, href), type: (item.getAttribute("media-type") ?? "").toLowerCase(), properties: item.getAttribute("properties") ?? "" });
  }
  const spineElement = first(opf, "spine");
  const spine = (spineElement ? all(spineElement, "itemref") : [])
    .filter((ref) => (ref.getAttribute("linear") ?? "").toLowerCase() !== "no")
    .map((ref) => items.get(ref.getAttribute("idref") ?? ""))
    .filter((item): item is Item => Boolean(item) && /html|xml/.test(item!.type + item!.path));
  if (!spine.length) throw new UploadError("unreadable");

  // The table of contents names the chapters: EPUB 3's nav page, else EPUB 2's NCX.
  const nav = new Map<string, NavEntry[]>();
  const navItem = [...items.values()].find((i) => /(?:^|\s)nav(?:\s|$)/.test(i.properties));
  if (navItem) readNav(zip, navItem.path, nav);
  if (!nav.size) {
    const ncx = items.get(spineElement?.getAttribute("toc") ?? "") ?? [...items.values()].find((i) => i.type === "application/x-dtbncx+xml");
    if (ncx) readNcx(zip, ncx.path, nav);
  }
  const listed = nav.size > 0;

  const blocks: RawBlock[] = [];
  let front = true;
  for (let index = 0; index < spine.length; index++) {
    context.onProgress({ stage: "sections", done: index + 1, total: spine.length });
    await pause();
    const item = spine[index];
    if (navItem && item.path === navItem.path) continue; // the table of contents itself
    const data = entry(zip, item.path);
    const doc = data ? page(data) : null;
    const body = doc ? (first(doc, "body") ?? doc.documentElement) : null;
    if (!doc || !body) continue;

    // Where in this page each chapter of the table of contents begins.
    const marks = new Map<Element, string>();
    let atTop: string | null = null;
    for (const entryOf of nav.get(item.path) ?? []) {
      let target: Element | null = null;
      if (entryOf.fragment) {
        target = doc.getElementById(entryOf.fragment);
        if (!target) target = all(doc, "*").find((e) => e.getAttribute("id") === entryOf.fragment || e.getAttribute("name") === entryOf.fragment) ?? null;
      }
      if (target && target !== body && body.contains(target)) {
        if (!marks.has(target)) marks.set(target, entryOf.title);
      } else if (atTop === null) atTop = entryOf.title;
    }

    const found = pageBlocks(body, marks);
    if (atTop !== null) found.unshift({ kind: "heading", text: atTop, nav: true });
    const reading = found.reduce((n, b) => n + (b.kind === "heading" ? 0 : b.text.length), 0);
    if (!found.length) continue;

    // A title page or a copyright page at the front is not a chapter: it is kept with the pages before the first one.
    const tiny = front && reading > 0 && reading < TINY;
    if (reading >= TINY) front = false;

    for (let i = 0; i < found.length; i++) {
      const block = found[i];
      if (block.kind !== "heading") {
        blocks.push({ kind: block.kind, text: block.text });
        continue;
      }
      if (tiny) {
        blocks.push({ kind: "heading", text: block.text, level: 2 });
        continue;
      }
      if (block.nav) {
        // The page usually prints the same title under it: keep one, the fuller of the two.
        let text = block.text;
        let next = i + 1;
        while (next < found.length && next <= i + 3 && found[next].kind === "heading" && !found[next].nav) {
          const own = found[next].text;
          if (key(text).includes(key(own)) && key(own)) next++;
          else if (key(own).includes(key(text))) {
            text = own;
            next++;
          } else break;
        }
        blocks.push({ kind: "heading", text, level: 1 });
        i = next - 1;
        continue;
      }
      // A book with no table of contents is divided at its own headings.
      blocks.push({ kind: "heading", text: block.text, level: !listed && (block.h ?? 6) <= 3 ? 1 : 2 });
    }
  }

  const { chapters, length } = finishBlocks(blocks, title, context);

  // The cover the book names for itself.
  let cover: Blob | null = null;
  const named = metadata ? all(metadata, "meta").find((m) => (m.getAttribute("name") ?? "").toLowerCase() === "cover")?.getAttribute("content") : null;
  const coverItem =
    [...items.values()].find((i) => /(?:^|\s)cover-image(?:\s|$)/.test(i.properties)) ??
    (named ? items.get(named) : undefined) ??
    [...items.values()].find((i) => i.type.startsWith("image/") && /cover/i.test(i.id + i.path));
  const picture = coverItem && IMAGE_FILE.test(coverItem.path) ? entry(zip, coverItem.path) : null;
  if (picture) cover = await coverFromImage(new Blob([picture as BlobPart], { type: coverItem!.type.startsWith("image/") ? coverItem!.type : "image/jpeg" }));

  return { format: "epub", title, author, language, chapters, length, cover };
}
