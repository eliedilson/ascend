// The library: free books read inside ASCEND. The sources (Project Gutenberg through Gutendex,
// the Internet Archive, Open Library, Wikisource) are one stand-in on port 4040; port 4041 is
// an address that is NOT a source, which the server must never fetch from.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321', LIB = 'http://127.0.0.1:4040', ANON = process.env.E2E_ANON_KEY;
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0; const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + String(x).slice(0, 300) : '')); if (!c) fails++; };
const mode = (m) => fetch(LIB + '/__mode', { method: 'POST', body: m });
const counts = async () => (await fetch(LIB + '/__count')).json();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, text: await r.text() }; };
const rpc = (tok, fn, args) => rest(tok, 'POST', 'rpc/' + fn, args);
(async () => {
  const browser = await chromium.launch();
  const signUp = async (name) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const email = `lib_${name.toLowerCase()}_${Date.now()}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}' where id='${id}';`);
    return { context, page, email, id, tok: await token(email) };
  };
  const ada = await signUp('Ada'), ben = await signUp('Ben');
  const page = ada.page; // kept open to the end: the page checks below use it
  const get = async (path, who = ada) => { const r = await who.context.request.get(B + path); let json = null; try { json = await r.json(); } catch {} return { status: r.status(), json, headers: r.headers() }; };
  const xpBefore = psql(`select xp from profiles where id='${ada.id}'`);
  await mode('ok');

  // ── signed out ──
  let r = await fetch(B + '/api/library/search?q=lighthouse');
  check('a signed-out search is refused', r.status === 401 && typeof (await r.json()).error === 'string');
  r = await fetch(B + '/api/library/book?id=gutenberg:1342');
  check('a signed-out request for a book is refused', r.status === 401 && typeof (await r.json()).error === 'string');

  // ── search ──
  let s = await get('/api/library/search?q=lighthouse');
  const bySource = (list) => Object.fromEntries(['gutenberg', 'wikisource', 'archive', 'openlibrary'].map((k) => [k, list.filter((b) => b.source === k).map((b) => b.title)]));
  let found = bySource(s.json?.results ?? []);
  check('a search returns books from all four sources', s.status === 200 && ['gutenberg', 'wikisource', 'archive', 'openlibrary'].every((k) => found[k].length >= 1) && s.json.failed.length === 0, JSON.stringify(s.json).slice(0, 300));
  check('every result has the agreed shape', s.json.results.every((b) => b.id.startsWith(b.source + ':') && b.title && 'author' in b && 'cover' in b && 'language' in b && 'year' in b && /^https:\/\//.test(b.sourceUrl)), JSON.stringify(s.json.results[0]));
  check('an author is written the way people say it', s.json.results.find((b) => b.id === 'gutenberg:5001')?.author === 'Edith Marlow' && s.json.results.find((b) => b.source === 'archive')?.author === 'Arthur Fenwick', JSON.stringify(s.json.results.map((b) => b.author)));
  check('a copyrighted book and a recording are not listed', !found.gutenberg.some((t) => /Modern|Read Aloud/.test(t)), found.gutenberg.join(' | '));
  check('books that can only be borrowed are not listed', !s.json.results.some((b) => /loan|Borrowing|No Scan/i.test(b.title)) && !JSON.stringify(s.json.results).includes('archive:lendingonly00'), JSON.stringify(found));
  check('the Internet Archive is asked for open books only', /-collection:inlibrary/.test((await counts()).lastArchiveQuery) && /-collection:printdisabled/.test((await counts()).lastArchiveQuery), (await counts()).lastArchiveQuery);
  s = await get('/api/library/search?q=pride');
  check('the same book in two sources is listed once, from the better source', s.json.results.length === 1 && s.json.results[0].id === 'gutenberg:1342', JSON.stringify(s.json.results.map((b) => b.id)));
  s = await get('/api/library/search?q=history');
  check('Open Library and the Internet Archive do not both list one scan', s.json.results.length === 1 && s.json.results[0].source === 'archive', JSON.stringify(s.json.results.map((b) => b.id)));
  s = await get('/api/library/search?q=lighthouse&source=wikisource');
  check('a search can be kept to one source', s.status === 200 && s.json.results.length >= 1 && s.json.results.every((b) => b.source === 'wikisource') && !s.json.results.some((b) => b.id.includes('/Part')), JSON.stringify(s.json.results.map((b) => b.id)));
  check('a one-letter search is refused', (await get('/api/library/search?q=a')).status === 400);
  check('a search of more than 120 characters is refused', (await get('/api/library/search?q=' + 'a'.repeat(121))).status === 400);
  check('an unknown source is refused', (await get('/api/library/search?q=lighthouse&source=evil')).status === 400);

  await mode('archive:down');
  s = await get('/api/library/search?q=lighthouse+tales');
  check('a source that is down is reported, and the others still answer', s.status === 200 && JSON.stringify(s.json.failed) === '["archive"]' && s.json.results.length >= 3 && !s.json.results.some((b) => b.source === 'archive'), JSON.stringify(s.json).slice(0, 300));
  await mode('ok'); await mode('gutendex:hang');
  let started = Date.now();
  s = await get('/api/library/search?q=lighthouse+nights');
  check('a source that never answers is given up on after a few seconds', s.status === 200 && s.json.failed.includes('gutenberg') && s.json.results.length >= 3 && Date.now() - started < 12000, `${Date.now() - started} ms ${JSON.stringify(s.json.failed)}`);
  await mode('ok');
  const inPortuguese = async (path) => { const x = await ada.context.request.get(B + path, { headers: { 'Accept-Language': 'pt-PT,pt;q=0.9' } }); return { status: x.status(), json: await x.json() }; };
  let p = await inPortuguese('/api/library/search?q=lighthouse&source=wikisource');
  check('someone reading in Portuguese is also shown the Portuguese Wikisource', p.json.results[0]?.id === 'wikisource:pt/O_Farol' && p.json.results.some((k) => k.id.startsWith('wikisource:en/')), JSON.stringify(p.json.results.map((k) => k.id)));
  p = await inPortuguese('/api/library/search?q=a');
  check('errors are in the reader’s language', p.status === 400 && /caracteres/.test(p.json.error), p.json.error);
  p = await inPortuguese('/api/library/book?id=gutenberg%3A4507');
  check('the parts of a book with no chapters are named in the reader’s language', p.status === 200 && p.json.chapters[0].title === 'Parte 1', p.json.chapters?.[0]?.title);

  // ── a book's text ──
  const flat = (book) => book.chapters.flatMap((c) => [c.title, ...c.blocks.map((b) => b.text)]).join('\n');
  const kinds = (book) => [...new Set(book.chapters.flatMap((c) => c.blocks.map((b) => b.kind)))].sort().join(',');
  const shape = (book) => Array.isArray(book.chapters) && book.chapters.length > 0 && book.chapters.every((c) => typeof c.title === 'string' && c.blocks.length > 0 && c.blocks.every((b) => ['heading', 'paragraph', 'verse', 'quote'].includes(b.kind) && typeof b.text === 'string' && b.text.length > 0 && b.text.length <= 4000)) && book.length === book.chapters.reduce((n, c) => n + c.blocks.reduce((m, b) => m + b.text.length, 0), 0);
  let before = await counts();
  let b = await get('/api/library/book?id=' + encodeURIComponent('gutenberg:1342'));
  let text = flat(b.json);
  check('an HTML book comes back as chapters of blocks', b.status === 200 && shape(b.json) && b.json.book.id === 'gutenberg:1342' && b.json.book.title === 'Pride and Prejudice' && b.json.book.author === 'Jane Austen', JSON.stringify(b.json.book));
  check('its chapters are the book’s own', JSON.stringify(b.json.chapters.map((c) => c.title).slice(-4)) === '["CHAPTER I.","CHAPTER II.","CHAPTER III.","CHAPTER IV."]', JSON.stringify(b.json.chapters.map((c) => c.title)));
  check('no markup reaches the reader', !/[<>]/.test(text) && !/&(?:amp|ldquo|mdash|lt);/.test(text) && /“Not yet”—and smiled\./.test(text), (text.match(/.{0,40}[<>].{0,40}/) || [''])[0]);
  check('scripts, styles and pictures are dropped', !/INJECTED|document\.write|margin: 0|Cover image|alert\(/.test(text));
  check('the Project Gutenberg licence is removed', !/Project Gutenberg|START OF THE|END OF THE|FULL LICENSE|This ebook is for the use/i.test(text), (text.match(/.{0,40}(Project Gutenberg|START OF|END OF).{0,40}/i) || [''])[0]);
  check('the table of contents and page numbers are removed', !/CONTENTS|\[Pg \d+\]/.test(text) && !b.json.chapters.some((c) => c.blocks.length === 1 && /^CHAPTER/.test(c.blocks[0].text)));
  check('a quotation and a poem keep their kind', kinds(b.json) === 'paragraph,quote,verse' && b.json.chapters.some((c) => c.blocks.some((x) => x.kind === 'verse' && x.text.split('\n').length === 2)), kinds(b.json));
  check('the book is long enough to turn pages in', b.json.length > 20000 && b.json.chapters.filter((c) => c.blocks.length >= 10).length >= 4, String(b.json.length));
  check('the text address was followed through a redirect inside the source', (await counts()).hits['/gutenberg/cache/epub/1342/pg1342-images.html'] === (before.hits['/gutenberg/cache/epub/1342/pg1342-images.html'] || 0) + 1);
  before = await counts();
  const again = await get('/api/library/book?id=gutenberg%3A1342');
  check('a book opened again is not fetched from its source again', again.status === 200 && again.json.length === b.json.length && (await counts()).hits['/gutenberg/cache/epub/1342/pg1342-images.html'] === before.hits['/gutenberg/cache/epub/1342/pg1342-images.html'], JSON.stringify((await counts()).hits['/gutenberg/cache/epub/1342/pg1342-images.html']));

  b = await get('/api/library/book?id=gutenberg%3A2680'); text = flat(b.json);
  check('a plain-text book is split at its CHAPTER headings', b.status === 200 && shape(b.json) && JSON.stringify(b.json.chapters.map((c) => c.title).slice(-5)) === '["CHAPTER I.","CHAPTER II.","CHAPTER III.","CHAPTER IV.","CHAPTER V."]', JSON.stringify(b.json.chapters.map((c) => c.title)));
  check('hard-wrapped lines are joined into paragraphs', b.json.chapters[1].blocks.filter((x) => x.kind === 'paragraph').every((x) => !/[\r\n]/.test(x.text) && x.text.length > 200) && b.json.chapters[1].blocks.length >= 10, JSON.stringify(b.json.chapters[1].blocks[0]).slice(0, 200));
  check('verse keeps its lines', b.json.chapters[1].blocks.some((x) => x.kind === 'verse' && x.text.split('\n').length === 4 && /^The lamp is lit/.test(x.text)));
  check('its licence, credits and table of contents are removed too', !/Project Gutenberg|START OF THE|END OF THE|FULL LICENSE|Produced by|CONTENTS|[<>]/i.test(text) && b.json.book.author === 'Marcus Aurelius', b.json.book.author);
  b = await get('/api/library/book?id=gutenberg%3A4507');
  check('a book with no chapters is divided into parts of similar size', b.status === 200 && shape(b.json) && b.json.chapters.length >= 2 && b.json.chapters.every((c, i) => c.title === `Part ${i + 1}`) && Math.max(...b.json.chapters.map((c) => flat({ chapters: [c] }).length)) < 20000 && !/Project Gutenberg|[<>]/.test(flat(b.json)), JSON.stringify(b.json.chapters.map((c) => [c.title, c.blocks.length])));

  b = await get('/api/library/book?id=' + encodeURIComponent('archive:lighthousestories00')); text = flat(b.json);
  check('a scanned book from the Internet Archive can be read', b.status === 200 && shape(b.json) && b.json.book.source === 'archive' && JSON.stringify(b.json.chapters.map((c) => c.title)) === '["CHAPTER I","CHAPTER II"]', JSON.stringify(b.json.chapters?.map((c) => c.title)));
  check('page numbers, running headers and broken words are cleaned up', !/LIGHTHOUSE STORIES/.test(text) && !b.json.chapters.some((c) => c.blocks.some((x) => /^\d+$/.test(x.text))) && !/har-\s*bour/.test(text) && !/[<>]/.test(text));
  b = await get('/api/library/book?id=' + encodeURIComponent('openlibrary:OL1002W:lendingonly00,waldennotes00'));
  check('an Open Library book is read from its open scan, skipping the lent one', b.status === 200 && shape(b.json) && b.json.book.source === 'openlibrary' && b.json.book.sourceUrl === 'https://openlibrary.org/works/OL1002W', JSON.stringify(b.json.book || b.json));
  b = await get('/api/library/book?id=' + encodeURIComponent('wikisource:en/The_Lighthouse')); text = flat(b.json);
  check('a Wikisource page can be read, without its header, notes or licence box', b.status === 200 && shape(b.json) && b.json.book.author === 'Edwin Marsh' && kinds(b.json) === 'paragraph,verse' && !/\[1\]|public domain|Edwin Marsh|[<>]/.test(text), JSON.stringify(b.json.book || b.json));
  b = await get('/api/library/book?id=' + encodeURIComponent('wikisource:en/A_Tale_of_Tests'));
  check('a Wikisource work in several pages is read as its chapters, in order', b.status === 200 && shape(b.json) && JSON.stringify(b.json.chapters.map((c) => c.title)) === '["Chapter 1","Chapter 2","Chapter 3"]', JSON.stringify(b.json.chapters?.map((c) => c.title)));
  b = await get('/api/library/book?id=' + encodeURIComponent('wikisource:pt/O_Farol'));
  check('a Portuguese Wikisource text can be read', b.status === 200 && b.json.book.language === 'pt' && JSON.stringify(b.json.chapters.map((c) => c.title)) === '["Capítulo I","Capítulo II"]', JSON.stringify(b.json.chapters?.map((c) => c.title)));

  // ── what is refused ──
  for (const [why, id, statuses] of [
    ['a book that does not exist', 'gutenberg:9999999', [404]],
    ['a copyrighted book', 'gutenberg:99001', [404]],
    ['a book that can only be borrowed', 'archive:lendingonly00', [404]],
    ['an Open Library book with no open scan', 'openlibrary:OL1004W:lendingonly00', [404]],
    ['a page that does not exist', 'wikisource:en/No_Such_Page', [404]],
    ['a wiki that is not one of the two', 'wikisource:de/Faust', [404]],
    ['a page that is not a work', 'wikisource:en/Special:Export', [404]],
    ['an unknown source', 'evil:1', [404]],
    ['a web address in place of an id', 'http://127.0.0.1:4041/secret.txt', [404]],
    ['a web address after a real source', 'gutenberg:http://127.0.0.1:4041/secret.txt', [404]],
    ['a web address as an Archive id', 'archive:http://127.0.0.1:4041/secret.txt', [404]],
    ['a path that climbs out', 'archive:../../etc/passwd', [404]],
    ['a file address', 'file:///etc/passwd', [404]],
    ['an id of 400 characters', 'gutenberg:' + '1'.repeat(400), [400]],
    ['no id at all', '', [400]],
  ]) {
    const x = await get('/api/library/book?id=' + encodeURIComponent(id));
    check(`${why} is refused`, statuses.includes(x.status) && typeof x.json?.error === 'string' && !x.json.chapters, `${x.status} ${JSON.stringify(x.json).slice(0, 120)}`);
  }
  b = await get('/api/library/book?id=gutenberg%3A99003');
  check('a book whose files point outside the sources is not fetched', b.status === 502 && typeof b.json.error === 'string' && !/never be shown/.test(JSON.stringify(b.json)), `${b.status} ${JSON.stringify(b.json).slice(0, 160)}`);
  let c = await counts();
  check('the server never reached an address outside the sources', c.trap === 0, String(c.trap));
  check('the sources are told the app’s name and nothing about the person', c.agents.length >= 1 && c.agents.filter((a) => !/^Mozilla|^Playwright|^node$|^$/.test(a)).every((a) => /^ASCEND \(/.test(a) && !/@|example\.com|Ada|lib_/.test(a)), JSON.stringify(c.agents));
  await mode('gutenberg:down');
  b = await get('/api/library/book?id=gutenberg%3A5001');
  check('a source that fails gives a plain sentence, not a crash', b.status === 502 && /not answering right now/.test(b.json.error), `${b.status} ${JSON.stringify(b.json).slice(0, 160)}`);
  await mode('ok'); await mode('gutendex:down');
  b = await get('/api/library/book?id=gutenberg%3A205');
  check('a shelf book opens even when the catalogue is down', b.status === 200 && shape(b.json) && b.json.book.title === 'Walden' && b.json.book.author === 'Henry David Thoreau', JSON.stringify(b.json.book || b.json));
  await mode('ok');
  b = await get('/api/library/book?id=gutenberg%3A5001');
  check('a failure is not remembered: the book opens once its source is back', b.status === 200 && shape(b.json), String(b.status));

  // ── a person's place in a book (the database) ──
  const place = { p_book: 'gutenberg:1342', p_title: 'Pride and Prejudice', p_author: 'Jane Austen', p_cover: 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg', p_source: 'gutenberg', p_chapter: 1, p_offset: 4, p_percent: 12.345, p_finished: false };
  const mine = async (who) => JSON.parse((await rest(who.tok, 'GET', 'reading_positions?select=*&order=updated_at.desc')).text);
  check('the reading list starts empty', JSON.stringify(await mine(ada)) === '[]');
  let x = await rpc(ada.tok, 'save_reading_position', place);
  let list = await mine(ada);
  check('a place in a book is saved', x.status < 300 && list.length === 1 && list[0].book_id === 'gutenberg:1342' && list[0].chapter === 1 && list[0].block_offset === 4 && Number(list[0].percent) === 12.35 && list[0].finished_at === null && list[0].user_id === ada.id, x.text + JSON.stringify(list));
  x = await rpc(ada.tok, 'save_reading_position', { ...place, p_chapter: 3, p_offset: 9, p_percent: 100, p_finished: true });
  list = await mine(ada);
  check('moving on updates the same row, and finishing is recorded', x.status < 300 && list.length === 1 && list[0].chapter === 3 && list[0].block_offset === 9 && Number(list[0].percent) === 100 && list[0].finished_at !== null, x.text + JSON.stringify(list));
  const finishedAt = list[0].finished_at;
  await rpc(ada.tok, 'save_reading_position', { ...place, p_chapter: 0, p_offset: 0, p_percent: 0, p_finished: false });
  list = await mine(ada);
  check('reading it again does not un-finish it', list[0].chapter === 0 && list[0].finished_at === finishedAt, JSON.stringify(list));
  await rpc(ada.tok, 'save_reading_position', { ...place, p_book: 'wikisource:en/The_Lighthouse', p_title: 'The Lighthouse', p_author: null, p_cover: null, p_source: 'wikisource' });
  check('a second book is a second row, newest first', (await mine(ada)).map((r) => r.book_id).join() === 'wikisource:en/The_Lighthouse,gutenberg:1342');

  for (const [why, change, say] of [
    ['a percent above 100', { p_percent: 100.5 }, /not a place in the book/],
    ['a negative percent', { p_percent: -1 }, /not a place in the book/],
    ['a negative chapter', { p_chapter: -1 }, /not a place in the book/],
    ['a chapter beyond any book', { p_chapter: 10001 }, /not a place in the book/],
    ['a negative offset', { p_offset: -3 }, /not a place in the book/],
    ['a missing percent', { p_percent: null }, /not a place in the book/],
    ['an unknown source', { p_source: 'evil', p_book: 'evil:1' }, /not a book from the library/],
    ['an id that does not match its source', { p_book: 'archive:abc' }, /not a book from the library/],
    ['an id of 400 characters', { p_book: 'gutenberg:' + '1'.repeat(400) }, /not a book from the library/],
    ['an empty title', { p_title: '   ' }, /needs a title/],
    ['a title of 400 characters', { p_title: 'T'.repeat(400) }, /needs a title/],
  ]) {
    x = await rpc(ada.tok, 'save_reading_position', { ...place, p_book: 'gutenberg:777', ...change });
    check(`${why} is refused`, x.status === 400 && say.test(x.text) && /P0001/.test(x.text), `${x.status} ${x.text.slice(0, 140)}`);
  }
  check('nothing was saved by the refused calls', (await mine(ada)).length === 2);
  x = await rpc(ada.tok, 'save_reading_position', { ...place, p_book: 'gutenberg:778', p_cover: 'javascript:alert(1)' });
  check('a cover that is not a web address is dropped, not stored', x.status < 300 && (await mine(ada)).find((r) => r.book_id === 'gutenberg:778')?.cover === null, x.text);
  await rpc(ada.tok, 'remove_reading_position', { p_book: 'gutenberg:778' });

  // private: nobody else, signed in or not
  check('another person sees none of it', JSON.stringify(await mine(ben)) === '[]');
  x = await rest(ben.tok, 'GET', `reading_positions?select=*&user_id=eq.${ada.id}`);
  check('asking for someone’s rows by their id returns nothing', x.text === '[]', x.text.slice(0, 120));
  x = await rpc(ben.tok, 'remove_reading_position', { p_book: 'gutenberg:1342' });
  check('another person cannot remove it', (await mine(ada)).length === 2, x.text);
  await rpc(ben.tok, 'save_reading_position', { ...place, p_chapter: 2, p_percent: 50 });
  check('another person saving the same book gets their own row', (await mine(ben)).length === 1 && (await mine(ada)).find((r) => r.book_id === 'gutenberg:1342').chapter === 0 && psql(`select count(*) from reading_positions where book_id='gutenberg:1342'`) === '2');
  for (const [why, method, path, body] of [
    ['insert a row directly', 'POST', 'reading_positions', { user_id: ben.id, book_id: 'gutenberg:5', title: 'x', source: 'gutenberg' }],
    ['insert a row for someone else', 'POST', 'reading_positions', { user_id: ada.id, book_id: 'gutenberg:5', title: 'x', source: 'gutenberg' }],
    ['change someone else’s row', 'PATCH', `reading_positions?user_id=eq.${ada.id}`, { percent: 99 }],
    ['change their own row directly', 'PATCH', `reading_positions?user_id=eq.${ben.id}`, { percent: 99 }],
    ['delete someone else’s row', 'DELETE', `reading_positions?user_id=eq.${ada.id}`, null],
  ]) {
    x = await rest(ben.tok, method, path, body);
    check(`a person cannot ${why}`, x.status === 401 || x.status === 403, `${x.status} ${x.text.slice(0, 100)}`);
  }
  check('the rows are as they were', psql(`select count(*)||'/'||(select percent from reading_positions where user_id='${ben.id}') from reading_positions where user_id='${ada.id}'`) === '2/50.00');
  x = await rest(null, 'GET', 'reading_positions?select=*');
  check('a signed-out visitor cannot read the table', x.status === 401 || x.status === 403 || x.text === '[]', `${x.status} ${x.text.slice(0, 100)}`);
  x = await rpc(null, 'save_reading_position', place);
  check('a signed-out visitor cannot call save_reading_position', x.status === 401 || x.status === 403 || x.status === 404, `${x.status} ${x.text.slice(0, 100)}`);
  x = await rpc(null, 'remove_reading_position', { p_book: 'gutenberg:1342' });
  check('a signed-out visitor cannot call remove_reading_position', x.status === 401 || x.status === 403 || x.status === 404, `${x.status} ${x.text.slice(0, 100)}`);
  check('the functions are closed to the public role', psql(`select has_function_privilege('anon', 'public.save_reading_position(text,text,text,text,text,integer,integer,numeric,boolean)', 'execute')::text || has_function_privilege('anon', 'public.remove_reading_position(text)', 'execute')::text || has_table_privilege('anon', 'public.reading_positions', 'select')::text || has_table_privilege('authenticated', 'public.reading_positions', 'insert')::text`) === 'falsefalsefalsefalse');

  // the cap, without two hundred requests
  psql(`insert into reading_positions (user_id, book_id, title, source) select '${ben.id}', 'gutenberg:' || g, 'Filler ' || g, 'gutenberg' from generate_series(10001, 10199) g;`);
  x = await rpc(ben.tok, 'save_reading_position', { ...place, p_book: 'gutenberg:20000' });
  check('a reading list holds two hundred books at most', x.status === 400 && /reading list is full/.test(x.text), `${x.status} ${x.text.slice(0, 140)}`);
  x = await rpc(ben.tok, 'save_reading_position', { ...place, p_percent: 75 });
  check('a book already on a full list can still be updated', x.status < 300 && psql(`select percent from reading_positions where user_id='${ben.id}' and book_id='gutenberg:1342'`) === '75.00', x.text);

  x = await rpc(ada.tok, 'remove_reading_position', { p_book: 'wikisource:en/The_Lighthouse' });
  check('a book can be taken off the list', x.status < 300 && (await mine(ada)).map((r) => r.book_id).join() === 'gutenberg:1342', x.text);
  x = await rpc(ada.tok, 'remove_reading_position', { p_book: 'wikisource:en/The_Lighthouse' });
  check('removing it twice is not an error', x.status < 300, x.text);

  // reading is private and earns nothing
  check('reading earned no XP and no pillar points', psql(`select xp from profiles where id='${ada.id}'`) === xpBefore && psql(`select coalesce(sum(score), 0) from pillar_scores where user_id='${ada.id}'`) === '0');
  check('reading left no trace in feeds, notifications or the admin log', psql(`select (select count(*) from notifications where user_id in ('${ada.id}','${ben.id}') and (title ilike '%pride%' or body ilike '%pride%')) + (select count(*) from admin_actions)`) === '0');
  psql(`delete from auth.users where id='${ben.id}'`);
  check('deleting an account deletes its reading list', psql(`select count(*) from reading_positions where user_id='${ben.id}'`) === '0' && psql(`select count(*) from reading_positions where user_id='${ada.id}'`) === '1');
  await ben.context.close();
  check('the database file is safe to run twice', (() => { try { psql(require('fs').readFileSync(require('path').join(__dirname, '../../../supabase/migrations/20270105000001_library.sql'), 'utf8')); return psql(`select count(*) from reading_positions where user_id='${ada.id}'`) === '1' && psql(`select count(*) from migration_files where file='20270105000001_library.sql'`) === '1'; } catch (e) { return false; } })());

  // The shelf's covers are plain pictures: in tests they come from the stand-in.
  r = await fetch(LIB + '/gutenberg/cache/epub/1342/pg1342.cover.medium.jpg');
  check('a shelf cover can be loaded in tests', r.status === 200 && /image\//.test(r.headers.get('content-type')));

  // ── pages (shelf, falling book, reader) ──
  // `browser`, `page` and `ada` (signed in, onboarding done, one saved place in gutenberg:1342,
  // chapter 0) are still open here for the page checks.

  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 4).join(' ')); process.exit(1); });
