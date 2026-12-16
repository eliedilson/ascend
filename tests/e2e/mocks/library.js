// Stand-in for the free book sources the library reads from: Gutendex and Project Gutenberg,
// the Internet Archive, Open Library and Wikisource (English and Portuguese).
//
//   POST /__mode   "ok" puts everything back; "<source>:down" answers 503 and "<source>:hang"
//                  never answers, where <source> is gutendex, gutenberg, archive, ol or wikisource
//   GET  /__count  how often each address was asked for, the last Archive search, and whether
//                  the trap on port 4041 (an address outside the sources) was ever reached
const http = require('http');

const PORT = 4040, ME = `http://127.0.0.1:${PORT}`;
let mode = {}; const hits = {}; let lastArchiveQuery = ''; let trap = 0;

// ── text that reads like a book, the same on every run ──
const SUBJECTS = ['The keeper', 'Her brother', 'The old captain', 'A stranger from the north', 'The youngest of them', 'Nobody in the village', 'The doctor', 'My aunt'];
const VERBS = ['walked slowly along', 'had never once seen', 'remembered with some pain', 'could not help admiring', 'wrote a long letter about', 'spoke that evening of', 'kept a careful record of', 'was the first to notice'];
const OBJECTS = ['the harbour at low tide', 'the lamp in the upper room', 'a ledger bound in green cloth', 'the road that led inland', 'the season of storms', 'a promise made years before', 'the last boat of the autumn', 'the garden behind the wall'];
const TAILS = ['and said nothing of it to anyone.', 'though the light was already failing.', 'which surprised everybody who knew the family.', 'and for a long while the house was quiet.', 'as the wind came round to the west.', 'before the others had finished their tea.', 'and it was agreed to wait until morning.', 'with the patience of a much older person.'];
function sentences(seed, n) {
  let s = (seed * 7919 + 17) >>> 0; const pick = (a) => a[((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 16) % a.length];
  return Array.from({ length: n }, () => `${pick(SUBJECTS)} ${pick(VERBS)} ${pick(OBJECTS)}, ${pick(TAILS)}`);
}
const paragraph = (seed, n = 5) => sentences(seed, n).join(' ');
const paragraphs = (seed, count, n) => Array.from({ length: count }, (_, i) => paragraph(seed * 100 + i, n));
// Hard-wrapped at 70 columns, the way Project Gutenberg's plain text is.
const wrap = (text, width = 70) => { const out = []; let line = ''; for (const w of text.split(' ')) { if (line && (line + ' ' + w).length > width) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; } if (line) out.push(line); return out.join('\r\n'); };
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ── Project Gutenberg ──
const PG_HEAD = (title, author) => `\ufeffThe Project Gutenberg eBook of ${title}\r\n    \r\nThis ebook is for the use of anyone anywhere in the United States and\r\nmost other parts of the world at no cost and with almost no restrictions\r\nwhatsoever. You may copy it, give it away or re-use it under the terms\r\nof the Project Gutenberg License included with this ebook or online\r\nat www.gutenberg.org.\r\n\r\nTitle: ${title}\r\n\r\nAuthor: ${author}\r\n\r\nRelease date: June 1, 1998 [eBook #1]\r\n\r\nLanguage: English\r\n\r\n*** START OF THE PROJECT GUTENBERG EBOOK ${title.toUpperCase()} ***\r\n\r\n`;
const PG_FOOT = (title) => `\r\n\r\n*** END OF THE PROJECT GUTENBERG EBOOK ${title.toUpperCase()} ***\r\n\r\nUpdated editions will replace the previous one—the old editions will\r\nbe renamed.\r\n\r\nSTART: FULL LICENSE\r\n\r\nTHE FULL PROJECT GUTENBERG LICENSE\r\nPLEASE READ THIS BEFORE YOU DISTRIBUTE OR USE THIS WORK\r\n\r\nSection 1. General Terms of Use and Redistributing Project Gutenberg\r\nelectronic works. Project Gutenberg Literary Archive Foundation.\r\n`;

/** An HTML book: licence boilerplate, a linked table of contents, page numbers, a script, four chapters. */
function htmlBook(title, author, seed) {
  const chapters = ['I', 'II', 'III', 'IV'].map((n, c) => `<div class="chapter"><h2><a id="ch${c}"></a>CHAPTER ${n}.</h2>\n${paragraphs(seed + c, 14, 5).map((p, i) => `<p>${esc(p)}${i % 5 === 2 ? `<span class="pagenum"><a id="Page_${c * 14 + i}">[Pg ${c * 14 + i}]</a></span>` : ''} She said, &ldquo;<i>Not yet</i>&rdquo;&mdash;and smiled.</p>`).join('\n')}\n${c === 1 ? '<blockquote><p>Whoever keeps a light for others is never wholly in the dark.</p></blockquote><div class="poem"><div class="stanza"><span class="i0">The tide goes out, the tide comes in,<br></span><span class="i2">And leaves the shore as it has been;<br></span></div></div>' : ''}</div>`).join('\n');
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(title)} | Project Gutenberg</title><style>p { margin: 0; } .x > b { color: red }</style><script>if (1 < 2) { document.write("<p>INJECTED BY SCRIPT</p>"); }</script></head><body>
<section class="pg-boilerplate pgheader" id="pg-header" lang="en"><h2 id="pg-header-heading" title="">The Project Gutenberg eBook of <span lang="en" id="pg-title-no-subtitle">${esc(title)}</span></h2><div>This ebook is for the use of anyone anywhere in the United States at no cost. Project Gutenberg License included.</div><div id="pg-start-separator"><span>*** START OF THE PROJECT GUTENBERG EBOOK ${esc(title.toUpperCase())} ***</span></div></section>
<h1>${esc(title)}</h1><p class="center">by ${esc(author)}</p><img src="images/cover.jpg" alt="Cover image" onerror="alert(1)">
<h2>CONTENTS</h2><table><tr><td><a href="#ch0">CHAPTER I.</a></td><td>1</td></tr></table><p class="toc"><a href="#ch0">CHAPTER I.</a><br><a href="#ch1">CHAPTER II.</a><br><a href="#ch2">CHAPTER III.</a><br><a href="#ch3">CHAPTER IV.</a></p>
${chapters}
<section class="pg-boilerplate pgfooter" id="pg-footer" lang="en"><div id="pg-end-separator"><span>*** END OF THE PROJECT GUTENBERG EBOOK ${esc(title.toUpperCase())} ***</span></div><div>Updated editions will replace the previous one. THE FULL PROJECT GUTENBERG LICENSE. PLEASE READ THIS BEFORE YOU DISTRIBUTE OR USE THIS WORK.</div></section></body></html>`;
}
/** A plain-text book with "CHAPTER I" headings, a table of contents and some verse. */
function chapterText(title, author, seed) {
  const numerals = ['I', 'II', 'III', 'IV', 'V'];
  const body = numerals.map((n, c) => `CHAPTER ${n}.\r\n\r\n${paragraphs(seed + c, 10, 5).map((p) => wrap(p)).join('\r\n\r\n')}${c === 0 ? '\r\n\r\n    The lamp is lit, the stair is steep,\r\n    The harbour bell rings in my sleep;\r\n    And all night long the turning light\r\n    Goes out to sea, and out of sight.' : ''}`).join('\r\n\r\n\r\n\r\n');
  return `${PG_HEAD(title, author)}Produced by An Anonymous Volunteer\r\n\r\n\r\n\r\n${title.toUpperCase()}\r\n\r\nBy ${author}\r\n\r\n\r\nCONTENTS\r\n\r\n${numerals.map((n) => ` CHAPTER ${n}.`).join('\r\n')}\r\n\r\n\r\n\r\n${body}\r\n\r\n\r\n\r\nTHE END${PG_FOOT(title)}`;
}
/** A plain-text book with no chapter headings at all. */
const flatText = (title, author, seed) => `${PG_HEAD(title, author)}${paragraphs(seed, 60, 6).map((p) => wrap(p)).join('\r\n\r\n')}${PG_FOOT(title)}`;

const GUTENBERG = {
  1342: { title: 'Pride and Prejudice', author: 'Austen, Jane', kind: 'html' },
  2680: { title: 'Meditations', author: 'Marcus Aurelius, Emperor of Rome', kind: 'chapters' },
  4507: { title: 'As a Man Thinketh', author: 'Allen, James', kind: 'flat' },
  5001: { title: 'The Lighthouse Keeper', author: 'Marlow, Edith', kind: 'html' },
  99001: { title: 'A Modern Lighthouse Novel', author: 'Living, Author', kind: 'html', copyright: true },
  99002: { title: 'The Lighthouse, Read Aloud', author: 'Reader, A.', kind: 'html', media: 'Sound' },
  // Its files point outside the sources: the server must not follow them.
  99003: { title: 'The Trap', author: 'Nobody, A.', kind: 'trap' },
};
const pgBook = (id) => GUTENBERG[id] || (id > 0 && id < 90000 ? { title: `Shelf Book ${id}`, author: 'Writer, Test', kind: id % 2 ? 'chapters' : 'html' } : null);
function gutendexEntry(id) {
  const b = pgBook(id); if (!b) return null;
  const formats = b.kind === 'trap' ? { 'text/html': 'http://127.0.0.1:4041/secret.html', 'text/plain; charset=utf-8': 'http://169.254.169.254/latest/meta-data/' }
    : b.kind === 'html' ? { 'text/html': `${ME}/gutenberg/ebooks/${id}.html.images`, 'text/plain; charset=us-ascii': `${ME}/gutenberg/ebooks/${id}.txt.utf-8`, 'application/epub+zip': `${ME}/gutenberg/ebooks/${id}.epub3.images` }
    : { 'text/plain; charset=utf-8': `${ME}/gutenberg/ebooks/${id}.txt.utf-8`, 'application/octet-stream': `${ME}/gutenberg/cache/epub/${id}/pg${id}-h.zip` };
  formats['image/jpeg'] = `${ME}/gutenberg/cache/epub/${id}/pg${id}.cover.medium.jpg`;
  return { id, title: b.title, authors: [{ name: b.author, birth_year: 1800, death_year: 1870 }], summaries: [], translators: [], subjects: ['Fiction'], bookshelves: [], languages: ['en'], copyright: b.copyright ?? false, media_type: b.media ?? 'Text', formats, download_count: 1000 - (id % 1000) };
}
function pgFile(id, html) {
  const b = pgBook(id); if (!b) return null;
  if (b.kind === 'trap') return null;
  const author = b.author.split(', ').reverse().join(' ');
  if (html) return b.kind === 'html' ? htmlBook(b.title, author, id) : null;
  return b.kind === 'flat' ? flatText(b.title, author, id) : chapterText(b.title, author, id);
}

// ── Internet Archive ──
const ARCHIVE = {
  lighthousestories00: { title: 'Lighthouse stories', creator: 'Fenwick, Arthur, 1820-1899', year: '1887', language: 'eng', collection: ['americana', 'cdl'] },
  historyofrome01momm: { title: 'The history of Rome', creator: ['Mommsen, Theodor, 1817-1903'], year: '1894', language: ['eng'], collection: ['toronto'] },
  prideprejudice00aust: { title: 'Pride and prejudice : a novel', creator: 'Austen, Jane, 1775-1817', year: '1853', language: 'eng', collection: ['americana'] },
  waldennotes00: { title: 'Notes from the pond', creator: 'Hale, Ruth', year: '1901', language: 'English', collection: 'americana' },
  // Lent, not open: it must never be listed or opened.
  lendingonly00: { title: 'The lighthouse on loan', creator: 'Lender, A.', year: '1999', language: 'eng', collection: ['inlibrary', 'printdisabled'], restricted: true },
};
/** Scanned text: a page number and the book's title at the top of every page, words broken at line ends. */
function ocrText(id) {
  const b = ARCHIVE[id]; const seed = id.length * 31;
  const pages = Array.from({ length: 24 }, (_, i) => {
    const head = i === 0 ? `${b.title.toUpperCase()}\n\n\nCHAPTER I\n\n` : i === 12 ? `${i + 1}\n\n${b.title.toUpperCase()}\n\nCHAPTER II\n\n` : `${i + 1}\n\n${b.title.toUpperCase()}\n\n`;
    return head + paragraphs(seed + i, 3, 5).map((p) => wrap(p, 62).replace(/\r\n/g, '\n')).join('\n\n').replace(/harbour at low/g, 'har-\nbour at low');
  });
  return pages.join('\n\n');
}

// ── Open Library ──
const OPENLIBRARY = [
  { key: '/works/OL1001W', title: 'The Lighthouse at the End of the Road', author_name: ['Ines Carvalho'], first_publish_year: 1890, cover_i: 1001, ia: ['waldennotes00'], language: ['eng'], public_scan_b: true, ebook_access: 'public' },
  // The first scan is lent; the second is open.
  { key: '/works/OL1002W', title: 'Notes from the Pond', author_name: ['Ruth Hale'], first_publish_year: 1901, cover_i: 1002, ia: ['lendingonly00', 'waldennotes00'], language: ['eng'], public_scan_b: true, ebook_access: 'public' },
  { key: '/works/OL1003W', title: 'The History of Rome', author_name: ['Theodor Mommsen'], first_publish_year: 1854, ia: ['historyofrome01momm'], language: ['eng'], public_scan_b: true, ebook_access: 'public' },
  { key: '/works/OL1004W', title: 'Lighthouse for Borrowing', author_name: ['A. Lender'], first_publish_year: 1999, ia: ['lendingonly00'], language: ['eng'], public_scan_b: false, ebook_access: 'borrowable' },
  { key: '/works/OL1005W', title: 'Lighthouse With No Scan', author_name: ['Nobody'], first_publish_year: 2001, language: ['eng'], public_scan_b: false, ebook_access: 'no_ebook' },
];

// ── Wikisource ──
const wsHeader = (title, author) => `<div id="headerContainer" class="ws-noexport noprint"><div class="wst-header"><span id="header_title_text">${esc(title)}</span> by <span id="header_author_text"><a href="/wiki/Author:${author.replace(/ /g, '_')}">${esc(author)}</a></span></div></div>`;
const WIKISOURCE = {
  en: {
    'The Lighthouse': () => `<div class="mw-parser-output">${wsHeader('The Lighthouse', 'Edwin Marsh')}<div class="poem"><p>${sentences(7, 4).map((s) => esc(s.slice(0, 48))).join('<br />\n')}</p><p>${sentences(8, 4).map((s) => esc(s.slice(0, 48))).join('<br />\n')}</p></div>${paragraphs(9, 6, 5).map((p) => `<p>${esc(p)}<sup id="cite_ref-1" class="reference"><a href="#cite_note-1">[1]</a></sup></p>`).join('')}<div class="licenseContainer">This work is in the public domain.</div></div>`,
    'A Tale of Tests': () => `<div class="mw-parser-output">${wsHeader('A Tale of Tests', 'Clara Winter')}<ul><li><a href="/wiki/A_Tale_of_Tests/Chapter_1" title="A Tale of Tests/Chapter 1">Chapter 1</a></li><li><a href="/wiki/A_Tale_of_Tests/Chapter_2">Chapter 2</a></li><li><a href="/wiki/A_Tale_of_Tests/Chapter_3">Chapter 3</a></li><li><a href="/w/index.php?title=A_Tale_of_Tests/Chapter_4&amp;action=edit&amp;redlink=1" class="new">Chapter 4</a></li></ul></div>`,
    'A Tale of Tests/Chapter 1': () => `<div class="mw-parser-output">${wsHeader('A Tale of Tests', 'Clara Winter')}${paragraphs(21, 8, 5).map((p) => `<p>${esc(p)}</p>`).join('')}</div>`,
    'A Tale of Tests/Chapter 2': () => `<div class="mw-parser-output">${paragraphs(22, 8, 5).map((p) => `<p>${esc(p)}</p>`).join('')}</div>`,
    'A Tale of Tests/Chapter 3': () => `<div class="mw-parser-output">${paragraphs(23, 8, 5).map((p) => `<p>${esc(p)}</p>`).join('')}</div>`,
  },
  pt: {
    'O Farol': () => `<div class="mw-parser-output">${wsHeader('O Farol', 'Ana de Sousa')}<h2>Capítulo I</h2>${paragraphs(31, 6, 5).map((p) => `<p>O farol está aceso. ${esc(p)}</p>`).join('')}<h2>Capítulo II</h2>${paragraphs(32, 6, 5).map((p) => `<p>A maré já subiu. ${esc(p)}</p>`).join('')}</div>`,
  },
};
const WS_SEARCH = { en: ['The Lighthouse', 'The Lighthouse/Part 1', 'A Tale of Tests', 'A Tale of Tests/Chapter 1'], pt: ['O Farol'] };

const cover = (label) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300" viewBox="0 0 200 300"><rect width="200" height="300" fill="#3b2f2f"/><rect x="12" y="12" width="176" height="276" fill="none" stroke="#c9a227" stroke-width="2"/><text x="100" y="155" fill="#f5e9c8" font-family="serif" font-size="20" text-anchor="middle">${esc(String(label)).slice(0, 14)}</text></svg>`;
const matches = (title, q) => { const word = (q || '').toLowerCase().split(/\s+/).filter(Boolean)[0]; return Boolean(word) && title.toLowerCase().includes(word); };

http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d)).on('end', () => {
    const u = new URL(req.url, ME); const p = decodeURIComponent(u.pathname), q = u.searchParams;
    const send = (code, body, type = 'application/json', headers = {}) => { res.writeHead(code, { 'Content-Type': type, ...headers }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
    if (p === '/__mode') { const m = raw.trim(); if (m === 'ok' || !m) mode = {}; else { const [k, v] = m.split(':'); mode[k] = v; } return send(200, { mode }); }
    if (p === '/__count') return send(200, { hits, lastArchiveQuery, trap, agents: [...agents] });
    if (p === '/' || p === '/health') return send(200, { ok: true });
    hits[p] = (hits[p] || 0) + 1;
    agents.add(req.headers['user-agent'] || '');
    const source = p.split('/')[1];
    // Covers are pictures in a page, not part of a source's API: they are served whatever the mode.
    const isCover = /cover\.medium\.jpg$|\/services\/img\//.test(p);
    if (!isCover && mode[source] === 'down') return send(503, 'Service Unavailable', 'text/plain');
    if (!isCover && mode[source] === 'hang') return void setTimeout(() => res.destroy(), 40000);

    // ── Gutendex
    if (p === '/gutendex/books') return send(301, '', 'text/plain', { Location: `/gutendex/books/${u.search}` });
    if (p === '/gutendex/books/') {
      const ids = (q.get('ids') || '').split(',').filter(Boolean).map(Number);
      const results = ids.length ? ids.map(gutendexEntry).filter(Boolean) : Object.keys(GUTENBERG).map(Number).filter((id) => matches(GUTENBERG[id].title, q.get('search'))).map(gutendexEntry);
      return send(200, { count: results.length, next: null, previous: null, results });
    }
    // ── Project Gutenberg
    let m = /^\/gutenberg\/ebooks\/(\d+)\.(html\.images|txt\.utf-8)$/.exec(p);
    if (m) {
      const id = Number(m[1]);
      if (pgBook(id)?.kind === 'trap') return send(302, '', 'text/plain', { Location: 'http://127.0.0.1:4041/secret.txt' });
      if (!pgFile(id, m[2] === 'html.images')) return send(404, 'Not Found', 'text/plain');
      return send(302, '', 'text/plain', { Location: m[2] === 'html.images' ? `/gutenberg/cache/epub/${id}/pg${id}-images.html` : `/gutenberg/cache/epub/${id}/pg${id}.txt` });
    }
    m = /^\/gutenberg\/cache\/epub\/(\d+)\/pg\d+(-images\.html|\.txt)$/.exec(p);
    if (m) { const html = m[2] !== '.txt'; const body = pgFile(Number(m[1]), html); return body ? send(200, body, html ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8') : send(404, 'Not Found', 'text/plain'); }
    m = /^\/gutenberg\/cache\/epub\/(\d+)\/pg\d+\.cover\.medium\.jpg$/.exec(p);
    if (m) return send(200, cover('No. ' + m[1]), 'image/svg+xml');

    // ── Internet Archive
    if (p === '/archive/advancedsearch.php') {
      lastArchiveQuery = q.get('q') || '';
      const words = (/title:\(([^)]*)\)/.exec(lastArchiveQuery) || [])[1] || '';
      // Like the real search, the lent book is left out only because the query asks for that.
      const open = /-collection:inlibrary/.test(lastArchiveQuery);
      const docs = Object.entries(ARCHIVE).filter(([, b]) => matches(b.title, words) && !(open && b.restricted)).map(([identifier, b]) => ({ identifier, title: b.title, creator: b.creator, year: b.year, language: b.language }));
      return send(200, { responseHeader: { status: 0, QTime: 3, params: {} }, response: { numFound: docs.length, start: 0, docs } });
    }
    m = /^\/archive\/metadata\/([^/]+)$/.exec(p);
    if (m) {
      const b = ARCHIVE[m[1]]; if (!b) return send(200, {});
      return send(200, { created: 1, d1: 'ia800.us.archive.org', dir: `/1/items/${m[1]}`, files: [{ name: `${m[1]}.pdf`, source: 'derivative', format: 'Text PDF', size: '1' }, { name: `${m[1]}_djvu.txt`, source: 'derivative', format: 'DjVuTXT', size: '40000' }], files_count: 2, metadata: { identifier: m[1], title: b.title, creator: b.creator, mediatype: 'texts', collection: b.collection, language: b.language, year: b.year, ...(b.restricted ? { 'access-restricted-item': 'true' } : {}) }, server: 'ia800.us.archive.org' });
    }
    m = /^\/archive\/download\/([^/]+)\/\1_djvu\.txt$/.exec(p);
    if (m) { const b = ARCHIVE[m[1]]; if (!b) return send(404, 'Not Found', 'text/plain'); if (b.restricted) return send(403, 'Forbidden', 'text/plain'); return send(302, '', 'text/plain', { Location: `/archive/ia800/items/${m[1]}/${m[1]}_djvu.txt` }); }
    m = /^\/archive\/ia800\/items\/([^/]+)\/\1_djvu\.txt$/.exec(p);
    if (m && ARCHIVE[m[1]] && !ARCHIVE[m[1]].restricted) return send(200, ocrText(m[1]), 'text/plain; charset=UTF-8');
    if (/^\/archive\/services\/img\//.test(p)) return send(200, cover('Archive'), 'image/svg+xml');

    // ── Open Library
    if (p === '/ol/search.json') return send(200, { numFound: OPENLIBRARY.length, start: 0, docs: OPENLIBRARY.filter((d) => matches(d.title, q.get('q'))) });

    // ── Wikisource, one wiki per language
    m = /^\/wikisource\/(en|pt)\/w\/api\.php$/.exec(p);
    if (m) {
      const wiki = WIKISOURCE[m[1]];
      if (q.get('action') === 'query' && q.get('list') === 'search') return send(200, { batchcomplete: '', query: { searchinfo: { totalhits: 2 }, search: WS_SEARCH[m[1]].filter((t) => matches(t, q.get('srsearch')) || (m[1] === 'pt' && /lighthouse|farol/i.test(q.get('srsearch') || ''))).map((title, i) => ({ ns: 0, title, pageid: 100 + i })) } });
      if (q.get('action') === 'parse') {
        const title = (q.get('page') || '').replace(/_/g, ' ');
        if (!wiki[title]) return send(200, { error: { code: 'missingtitle', info: "The page you specified doesn't exist." }, servedby: 'mw-test' });
        return send(200, { parse: { title, pageid: 1, text: { '*': wiki[title]() }, displaytitle: `<span class="mw-page-title-main">${esc(title)}</span>` } });
      }
    }
    send(404, { error: 'not found' });
  });
}).listen(PORT, '127.0.0.1', () => console.log('mock library up'));
const agents = new Set();

// An address that is not one of the sources. Nothing the server does may ever reach it.
http.createServer((req, res) => { trap++; res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('CHAPTER I\n\nThis text must never be shown to anyone. '.repeat(50)); }).listen(4041, '127.0.0.1');
