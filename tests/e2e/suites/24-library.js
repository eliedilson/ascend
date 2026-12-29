// The library: free books read inside ASCEND. The sources (Project Gutenberg through Gutendex,
// the Internet Archive, Open Library, Wikisource) are one stand-in on port 4040; port 4041 is
// an address that is NOT a source, which the server must never fetch from. A person's own
// books (the last section) use the storage stand-in on port 4050.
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

  // Statements only: appended inside the Library suite after its marker
  //   // ── pages (shelf, falling book, reader) ──
  // It uses what that suite already has: `page` (signed in, 1280 wide), `check`, `B`.
  {
    const lib = {
      settle: () => page.waitForSelector('[data-reader]:not([data-turning])'),
      open: () => page.waitForSelector('[data-reader][data-phase=open]', { timeout: 30000 }),
      // Where the reader is: chapter, the number of the left (or only) page, and how its text starts.
      where: () => page.evaluate(() => {
        const first = document.querySelector('[data-page=left], [data-page=single]');
        return `${document.querySelector('[data-reader]').getAttribute('data-chapter')}:${first ? first.getAttribute('data-page-number') : '-'}`;
      }),
      text: () => page.evaluate(() => [...document.querySelectorAll('[data-page] .lib-body')].map((b) => b.innerText).join(' ').replace(/\s+/g, ' ').trim()),
      overflow: () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      halfTurned: () => page.evaluate(() => document.querySelectorAll('.lib-flip, .lib-slide').length + (document.querySelector('[data-reader]').hasAttribute('data-turning') ? 1 : 0)),
      edge: async (side) => {
        const box = await page.locator('.lib-book').boundingBox();
        await page.mouse.click(side === 'right' ? box.x + box.width - 14 : box.x + 14, box.y + box.height / 2);
      },
    };
    // Covers come from other servers. In the test they all fail, which is exactly when the drawn cover must appear.
    const blockCovers = (route) => (route.request().resourceType() === 'image' && !route.request().url().startsWith(B) ? route.abort() : route.continue());
    await page.route('**/*', blockCovers);

    // ── the shelf ──
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(B + '/library');
    await page.waitForSelector('[data-shelf] [data-book]');
    check('the sidebar has a Library entry, marked as the current page', (await page.locator('aside nav a[href="/library"]').getAttribute('aria-current')) === 'page');
    const shelfBooks = await page.locator('[data-shelf] [data-book]').count();
    check('the shelf shows books, each with a cover', shelfBooks > 0 && (await page.locator('[data-shelf] [data-book] [data-book-cover]').count()) === shelfBooks, String(shelfBooks));
    check('a shelf is a row of books standing on a board', (await page.locator('[data-shelf] .lib-shelf-board').count()) === (await page.locator('[data-shelf]').count()));
    await page.waitForSelector('[data-shelf] [data-book] [data-book-fallback]');
    const firstCover = page.locator('[data-shelf] [data-book]').first();
    check('a cover whose image fails is drawn from the title instead', (await firstCover.locator('[data-book-fallback]').count()) === 1 && (await firstCover.locator('img').count()) === 0 && (await firstCover.locator('[data-book-fallback]').innerText()).trim().length > 0, await firstCover.innerText());
    check('a cover keeps the 2:3 shape', await firstCover.locator('[data-book-cover]').evaluate((el) => { const r = el.getBoundingClientRect(); return Math.abs(r.height / r.width - 1.5) < 0.03; }));
    check('every book can be reached and named without seeing it', await page.locator('[data-shelf] [data-book]').evaluateAll((els) => els.every((e) => e.tagName === 'A' && (e.getAttribute('aria-label') || '').length > 5)));
    check('the page names the free libraries and links to them', (await page.locator('main a[href="https://www.gutenberg.org"]').count()) === 1 && (await page.locator('main a[href="https://archive.org"]').count()) === 1);
    await page.screenshot({ path: process.env.E2E_OUT + '/24-library-shelf.png', fullPage: true });

    // ── search ──
    await page.fill('[data-library-search]', 'pride');
    await page.waitForSelector('[data-library-results][data-status=done]', { timeout: 30000 });
    check('typing searches without pressing anything', (await page.locator('[data-library-results] [data-book]').count()) > 0);
    check('each result names its book and where it comes from', /Project Gutenberg|Internet Archive|Open Library|Wikisource/.test(await page.locator('[data-library-results] li').first().innerText()));
    check('the search is kept in the address', /\/library\?q=pride$/.test(page.url()), page.url());
    // One library is made to stay silent: the rest are shown, with a calm note.
    const silent = async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: { ...body, failed: ['archive'] } });
    };
    await page.route('**/api/library/search*', silent);
    await page.fill('[data-library-search]', 'pride and');
    await page.press('[data-library-search]', 'Enter');
    await page.waitForSelector('[data-library-failed]', { timeout: 30000 });
    check('when a library does not answer, the page says so and still shows the others', /Internet Archive did not answer just now/.test(await page.locator('[data-library-failed]').innerText()) && (await page.locator('[data-library-results] [data-book]').count()) > 0, await page.locator('[data-library-failed]').innerText());
    await page.unroute('**/api/library/search*', silent);
    await page.locator('[data-library-source=gutenberg]').click();
    await page.waitForSelector('[data-library-results][data-status=done]');
    check('a library can be chosen with a chip', (await page.locator('[data-library-source=gutenberg]').getAttribute('aria-pressed')) === 'true' && (await page.locator('[data-library-source=all]').getAttribute('aria-pressed')) === 'false');

    // ── phone: nothing wider than the screen, and a way in ──
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(B + '/library?q=pride');
    await page.waitForSelector('[data-library-results][data-status=done]', { timeout: 30000 });
    check('a search in the address is run on arrival', (await page.inputValue('[data-library-search]')) === 'pride' && (await page.locator('[data-library-results] [data-book]').count()) > 0);
    check('at 390px the library page is no wider than the screen', (await lib.overflow()) <= 0, String(await lib.overflow()));
    await page.waitForLoadState('networkidle'); await page.click('[data-mobile-more]');
    check('on a phone the Library is under “More” in the top bar', await page.locator('#mobile-more a[href="/library"]').isVisible());
    await page.keyboard.press('Escape');
    check('the phone bottom bar still has five places', (await page.locator('nav.fixed li').count()) === 5);
    await page.screenshot({ path: process.env.E2E_OUT + '/24-library-390.png', fullPage: true });

    // ── the fall, and the reader with two pages ──
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto(B + '/library');
    await page.waitForSelector('[data-shelf] [data-book]');
    const picked = page.locator('[data-shelf] [data-book]').first();
    const pickedId = await picked.getAttribute('data-book');
    const pickedAt = Date.now();
    await picked.click();
    const falling = await page.waitForSelector('[data-falling]', { state: 'attached', timeout: 1500 }).then(() => true, () => false);
    check('a picked book falls off the shelf', falling);
    await page.waitForURL('**/library/read/**', { timeout: 30000 });
    check('the fall ends in the reader for that book', page.url().endsWith('/library/read/' + encodeURIComponent(pickedId)), page.url());
    await lib.open();
    const took = Date.now() - pickedAt;
    await page.waitForFunction(() => !document.querySelector('[data-falling], .lib-fall-scrim'));
    check('nothing of the fall is left on the screen once the book is open', true);
    console.log('     the book was open ' + took + ' ms after the click');
    check('the open book shows two facing pages at 1280px', (await page.locator('[data-page=left]').count()) === 1 && (await page.locator('[data-page=right]').count()) === 1 && (await page.locator('[data-page=single]').count()) === 0);
    check('while a book is open on a wide screen the app menu is out of the way, one press from coming back', !(await page.locator('aside').isVisible()) && (await page.locator('[data-reader-focus]').getAttribute('aria-expanded')) === 'false');
    check('the reader has a name and takes the focus', await page.evaluate(() => { const r = document.querySelector('[data-reader]'); return r.getAttribute('role') === 'region' && (r.getAttribute('aria-label') || '').length > 8 && document.activeElement === r; }));
    check('the text sits inside its pages', await page.evaluate(() => [...document.querySelectorAll('[data-page] .lib-body')].every((b) => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1)));
    check('the pages are set in a serif face, justified', await page.locator('[data-page=left] .lib-body').evaluate((b) => /Palatino|Georgia|serif/.test(getComputedStyle(b).fontFamily) && getComputedStyle(b).textAlign === 'justify'));
    check('the reader says how far and which page', /^\d+%/.test((await page.locator('[data-reader-progress]').innerText()).trim()) && /Page 1 of \d+ in this chapter/.test(await page.locator('[data-reader-progress]').innerText()), await page.locator('[data-reader-progress]').innerText());
    check('the source is linked and opens in a new tab', await page.locator('[data-reader-source]').evaluate((a) => /^From /.test(a.innerText) && a.target === '_blank' && /noopener/.test(a.rel) && /^https:/.test(a.href)));
    check('going back is impossible on the first page', await page.locator('[data-reader-prev]').isDisabled());
    await page.screenshot({ path: process.env.E2E_OUT + '/24-reader-two-pages.png' });

    // ── turning pages ──
    const start = await lib.where();
    const startText = await lib.text();
    await page.click('[data-reader-next]');
    check('a turn is a page in the air', (await page.locator('.lib-flip').count()) === 1);
    await lib.settle();
    const second = await lib.where();
    check('the next button turns the page: number and text change', second !== start && (await lib.text()) !== startText, `${start} -> ${second}`);
    check('page changes are announced politely', await page.locator('[data-reader-announce]').evaluate((e) => e.getAttribute('aria-live') === 'polite' && /^Page \d+ of \d+$/.test(e.textContent.trim())));
    await page.keyboard.press('ArrowRight'); await lib.settle();
    const third = await lib.where();
    check('the right arrow key turns the page', third !== second, `${second} -> ${third}`);
    await lib.edge('left'); await lib.settle();
    check('a click on the left edge of the book turns back', (await lib.where()) === second, await lib.where());
    await page.keyboard.press('ArrowLeft'); await lib.settle();
    check('the left arrow key turns back to where it began', (await lib.where()) === start && (await lib.text()) === startText, await lib.where());
    await lib.edge('right'); await lib.settle();
    check('a click on the right edge of the book turns the page', (await lib.where()) === second, await lib.where());
    await page.click('[data-reader-prev]'); await lib.settle();
    check('the previous button turns back', (await lib.where()) === start, await lib.where());
    await page.keyboard.press('PageDown'); await lib.settle();
    await page.keyboard.press('PageUp'); await lib.settle();
    check('Page Down and Page Up turn too', (await lib.where()) === start);

    // Four presses one at a time, then the same four in a burst: the burst must end in the same
    // place (every press counts) with no page left in the air. The start is the book's first page,
    // so turning back four times always returns to it.
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); await lib.settle(); }
    const afterSlow = await lib.where();
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowLeft'); await lib.settle(); }
    check('four turns back reach the first page again', (await lib.where()) === start, await lib.where());
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await lib.settle();
    await page.waitForTimeout(150);
    check('rapid presses leave no half-turned page', (await lib.halfTurned()) === 0 && (await page.locator('[data-page=left]').count()) === 1, String(await lib.halfTurned()));
    check('and every rapid press counted', (await lib.where()) === afterSlow && afterSlow !== start, `${afterSlow} / ${await lib.where()}`);
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowLeft'); await lib.settle(); }

    // ── contents ──
    await page.click('[data-reader-contents]');
    await page.waitForSelector('[data-reader-sheet]');
    const chapters = await page.locator('[data-reader-chapter]').count();
    check('the contents list the chapters and mark the current one', chapters > 1 && (await page.locator('[data-reader-chapter][aria-current=true]').getAttribute('data-reader-chapter')) === '0', String(chapters));
    check('the contents offer a reading challenge for this book, and promise no XP for reading', (await page.locator('[data-reader-challenge]').getAttribute('href')).startsWith('/challenges/new?title=') && /no XP/.test(await page.locator('[data-reader-sheet]').innerText()));
    await page.click('[data-reader-chapter="1"]');
    await page.waitForSelector('[data-reader-sheet]', { state: 'detached' });
    check('choosing a chapter opens it at its first page', (await lib.where()) === '1:1' && (await page.locator('[data-page=left] .lib-opening').count()) === 1, await lib.where());
    await page.keyboard.press('End');
    check('End goes to the last page of the chapter', await page.evaluate(() => { const m = document.querySelector('[data-reader-progress]').innerText.match(/Page (\d+) of (\d+)/); return Number(m[2]) - Number(m[1]) <= 1; }));
    await page.keyboard.press('Home');
    check('Home goes back to its first', (await lib.where()) === '1:1');

    // ── text size ──
    await page.keyboard.press('ArrowRight'); await lib.settle();
    const sizeBefore = Number(await page.locator('[data-text-size]').getAttribute('data-text-size'));
    const pagesBefore = await page.evaluate(() => Number(document.querySelector('[data-reader-progress]').innerText.match(/of (\d+)/)[1]));
    const topLine = await page.evaluate(() => (document.querySelector('[data-page=left] .lib-block') || document.querySelector('[data-page] .lib-block')).innerText.replace(/\s+/g, ' ').trim().slice(0, 24));
    const fontBefore = await page.locator('[data-page=left] .lib-body').evaluate((b) => parseFloat(getComputedStyle(b).fontSize));
    await page.click('[data-text-size-up]');
    await page.waitForFunction((n) => Number(document.querySelector('[data-text-size]').getAttribute('data-text-size')) === n + 1, sizeBefore);
    const pagesAfter = await page.evaluate(() => Number(document.querySelector('[data-reader-progress]').innerText.match(/of (\d+)/)[1]));
    check('larger text is really larger, and the chapter is paginated again', (await page.locator('[data-page=left] .lib-body').evaluate((b) => parseFloat(getComputedStyle(b).fontSize))) > fontBefore && pagesAfter >= pagesBefore, `${pagesBefore} -> ${pagesAfter} pages`);
    check('and the place is kept: the same words are still on screen', (await lib.text()).includes(topLine), topLine);
    check('the larger text still sits inside its pages', await page.evaluate(() => [...document.querySelectorAll('[data-page] .lib-body')].every((b) => b.scrollHeight <= b.clientHeight + 1)));
    check('the text size is remembered on this device', (await page.evaluate(() => localStorage.getItem('ascend_library_text_size'))) === String(sizeBefore + 1));
    await page.click('[data-text-size-down]');
    await page.waitForFunction((n) => Number(document.querySelector('[data-text-size]').getAttribute('data-text-size')) === n, sizeBefore);
    check('back at the first size the words are still there', (await lib.text()).includes(topLine));

    // ── the place is saved, and found again ──
    const leftAt = await lib.where();
    const leftText = (await lib.text()).slice(0, 60);
    await page.waitForTimeout(2600);
    await page.reload();
    await lib.open();
    check('after a reload the book opens where it was left', (await lib.where()) === leftAt && (await lib.text()).slice(0, 60) === leftText, `${leftAt} -> ${await lib.where()}`);
    check('reading shows no clock, streak or points', !/\bXP\b|streak|minutes? read|\bmin\b/i.test(await page.evaluate(() => [...document.querySelector('[data-reader]').children].filter((c) => !c.classList.contains('lib-stage')).map((c) => c.innerText).join(' '))));
    await page.goto(B + '/library');
    await page.waitForSelector('[data-shelf] [data-book]');
    const listed = await page.locator(`[data-reading-list] [data-book="${pickedId}"]`).count();
    // Before the database file is run the place lives on the device only, and the list stays hidden.
    check('a book being read is under "Continue reading" with its percent (when the place reached the account)', listed === 0 ? (await page.locator('[data-reading-list]').count()) === 0 : /\d+%|Finished/.test(await page.locator(`[data-reading="${pickedId}"]`).innerText()));

    // ── phone: one page at a time ──
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(B + '/library/read/' + encodeURIComponent(pickedId));
    await lib.open();
    check('at 390px the reader shows one page', (await page.locator('[data-page=single]').count()) === 1 && (await page.locator('[data-page=left], [data-page=right]').count()) === 0);
    const bars = await page.evaluate(() => ({ top: !!document.querySelector('header')?.offsetParent, tabs: [...document.querySelectorAll('nav')].some((n) => getComputedStyle(n).position === 'fixed' && n.offsetParent !== null), page: document.querySelector('[data-page=single]').getBoundingClientRect().height, bottom: document.querySelector('[data-reader]').getBoundingClientRect().bottom }));
    check('on a phone the top bar and bottom tabs step aside while a book is open', !bars.top && !bars.tabs, JSON.stringify(bars));
    check('so the page gets most of the screen and still fits it', bars.page >= 600 && bars.bottom <= 844 + 1, JSON.stringify(bars));
    check('and the way back to the Library stays in reach', await page.locator('[data-reader] a[href="/library"]').first().isVisible());
    check('at 390px the reader is no wider than the screen', (await lib.overflow()) <= 0, String(await lib.overflow()));
    check('the turn buttons are at least 44px', await page.locator('[data-reader-next], [data-reader-prev]').evaluateAll((els) => els.every((e) => e.getBoundingClientRect().width >= 44 && e.getBoundingClientRect().height >= 44)));
    const phoneAt = await lib.where();
    await page.click('[data-reader-next]'); await lib.settle();
    check('on a phone the next button turns one page', (await lib.where()) !== phoneAt && (await lib.halfTurned()) === 0);
    await page.screenshot({ path: process.env.E2E_OUT + '/24-reader-390.png' });

    // ── reduced motion: no fall, no flip ──
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto(B + '/library');
    await page.waitForSelector('[data-shelf] [data-book]');
    await page.evaluate(() => {
      window.__fell = false;
      new MutationObserver(() => { if (document.querySelector('[data-falling]')) window.__fell = true; }).observe(document.body, { childList: true, subtree: true });
    });
    await page.locator('[data-shelf] [data-book]').first().focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/library/read/**', { timeout: 30000 });
    await lib.open();
    check('with reduced motion a book opens from the keyboard without falling', (await page.evaluate(() => window.__fell)) === false);
    const calmAt = await lib.where();
    await page.click('[data-reader-next]');
    check('with reduced motion the page changes at once, with no page in the air', (await lib.halfTurned()) === 0 && (await lib.where()) !== calmAt);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // ── light theme: paper is light ──
    // The app menu, where the theme is chosen, is put away while reading: one press brings it back, and it stays.
    await page.click('[data-reader-focus]');
    await page.waitForSelector('aside [data-theme-option=light]', { state: 'visible' });
    check('the menu comes back when asked, and the book is still open', (await page.locator('[data-reader-focus]').getAttribute('aria-expanded')) === 'true' && (await page.locator('[data-page=left]').count()) === 1);
    await page.locator('aside [data-theme-option=light]').click();
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
    await page.waitForTimeout(250);
    const bright = (rgb) => { const m = rgb.match(/\d+(\.\d+)?/g).map(Number); return m[0] > 230 && m[1] > 225 && m[2] > 215; };
    const paper = await page.locator('[data-page=left]').evaluate((p) => [getComputedStyle(p).backgroundColor, getComputedStyle(p).color]);
    check('in the light theme the pages are off-white paper with dark ink', bright(paper[0]) && !bright(paper[1]), paper.join(' / '));
    await page.screenshot({ path: process.env.E2E_OUT + '/24-reader-light.png' });
    await page.locator('aside [data-theme-option=dark]').click();
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    await page.waitForTimeout(250);
    const darkPaper = await page.locator('[data-page=left]').evaluate((p) => getComputedStyle(p).backgroundColor);
    check('in the dark theme the pages are a deep warm paper, not black', await page.evaluate((rgb) => { const m = rgb.match(/\d+/g).map(Number); return m[0] > 15 && m[0] < 60 && m[0] >= m[2]; }, darkPaper), darkPaper);

    // ── challenges lead here, and back ──
    await page.goto(B + '/challenges/new?title=' + encodeURIComponent('Read “Walden”'));
    const filled = await page.waitForSelector('#title', { timeout: 15000 }).then(() => page.inputValue('#title'), async () => 'no title field at ' + page.url() + ' :: ' + (await page.locator('body').innerText()).slice(0, 300).replace(/\n+/g, ' / '));
    check('a reading challenge can start with the book’s title filled in', filled === 'Read “Walden”', filled);

    await page.unroute('**/*', blockCovers);
  }

  // ── a person's own books (EPUB, PDF, plain text): read on the device, stored privately ──
  // The files are made here, at run time. Storage is the stand-in on port 4050 (through the
  // gateway), which asks the real database who may do what.
  {
    const fs = require('fs'), path = require('path');
    const { zipSync, strToU8 } = require('fflate');
    const MIGRATION = fs.readFileSync(path.join(__dirname, '../../../supabase/migrations/20270106000001_book_uploads.sql'), 'utf8');
    // The Library's own file was run a second time above, which put back its first save function.
    // This file comes after it, as on a real site; running it again here is also its "safe to run twice".
    check('the database file for a person’s own books is safe to run twice', (() => { try { psql(MIGRATION); return psql(`select count(*) from migration_files where file='20270106000001_book_uploads.sql'`) === '1' && psql(`select count(*) from storage.buckets where id='books' and public = false`) === '1'; } catch (e) { return false; } })());

    // ── the files ──
    const SUBJ = ['The keeper', 'Her brother', 'The old captain', 'A stranger from the north', 'The youngest of them', 'Nobody in the village', 'The doctor', 'My aunt'];
    const VERB = ['walked slowly along', 'had never once seen', 'remembered with some pain', 'could not help admiring', 'wrote a long letter about', 'spoke that evening of', 'kept a careful record of', 'was the first to notice'];
    const OBJ = ['the harbour at low tide', 'the lamp in the upper room', 'a ledger bound in green cloth', 'the road that led inland', 'the season of storms', 'a promise made years before', 'the last boat of the autumn', 'the garden behind the wall'];
    const TAIL = ['and said nothing of it to anyone.', 'though the light was already failing.', 'which surprised everybody who knew the family.', 'and for a long while the house was quiet.', 'as the wind came round to the west.', 'before the others had finished their tea.', 'and it was agreed to wait until morning.', 'with the patience of a much older person.'];
    const sentences = (seed, n) => { let s = (seed * 7919 + 17) >>> 0; const pick = (a) => a[((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 16) % a.length]; return Array.from({ length: n }, () => `${pick(SUBJ)} ${pick(VERB)} ${pick(OBJ)}, ${pick(TAIL)}`); };
    const para = (seed, n = 5) => sentences(seed, n).join(' ');
    const wrap = (text, width = 70) => { const out = []; let line = ''; for (const w of text.split(' ')) { if (line && (line + ' ' + w).length > width) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; } if (line) out.push(line); return out.join('\r\n'); };
    const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    // A 2×3 picture, for a cover and for the pages of a "scanned" PDF.
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAFklEQVR4nGNkYPjPwMDAxAAGjP8ZGAAGFAEBRbYpXgAAAABJRU5ErkJggg==', 'base64');

    const txtChapter = (n, seed, first) => `CHAPTER ${n}\r\n\r\n${[first, ...Array.from({ length: 6 }, (_, i) => para(seed + i))].map((p) => wrap(p)).join('\r\n\r\n')}`;
    const TXT = Buffer.from(`THE TIDE TABLES\r\n\r\nby Nora Vance\r\n\r\n\r\n\r\n${txtChapter('I', 100, 'The gulls were up before the boats that morning, and Tomasz counted them twice.')}\r\n\r\n\r\n\r\n${txtChapter('II', 200, 'By noon the café on the quay had run out of bread — a small disaster, soon mended.')}\r\n`, 'utf8');

    const xhtml = (title, body) => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${esc(title)}</title><style>p { color: red; } .LEAKEDSTYLE { x: y }</style></head><body>${body}</body></html>`;
    const ps = (seed, n) => Array.from({ length: n }, (_, i) => `<p>${esc(para(seed + i))}</p>`).join('\n');
    const EPUB = Buffer.from(zipSync({
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
      'OEBPS/content.opf': strToU8('<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:0</dc:identifier><dc:title>The Salt Road</dc:title><dc:creator>Inês Carvalho</dc:creator><dc:language>en-GB</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cov" href="images/cover.png" media-type="image/png" properties="cover-image"/><item id="t" href="text/title.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="t"/><itemref idref="c1"/><itemref idref="c2"/></spine></package>'),
      'OEBPS/nav.xhtml': strToU8(xhtml('Contents', '<nav epub:type="toc"><h1>Contents</h1><ol><li><a href="text/ch1.xhtml">One: The Causeway</a></li><li><a href="text/ch2.xhtml#start">Two: The Salt Pans</a></li></ol></nav>')),
      'OEBPS/images/cover.png': new Uint8Array(PNG),
      'OEBPS/text/title.xhtml': strToU8(xhtml('Title', '<h1>The Salt Road</h1><p>Inês Carvalho</p><p>Copyright notice for this edition.</p>')),
      // A script, a picture with an error handler, a table and a style sheet: none of them is text.
      'OEBPS/text/ch1.xhtml': strToU8(xhtml('One', `<h2>The Causeway</h2><p>At low water the causeway showed itself, <em>grey</em> &amp; glistening, and Mirela walked out on it alone.</p><script>document.title = "EPUBSCRIPTRAN"; window.EPUBSCRIPTRAN = true;</script><p><img src="x.png" alt="EPUBALT" onerror="window.EPUBONERROR = true"/>The pans lay beyond.</p>${ps(300, 8)}<table><tr><td>EPUBTABLE</td></tr></table><blockquote><p>Salt remembers the sea.</p></blockquote>`)),
      'OEBPS/text/ch2.xhtml': strToU8(xhtml('Two', `<div id="start"><h2>Two: The Salt Pans</h2></div><p>The rakers began at five, before the heat.</p>${ps(400, 8)}`)),
    }));
    // An EPUB whose pages are encrypted (copy protection), and one where only a font is scrambled.
    const lockedEpub = (algorithm, uri) => Buffer.from(zipSync({ mimetype: [strToU8('application/epub+zip'), { level: 0 }], 'META-INF/container.xml': strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'), 'META-INF/encryption.xml': strToU8(`<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/><enc:CipherData><enc:CipherReference URI="${uri}"/></enc:CipherData></enc:EncryptedData></encryption>`), 'content.opf': strToU8('<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Locked</dc:title></metadata><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>'), 'c.xhtml': strToU8(xhtml('c', `<h1>Only Chapter</h1>${ps(700, 3)}`)) }));

    const maker = await ada.context.newPage();
    const pdfOf = async (html, options) => { await maker.setContent(html); return maker.pdf(options); };
    // Three chapters over a dozen A5 pages, with the same line at the top of every page and "Page n of m" at the bottom.
    const PDF = await pdfOf(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>The Lamp Room</title><style>@page { size: A5; } body { font: 11pt/1.45 Georgia, serif; margin: 0; } h1 { font-size: 20pt; text-align: center; margin: 30pt 0 18pt; break-before: page; } h1:first-of-type { break-before: auto; } p { margin: 0; text-indent: 1.4em; text-align: justify; hyphens: none; } p.first { text-indent: 0; }</style></head><body>${['Chapter 1. The Stair', 'Chapter 2. The Glass', 'Chapter 3. The Oil'].map((h, c) => `<h1>${h}</h1><p class="first">${c === 0 ? 'Ninety-one steps went up to the lamp, and Osric knew each of them by its sound.' : c === 1 ? 'The glass was cleaned every morning with vinegar and a soft cloth.' : 'Oil came by boat on the first of the month, weather allowing.'}</p>${Array.from({ length: 9 }, (_, i) => `<p>${esc(para(500 + c * 20 + i, 6))}</p>`).join('')}`).join('')}</body></html>`,
      { format: 'A5', displayHeaderFooter: true, margin: { top: '22mm', bottom: '22mm', left: '16mm', right: '16mm' }, headerTemplate: '<div style="font-size:8px;width:100%;text-align:center;">PDFRUNNINGHEAD The Lamp Room</div>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>' });
    // Pages that are only a picture: there is no text in it to find.
    const SCAN = await pdfOf(`<!doctype html><html><head><title></title><style>@page { size: A5; margin: 0 } body { margin: 0 } img { width: 100%; height: 190mm; display: block; break-after: page; }</style></head><body><img src="data:image/png;base64,${PNG.toString('base64')}"><img src="data:image/png;base64,${PNG.toString('base64')}"></body></html>`, { format: 'A5' });
    await maker.close();
    check('the test made a PDF with text and a PDF of pictures', PDF.length > 5000 && PDF.subarray(0, 5).toString() === '%PDF-' && SCAN.subarray(0, 5).toString() === '%PDF-', `${PDF.length} / ${SCAN.length}`);

    const adaTok = await token(ada.email);
    const cy = await signUp('Cy');
    const store = (tok, method, p, body, headers = {}) => fetch(`${API}/storage/v1/${p}`, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), ...headers }, body });
    const objects = (prefix) => Number(psql(`select count(*) from storage.objects where bucket_id='books' and name like '${prefix}%'`));
    const mine = (title) => psql(`select id from user_books where user_id='${ada.id}' and title='${title}'`);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const shelved = () => page.locator('[data-my-books] .lib-shelf [data-book^="upload:"]').count();
    const openDialog = async () => { await page.click('[data-add-book]'); await page.waitForSelector('[data-upload-dialog] [role=dialog]'); };
    const choose = (name, mimeType, buffer) => page.setInputFiles('[data-upload-input]', { name, mimeType, buffer });
    const refused = async (name, mimeType, buffer) => { await choose(name, mimeType, buffer); await page.waitForSelector('[data-upload-error]', { timeout: 30000 }); const said = await page.locator('[data-upload-error]').innerText(); return said; };
    const saveBook = async (expected) => {
      await page.click('[data-upload-save]');
      await page.waitForFunction(() => !document.querySelector('[data-upload-dialog]') || document.querySelector('[data-upload-error]'), null, { timeout: 60000 });
      if (await page.locator('[data-upload-error]').count()) throw new Error('the book was not saved: ' + (await page.locator('[data-upload-error]').innerText()));
      await page.waitForFunction((n) => document.querySelectorAll('[data-my-books] .lib-shelf [data-book^="upload:"]').length === n, expected, { timeout: 30000 });
    };
    const stored = async (id, who = ada) => { const a = await get('/api/library/book?id=' + encodeURIComponent('upload:' + id), who); if (a.status !== 200) return { status: a.status, answer: a }; const t = await fetch(a.json.textUrl); return { status: 200, answer: a, text: t.status === 200 ? await t.json() : null }; };
    const flatOf = (book) => book.chapters.flatMap((c) => [c.title, ...c.blocks.map((b) => b.text)]).join('\n');
    const plain = (book) => Array.isArray(book.chapters) && book.chapters.length > 0 && book.chapters.every((c) => typeof c.title === 'string' && c.blocks.length > 0 && c.blocks.every((b) => ['heading', 'paragraph', 'verse', 'quote'].includes(b.kind) && typeof b.text === 'string' && b.text.length > 0 && b.text.length <= 4000 && Object.keys(b).sort().join() === 'kind,text'));

    // ── the shelf before any book, and the dialog ──
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(B + '/library');
    await page.waitForSelector('[data-my-books]');
    check('"My books" sits after the reading list and before the free shelves', await page.evaluate(() => { const m = document.querySelector('[data-my-books]'), s = document.querySelector('[data-shelf]'), r = document.querySelector('[data-reading-list]'); return !!(m.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING) && (!r || !!(r.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING)); }));
    check('with no books of one’s own there is one calm invitation, not an empty shelf', (await shelved()) === 0 && (await page.locator('[data-my-books] .lib-shelf').count()) === 0 && (await page.locator('[data-my-books] [data-add-book]').count()) === 1 && /private/.test(await page.locator('[data-my-books]').innerText()));
    await openDialog();
    const dialogText = await page.locator('[data-upload-dialog]').innerText();
    check('the dialog asks for books one has the right to use, and says they stay private', /right to use/.test(dialogText) && /private/.test(dialogText) && /read on this device/.test(dialogText), dialogText.replace(/\n+/g, ' / ').slice(0, 300));
    check('the dialog is a dialog, takes the focus, and takes EPUB, PDF and text files', await page.evaluate(() => { const d = document.querySelector('[data-upload-dialog] [role=dialog]'); const i = document.querySelector('[data-upload-input]'); return d.getAttribute('aria-modal') === 'true' && !!document.getElementById(d.getAttribute('aria-labelledby')) && d.contains(document.activeElement) && ['.epub', '.pdf', '.txt', 'application/epub+zip', 'application/pdf', 'text/plain'].every((k) => i.accept.split(',').includes(k)); }));
    for (let i = 0; i < 7; i++) await page.keyboard.press('Tab');
    check('Tab stays inside the dialog', await page.evaluate(() => document.querySelector('[data-upload-dialog] [role=dialog]').contains(document.activeElement)));
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-upload-dialog]', { state: 'detached' });
    check('Escape closes it and gives the focus back to the button', await page.waitForFunction(() => document.activeElement?.hasAttribute('data-add-book'), null, { timeout: 5000 }).then(() => true, () => false));

    // ── what is refused, in plain words ──
    await openDialog();
    let said = await refused('notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', Buffer.from('PK'));
    check('a file that is not a book format is refused plainly', /cannot be added/.test(said) && /EPUB/.test(said), said);
    said = await refused('enormous.txt', 'text/plain', Buffer.alloc(20 * 1024 * 1024 + 1, 0x61));
    check('a file over 20 MB is refused plainly', /larger than 20 MB/.test(said), said);
    said = await refused('scan.pdf', 'application/pdf', SCAN);
    check('a PDF of pictures is refused plainly', /pictures of pages/.test(said) && /no text/.test(said), said);
    said = await refused('locked.epub', 'application/epub+zip', lockedEpub('http://www.w3.org/2001/04/xmlenc#aes128-cbc', 'c.xhtml'));
    check('a copy-protected EPUB is refused plainly', /copy-protected/.test(said), said);
    check('nothing refused was stored', objects(ada.id + '/') === 0 && psql(`select count(*) from user_books`) === '0');
    await choose('fonts.epub', 'application/epub+zip', lockedEpub('http://www.idpf.org/2008/embedding', 'fonts/serif.otf'));
    await page.waitForSelector('[data-upload-confirm]', { timeout: 30000 });
    check('an EPUB whose fonts alone are scrambled is not treated as protected', (await page.inputValue('[data-upload-title]')) === 'Locked');
    await page.click('[data-upload-confirm] button:has-text("Cancel")');
    await page.waitForSelector('[data-upload-dialog]', { state: 'detached' });
    check('cancelling at the last step adds nothing', objects(ada.id + '/') === 0 && (await shelved()) === 0);

    // ── a plain-text file ──
    await openDialog();
    await choose('tide.txt', 'text/plain', TXT);
    await page.waitForSelector('[data-upload-confirm]', { timeout: 30000 });
    check('a text file is read, and its name offered as the title', (await page.inputValue('[data-upload-title]')) === 'tide' && (await page.inputValue('[data-upload-author]')) === '' && /3 chapters found/.test(await page.locator('[data-upload-confirm]').innerText()), await page.locator('[data-upload-confirm]').innerText());
    await page.fill('[data-upload-title]', '');
    check('a book cannot be added without a title', await page.locator('[data-upload-save]').isDisabled());
    await page.fill('[data-upload-title]', 'The Tide Tables');
    await page.fill('[data-upload-author]', 'Nora Vance');
    await page.screenshot({ path: process.env.E2E_OUT + '/24-upload-dialog.png' });
    await saveBook(1);
    const txtId = mine('The Tide Tables');
    check('the book is on "My books" under the title and author that were typed', /^[0-9a-f-]{36}$/.test(txtId) && psql(`select author || '|' || format || '|' || chapters || '|' || coalesce(cover_path, 'none') from user_books where id='${txtId}'`) === 'Nora Vance|txt|3|none' && (await page.locator(`[data-my-books] [data-book="upload:${txtId}"]`).count()) === 1, psql(`select row_to_json(b) from user_books b`));
    check('a book without a picture gets the drawn cloth cover', (await page.locator(`[data-my-books] [data-book="upload:${txtId}"] [data-book-fallback]`).count()) === 1);
    check('only its text was stored, in the person’s own folder', objects(ada.id + '/') === 1 && psql(`select name from storage.objects where bucket_id='books'`) === `${ada.id}/${txtId}/text.json`);
    let own = await stored(txtId);
    check('its text is served only as plain blocks, never cached by others', own.status === 200 && /no-store/.test(own.answer.headers['cache-control']) && /private/.test(own.answer.headers['cache-control']) && own.answer.json.book.source === 'upload' && own.answer.json.book.sourceUrl === '' && plain(own.text), JSON.stringify(own.answer.json).slice(0, 200));
    check('the text file became its chapters, with wrapped lines joined', JSON.stringify(own.text.chapters.map((c) => c.title)) === '["THE TIDE TABLES","CHAPTER I","CHAPTER II"]' && own.text.chapters[1].blocks[0].text === 'The gulls were up before the boats that morning, and Tomasz counted them twice.' && own.text.chapters[2].blocks[0].text.includes('café on the quay') && own.text.chapters[1].blocks.slice(1).every((b) => !/[\r\n]/.test(b.text) && b.text.length > 200), JSON.stringify(own.text.chapters.map((c) => [c.title, c.blocks.length])));

    // ── an EPUB ──
    await openDialog();
    await choose('salt-road.epub', 'application/epub+zip', EPUB);
    await page.waitForSelector('[data-upload-confirm]', { timeout: 30000 });
    check('an EPUB names itself: title and author are filled in', (await page.inputValue('[data-upload-title]')) === 'The Salt Road' && (await page.inputValue('[data-upload-author]')) === 'Inês Carvalho');
    check('nothing in the EPUB ran or loaded in the page', await page.evaluate(() => !window.EPUBSCRIPTRAN && !window.EPUBONERROR && document.title !== 'EPUBSCRIPTRAN'));
    check('its own cover is shown before adding', await page.waitForFunction(() => { const i = document.querySelector('[data-upload-confirm] [data-book-cover] img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 }).then(() => true, () => false));
    await saveBook(2);
    const epubId = mine('The Salt Road');
    check('the EPUB is stored as text and a cover picture', psql(`select author || '|' || language || '|' || format || '|' || chapters from user_books where id='${epubId}'`) === 'Inês Carvalho|en|epub|3' && psql(`select string_agg(name, ',' order by name) from storage.objects where bucket_id='books' and name like '${ada.id}/${epubId}/%'`) === `${ada.id}/${epubId}/cover.jpg,${ada.id}/${epubId}/text.json`, psql(`select row_to_json(b) from user_books b where id='${epubId}'`));
    own = await stored(epubId);
    let ownText = flatOf(own.text);
    check('the EPUB’s chapters are named by its table of contents', plain(own.text) && JSON.stringify(own.text.chapters.map((c) => c.title)) === '["The Salt Road","One: The Causeway","Two: The Salt Pans"]', JSON.stringify(own.text.chapters.map((c) => c.title)));
    check('its text is the book’s text', ownText.includes('At low water the causeway showed itself, grey & glistening, and Mirela walked out on it alone.') && ownText.includes('The rakers began at five, before the heat.') && own.text.chapters[1].blocks.some((b) => b.kind === 'quote' && b.text === 'Salt remembers the sea.'));
    check('no script, picture, table, style or markup came with it', !/EPUBSCRIPTRAN|EPUBALT|EPUBTABLE|LEAKEDSTYLE|onerror|document\.title|[<>]|&amp;/.test(ownText), (ownText.match(/.{0,40}(EPUB[A-Z]+|[<>]).{0,40}/) || [''])[0]);
    check('a chapter’s title is not printed twice', !own.text.chapters[2].blocks.some((b) => /Salt Pans/.test(b.text)) && !own.text.chapters[1].blocks.some((b) => b.kind === 'heading'));
    check('the cover on the shelf is the book’s own picture, from the private folder', await page.waitForFunction((id) => { const i = document.querySelector(`[data-my-books] [data-book="upload:${id}"] img`); return i && i.complete && i.naturalWidth > 0 && /\/storage\/v1\/object\/sign\/books\//.test(i.src); }, epubId, { timeout: 15000 }).then(() => true, () => false));

    // ── a PDF ──
    await openDialog();
    const progress = page.waitForSelector('[data-upload-progress] [aria-live=polite]', { state: 'attached', timeout: 20000 }).then(() => true, () => false);
    const workers = []; const sawWorker = (w) => workers.push(w.url()); page.on('worker', sawWorker);
    await choose('lamp-room.pdf', 'application/pdf', PDF);
    check('while a file is read the dialog says so, for screen readers too', await progress);
    await page.waitForSelector('[data-upload-confirm]', { timeout: 60000 });
    check('a PDF with text is read; its title comes from the PDF', (await page.inputValue('[data-upload-title]')) === 'The Lamp Room' && /3 chapters found/.test(await page.locator('[data-upload-confirm]').innerText()), await page.locator('[data-upload-confirm]').innerText());
    check('the PDF was read off the page’s own thread, by the reader the site serves itself', workers.some((u) => u === B + '/pdfjs/pdf.worker.min.mjs'), workers.join(' '));
    page.off('worker', sawWorker);
    await saveBook(3);
    const pdfId = mine('The Lamp Room');
    own = await stored(pdfId);
    ownText = flatOf(own.text);
    check('the PDF’s chapters are found from its headings', plain(own.text) && JSON.stringify(own.text.chapters.map((c) => c.title)) === '["Chapter 1. The Stair","Chapter 2. The Glass","Chapter 3. The Oil"]', JSON.stringify(own.text.chapters.map((c) => c.title)));
    check('its lines are joined back into the ten paragraphs of each chapter', own.text.chapters.every((c) => c.blocks.length === 10 && c.blocks.every((b) => b.kind === 'paragraph')) && own.text.chapters[0].blocks[0].text === 'Ninety-one steps went up to the lamp, and Osric knew each of them by its sound.' && own.text.chapters[0].blocks[1].text === para(500, 6), JSON.stringify(own.text.chapters.map((c) => c.blocks.length)) + ' ' + own.text.chapters[0].blocks[1].text.slice(0, 120));
    check('the line at the top of every page and the page numbers are not in the book', !/PDFRUNNINGHEAD|Page \d+ of \d+/.test(ownText) && !own.text.chapters.some((c) => c.blocks.some((b) => /^\d+$/.test(b.text))), (ownText.match(/.{0,30}(PDFRUNNINGHEAD|Page \d+ of).{0,30}/) || [''])[0]);
    check('the PDF’s first page became its cover', psql(`select cover_path from user_books where id='${pdfId}'`) === `${ada.id}/${pdfId}/cover.jpg` && objects(`${ada.id}/${pdfId}/`) === 2);
    await page.waitForFunction(() => [...document.querySelectorAll('[data-my-books] .lib-shelf img')].every((i) => i.complete));
    check('"My books" is a shelf like the others: covers standing on a board', (await shelved()) === 3 && (await page.locator('[data-my-books] .lib-shelf-board').count()) === 1 && (await page.locator('[data-my-books] .lib-shelf [data-book] [data-book-cover]').count()) === 3 && (await page.locator('[data-my-books] [data-book-remove]').count()) === 0);
    check('the page with three books of one’s own is no wider than the screen', (await overflow()) <= 0);
    await page.locator('[data-my-books]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.E2E_OUT + '/24-my-books.png' });

    // ── PDFs in columns, and CJK ──
    // Two more PDFs go through the same dialog, are read back as stored, and are removed again before
    // this block ends: the shelf, the database and the bucket are left as they were, with three books.
    {
      // Three chapters over several A4 pages in two columns: each heading runs across both columns, and
      // every page has the same line at its top and "Page n of m" at its foot.
      const heads = ['Chapter 1. The Quay', 'Chapter 2. The Ferry', 'Chapter 3. The Customs House'];
      const firsts = heads.map((_, c) => `Opening line of part ${c + 1}, set flush with the margin.`);
      const inColumns = heads.map((_, c) => Array.from({ length: 14 }, (_, i) => para(900 + c * 40 + i, 4 + (i % 3))));
      const press = await ada.context.newPage();
      await press.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>The Harbour Papers</title><style>@page { size: A4; } body { font: 10pt/1.4 Georgia, serif; margin: 0; } h1 { font-size: 22pt; text-align: center; margin: 0 0 14pt; } h2 { font-size: 15pt; text-align: center; margin: 14pt 0 10pt; column-span: all; } .c { column-count: 2; column-gap: 18pt; } p { margin: 0; text-indent: 1.2em; text-align: justify; hyphens: none; } p.first { text-indent: 0; }</style></head><body><h1>The Harbour Papers</h1><div class="c">${heads.map((h, c) => `<h2>${h}</h2><p class="first">${firsts[c]}</p>${inColumns[c].map((p) => `<p>${esc(p)}</p>`).join('')}`).join('')}</div></body></html>`);
      const COLUMNS = await press.pdf({ format: 'A4', displayHeaderFooter: true, margin: { top: '22mm', bottom: '22mm', left: '16mm', right: '16mm' }, headerTemplate: '<div style="font-size:8px;width:100%;text-align:center;">PDFRUNNINGHEAD The Harbour Papers</div>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>' });
      await press.close();
      check('the test made a PDF of several pages in two columns', COLUMNS.subarray(0, 5).toString() === '%PDF-' && (COLUMNS.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length >= 3, String(COLUMNS.length));
      // A PDF written out by hand, as many Chinese PDFs are made: its font is only named (STSong-Light) and
      // its characters are given in a standard table (UniGB-UCS2-H) that the file does not carry. The
      // reader has to fetch that table from /pdfjs/cmaps to know which characters they are.
      const CHINESE = ['灯塔在海边的山上，每天晚上都亮着。', '守灯的人是一位老船长，他不爱说话。', '春天的时候，渔船一早就出海了。', '孩子们在码头上等着父亲回来。', '海面很安静，只有海鸥在叫。', '这本书讲的就是他们的故事！'];
      const TABLED = (() => {
        const hex = (t) => [...t].map((ch) => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('').toUpperCase();
        const stream = 'BT\n/F1 14 Tf\n' + CHINESE.map((l, i) => `1 0 0 1 50 ${520 - i * 24} Tm <${hex(l)}> Tj`).join('\n') + '\nET';
        const parts = [
          '<< /Type /Catalog /Pages 2 0 R >>',
          '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
          '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
          `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
          '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [6 0 R] >>',
          '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor 7 0 R /DW 1000 >>',
          '<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [-25 -254 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 880 /StemV 93 >>',
        ];
        let out = '%PDF-1.4\n';
        const at = [];
        parts.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
        const xref = out.length;
        out += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n` + at.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
        return Buffer.from(out, 'latin1');
      })();

      await openDialog();
      await choose('harbour-papers.pdf', 'application/pdf', COLUMNS);
      await page.waitForSelector('[data-upload-confirm]', { timeout: 60000 });
      check('a PDF set in two columns is read; its headings across both columns are its chapters', (await page.inputValue('[data-upload-title]')) === 'The Harbour Papers' && /3 chapters found/.test(await page.locator('[data-upload-confirm]').innerText()), await page.locator('[data-upload-confirm]').innerText());
      await saveBook(4);
      const columnsId = mine('The Harbour Papers');
      const columns = await stored(columnsId);
      const wanted = heads.map((h, c) => ({ title: h, blocks: [firsts[c], ...inColumns[c]] }));
      const came = columns.text ? columns.text.chapters.map((c) => ({ title: c.title, blocks: c.blocks.map((b) => b.text) })) : null;
      const strayed = () => { if (!came) return 'not stored'; for (let c = 0; c < wanted.length; c++) for (let i = 0; i < wanted[c].blocks.length; i++) if (!came[c] || came[c].blocks[i] !== wanted[c].blocks[i]) return `chapter ${c + 1}, paragraph ${i + 1}: ${String(came[c] && came[c].blocks[i]).slice(0, 160)}`; return JSON.stringify(came.map((c) => [c.title, c.blocks.length])); };
      check('its columns are read one after the other: every paragraph whole, and in the order it is read', !!came && plain(columns.text) && JSON.stringify(came) === JSON.stringify(wanted), strayed());
      check('the line at the top of every page and the page numbers are not in it', !!came && !/PDFRUNNINGHEAD|Page \d+ of \d+/.test(flatOf(columns.text)));

      await openDialog();
      await choose('Lighthouse.pdf', 'application/pdf', TABLED);
      const read = await page.waitForSelector('[data-upload-confirm]', { timeout: 60000 }).then(() => true, () => false);
      check('a Chinese PDF whose characters are in a standard table is read as text, not taken for pictures of pages', read && (await page.inputValue('[data-upload-title]')) === 'Lighthouse', read ? '' : await page.locator('[data-upload-dialog]').innerText());
      let tabledId = '';
      if (read) {
        await saveBook(5);
        tabledId = mine('Lighthouse');
        const tabled = await stored(tabledId);
        const chinese = tabled.text ? tabled.text.chapters.flatMap((c) => c.blocks.map((b) => b.text)).join('') : '';
        check('its characters come out as they are written, with no spaces put between them', CHINESE.every((l) => chinese.includes(l)) && !/\s/.test(chinese), chinese.slice(0, 200));
      } else {
        check('its characters come out as they are written, with no spaces put between them', false, 'the file was not read');
        await page.keyboard.press('Escape');
        await page.waitForSelector('[data-upload-dialog]', { state: 'detached' });
      }

      // Off the shelf again, the way anyone removes a book.
      await page.click('[data-books-manage]');
      for (const id of [columnsId, tabledId].filter(Boolean)) {
        await page.click(`[data-book-row="upload:${id}"] [data-book-remove]`);
        await page.click(`[data-book-row="upload:${id}"] [data-book-remove-confirm]`);
        await page.waitForSelector(`[data-my-books] [data-book="upload:${id}"]`, { state: 'detached', timeout: 30000 });
      }
      if (await page.locator('[data-books-list]').count()) await page.click('[data-books-manage]');
      await page.waitForFunction(() => document.querySelectorAll('[data-my-books] .lib-shelf [data-book^="upload:"]').length === 3 && !document.querySelector('[data-books-list]'), null, { timeout: 30000 }).catch(() => undefined);
      check('both are removed again, and the shelf is as it was', (await shelved()) === 3 && psql(`select count(*) from user_books where user_id='${ada.id}'`) === '3' && objects(ada.id + '/') === 5 && (await page.locator('[data-books-list]').count()) === 0, `${psql(`select count(*) from user_books where user_id='${ada.id}'`)} books, ${objects(ada.id + '/')} objects`);
      await page.locator('[data-my-books]').scrollIntoViewIfNeeded();
    }

    // ── reading one's own book: the same fall, the same reader, the place kept ──
    const reader = {
      open: () => page.waitForSelector('[data-reader][data-phase=open]', { timeout: 30000 }),
      settle: () => page.waitForSelector('[data-reader]:not([data-turning])'),
      where: () => page.evaluate(() => { const f = document.querySelector('[data-page=left], [data-page=single]'); return `${document.querySelector('[data-reader]').getAttribute('data-chapter')}:${f ? f.getAttribute('data-page-number') : '-'}`; }),
      text: () => page.evaluate(() => [...document.querySelectorAll('[data-page] .lib-body')].map((b) => b.innerText).join(' ').replace(/\s+/g, ' ').trim()),
    };
    await page.locator(`[data-my-books] [data-book="upload:${pdfId}"]`).click();
    check('one’s own book falls off the shelf like any other', await page.waitForSelector('[data-falling]', { state: 'attached', timeout: 1500 }).then(() => true, () => false));
    await page.waitForURL('**/library/read/**', { timeout: 30000 });
    await reader.open();
    check('and opens in the same reader, at its own address', page.url().endsWith('/library/read/' + encodeURIComponent('upload:' + pdfId)) && (await page.locator('[data-page=left]').count()) === 1 && (await page.locator('[data-page=right]').count()) === 1, page.url());
    let onPage = await reader.text();
    check('the words on the page are the words of the file', onPage.includes('Ninety-one steps went up to the lamp, and Osric knew each of them by its sound.') && onPage.includes(para(500, 6).slice(0, 80)) && !/PDFRUNNINGHEAD|[<>]/.test(onPage), onPage.slice(0, 200));
    check('a book of one’s own is not credited to a library', (await page.locator('[data-reader-source]').count()) === 0 && !/From (Project Gutenberg|Internet Archive|Open Library|Wikisource|upload)/.test(await page.locator('[data-reader]').innerText()));
    await page.click('[data-reader-next]'); await reader.settle();
    await page.click('[data-reader-next]'); await reader.settle();
    const leftAt = await reader.where();
    const leftText = (await reader.text()).slice(0, 60);
    await page.waitForTimeout(2600);
    check('the place in one’s own book is saved to the account, with no picture address', psql(`select source || '|' || (cover is null) || '|' || title from reading_positions where user_id='${ada.id}' and book_id='upload:${pdfId}'`) === 'upload|true|The Lamp Room', psql(`select row_to_json(r) from reading_positions r where book_id like 'upload:%'`));
    await page.reload();
    await reader.open();
    check('after a reload it opens where it was left', (await reader.where()) === leftAt && leftAt !== '0:1' && (await reader.text()).slice(0, 60) === leftText, `${leftAt} -> ${await reader.where()}`);
    await page.goto(B + '/library/read/' + encodeURIComponent('upload:' + epubId));
    await reader.open();
    onPage = await reader.text();
    check('the EPUB reads in the reader too, as text only', onPage.includes('Inês Carvalho') && !/[<>]/.test(onPage) && (await page.evaluate(() => !window.EPUBSCRIPTRAN && !window.EPUBONERROR && document.querySelectorAll('[data-reader] script, [data-reader] img[onerror], [data-reader] table').length === 0)), onPage.slice(0, 160));
    await page.goto(B + '/library');
    await page.waitForSelector('[data-my-books] .lib-shelf');
    check('one’s own book being read is under "Continue reading"', (await page.locator(`[data-reading="upload:${pdfId}"]`).count()) === 1 && /The Lamp Room/.test(await page.locator(`[data-reading="upload:${pdfId}"]`).innerText()));
    check('reading one’s own book earned nothing and told nobody', psql(`select xp from profiles where id='${ada.id}'`) === xpBefore && psql(`select (select count(*) from notifications where title ilike '%lamp room%' or body ilike '%lamp room%' or title ilike '%salt road%' or body ilike '%salt road%') + (select count(*) from admin_actions)`) === '0');

    // ── private: nobody else, signed in or not ──
    const theirs = `${ada.id}/${epubId}/text.json`;
    let other = await get('/api/library/book?id=' + encodeURIComponent('upload:' + epubId), cy);
    check('someone else asking for the book gets "not found"', other.status === 404 && typeof other.json?.error === 'string' && !other.json.textUrl && !other.json.chapters, `${other.status} ${JSON.stringify(other.json)}`);
    check('an id that is not a book’s gets "not found" too', (await get('/api/library/book?id=' + encodeURIComponent('upload:00000000-0000-4000-8000-000000000000'))).status === 404 && (await get('/api/library/book?id=' + encodeURIComponent('upload:../../etc/passwd'))).status === 404);
    let x = await rest(cy.tok, 'GET', `user_books?select=id,title`);
    check('someone else cannot see the row', x.status === 200 && x.text === '[]', x.text);
    x = await rest(adaTok, 'GET', `user_books?select=id`);
    check('its owner can', x.status === 200 && JSON.parse(x.text).length === 3, x.text);
    let s2 = await store(cy.tok, 'GET', `object/books/${theirs}`);
    let s3 = await store(cy.tok, 'POST', `object/sign/books/${theirs}`, JSON.stringify({ expiresIn: 60 }), { 'Content-Type': 'application/json' });
    let s4 = await store(cy.tok, 'POST', `object/sign/books`, JSON.stringify({ expiresIn: 60, paths: [theirs] }), { 'Content-Type': 'application/json' });
    const s4json = await s4.json().catch(() => null);
    check('someone else cannot fetch the stored text, nor get an address for it', s2.status >= 400 && s3.status >= 400 && !(await s3.text()).includes('token=') && Array.isArray(s4json) && !s4json[0].signedURL, `${s2.status} ${s3.status} ${JSON.stringify(s4json)}`);
    s2 = await store(adaTok, 'GET', `object/books/${theirs}`);
    check('its owner can', s2.status === 200 && Array.isArray((await s2.json()).chapters));
    s2 = await store(cy.tok, 'POST', `object/books/${ada.id}/${epubId}/planted.json`, '{"v":1}', { 'Content-Type': 'application/json' });
    s3 = await store(cy.tok, 'POST', `object/books/${theirs}`, '{"v":1,"chapters":[]}', { 'Content-Type': 'application/json', 'x-upsert': 'true' });
    s4 = await store(cy.tok, 'DELETE', `object/books`, JSON.stringify({ prefixes: [theirs] }), { 'Content-Type': 'application/json' });
    check('someone else cannot add to, replace or delete what is in that folder', s2.status >= 400 && s3.status >= 400 && objects(`${ada.id}/${epubId}/`) === 2 && Array.isArray((await (await store(adaTok, 'GET', `object/books/${theirs}`)).json()).chapters), `${s2.status} ${s3.status} ${s4.status}`);
    x = await rpc(cy.tok, 'save_reading_position', { p_book: 'upload:' + epubId, p_title: 'The Salt Road', p_author: null, p_cover: null, p_source: 'upload', p_chapter: 0, p_offset: 0, p_percent: 1 });
    check('someone else cannot save a place in it', x.status === 400 && /not a book from the library/.test(x.text) && psql(`select count(*) from reading_positions where user_id='${cy.id}'`) === '0', x.text);
    x = await rpc(cy.tok, 'save_reading_position', { p_book: 'upload:not-a-uuid', p_title: 'X', p_author: null, p_cover: null, p_source: 'upload', p_chapter: 0, p_offset: 0, p_percent: 1 });
    check('nor in something that is not a book id', x.status === 400 && /not a book from the library/.test(x.text), x.text);
    x = await rpc(cy.tok, 'remove_user_book', { p_id: epubId });
    check('nor remove it', psql(`select count(*) from user_books where id='${epubId}'`) === '1', x.text);
    const fresh = () => require('crypto').randomUUID();
    let nid = fresh();
    x = await rpc(cy.tok, 'add_user_book', { p_id: nid, p_title: 'Mine now', p_author: null, p_language: null, p_format: 'epub', p_chapters: 3, p_length: 100, p_text_path: theirs, p_cover_path: null });
    check('nor claim its files as a book of their own', x.status === 400 && psql(`select count(*) from user_books where user_id='${cy.id}'`) === '0', x.text);
    x = await rpc(cy.tok, 'add_user_book', { p_id: nid, p_title: 'No text', p_author: null, p_language: null, p_format: 'txt', p_chapters: 1, p_length: 10, p_text_path: `${cy.id}/${nid}/text.json`, p_cover_path: null });
    check('a book whose text never arrived is not recorded', x.status === 400 && /did not arrive/.test(x.text) && psql(`select count(*) from user_books where user_id='${cy.id}'`) === '0', x.text);
    x = await rest(adaTok, 'POST', 'user_books', { user_id: ada.id, title: 'Direct', format: 'txt', chapters: 1, length: 1, text_path: 'x' });
    const y = await rest(adaTok, 'PATCH', `user_books?id=eq.${epubId}`, { title: 'Renamed directly' });
    const z = await rest(adaTok, 'DELETE', `user_books?id=eq.${epubId}`);
    check('rows cannot be written directly, only through the functions', x.status >= 400 && y.status >= 400 && z.status >= 400 && psql(`select title from user_books where id='${epubId}'`) === 'The Salt Road', `${x.status} ${y.status} ${z.status}`);
    x = await rest(null, 'GET', 'user_books?select=id');
    const anonAdd = await rpc(null, 'add_user_book', { p_id: fresh(), p_title: 'Anon', p_author: null, p_language: null, p_format: 'txt', p_chapters: 1, p_length: 10, p_text_path: 'a/b/text.json', p_cover_path: null });
    const anonRemove = await rpc(null, 'remove_user_book', { p_id: epubId });
    check('a visitor who is not signed in can read no row and call neither function', x.status >= 400 && anonAdd.status >= 400 && anonRemove.status >= 400 && psql(`select count(*) from user_books`) === '3', `${x.status} ${anonAdd.status} ${anonRemove.status}`);
    s2 = await store(null, 'GET', `object/books/${theirs}`);
    s3 = await store(null, 'POST', `object/sign/books/${theirs}`, JSON.stringify({ expiresIn: 60 }), { 'Content-Type': 'application/json' });
    s4 = await store(null, 'POST', `object/books/${ada.id}/anon.json`, '{}', { 'Content-Type': 'application/json' });
    check('nor read, sign or write anything in the bucket', s2.status >= 400 && s3.status >= 400 && s4.status >= 400 && (await fetch(`${API}/storage/v1/object/public/books/${theirs}`)).status >= 400, `${s2.status} ${s3.status} ${s4.status}`);
    check('the bucket takes only text as JSON and pictures, up to its size', (await store(adaTok, 'POST', `object/books/${ada.id}/${fresh()}/text.json`, '<html></html>', { 'Content-Type': 'text/html' })).status >= 400 && objects(ada.id + '/') === 5);

    // ── fifty books, and no more ──
    psql(`insert into user_books (id, user_id, title, format, chapters, length, text_path) select g.id, '${cy.id}', 'Book ' || g.n, 'txt', 1, 10, '${cy.id}/' || g.id || '/text.json' from (select gen_random_uuid() as id, n from generate_series(1, 50) n) g`);
    nid = fresh();
    s2 = await store(cy.tok, 'POST', `object/books/${cy.id}/${nid}/text.json`, JSON.stringify({ v: 1, chapters: [{ title: 'One', blocks: [{ kind: 'paragraph', text: 'Only a line.' }] }] }), { 'Content-Type': 'application/json' });
    x = await rpc(cy.tok, 'add_user_book', { p_id: nid, p_title: 'Fifty-first', p_author: null, p_language: null, p_format: 'txt', p_chapters: 1, p_length: 12, p_text_path: `${cy.id}/${nid}/text.json`, p_cover_path: null });
    check('the fifty-first book is refused with a plain sentence', s2.status === 200 && x.status === 400 && /already have 50 books/.test(x.text) && psql(`select count(*) from user_books where user_id='${cy.id}'`) === '50', `${s2.status} ${x.text}`);
    await cy.page.goto(B + '/library');
    await cy.page.waitForSelector('[data-my-books] .lib-shelf');
    await cy.page.click('[data-add-book]');
    await cy.page.waitForSelector('[data-upload-dialog] [role=dialog]');
    check('with fifty books the dialog says so instead of asking for a file', /already have 50 books/.test(await cy.page.locator('[data-upload-dialog]').innerText()) && (await cy.page.locator('[data-upload-input]').isDisabled()));
    await cy.page.keyboard.press('Escape');
    psql(`delete from user_books where user_id='${cy.id}'`);
    x = await rpc(cy.tok, 'add_user_book', { p_id: nid, p_title: '  A Book of One Line  ', p_author: '', p_language: 'EN', p_format: 'txt', p_chapters: 1, p_length: 12, p_text_path: `${cy.id}/${nid}/text.json`, p_cover_path: `${cy.id}/${nid}/cover.jpg` });
    check('with room on the shelf the same book is recorded, tidied', x.status < 300 && psql(`select title || '|' || coalesce(author, 'none') || '|' || language || '|' || coalesce(cover_path, 'none') from user_books where id='${nid}'`) === 'A Book of One Line|none|en|none', x.text + psql(`select row_to_json(b) from user_books b where id='${nid}'`));
    x = await rpc(cy.tok, 'add_user_book', { p_id: nid, p_title: 'Again', p_author: null, p_language: null, p_format: 'txt', p_chapters: 1, p_length: 12, p_text_path: `${cy.id}/${nid}/text.json`, p_cover_path: null });
    check('the same book cannot be recorded twice', x.status === 400 && /already on your shelf/.test(x.text), x.text);
    x = await rpc(cy.tok, 'save_reading_position', { p_book: 'upload:' + nid, p_title: 'A Book of One Line', p_author: null, p_cover: 'https://example.com/c.jpg', p_source: 'upload', p_chapter: 0, p_offset: 0, p_percent: 50 });
    check('its owner can save a place in it', x.status < 300 && psql(`select source || '|' || (cover is null) from reading_positions where user_id='${cy.id}'`) === 'upload|true', x.text);

    // ── a phone ──
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(B + '/library');
    await page.waitForSelector('[data-my-books] .lib-shelf');
    check('at 390px "My books" is no wider than the screen', (await overflow()) <= 0, String(await overflow()));
    await openDialog();
    const box = await page.locator('[data-upload-dialog] [role=dialog]').boundingBox();
    check('at 390px the dialog fits the screen, with controls large enough to press', (await overflow()) <= 0 && box.x >= 0 && box.x + box.width <= 390 + 0.5 && box.y >= 0 && box.y + box.height <= 844 + 0.5 && (await page.locator('[data-upload-dialog] button:visible').evaluateAll((els) => els.every((e) => e.getBoundingClientRect().height >= 44))), JSON.stringify(box));
    await choose('tide-again.txt', 'text/plain', TXT);
    await page.waitForSelector('[data-upload-confirm]', { timeout: 30000 });
    const box2 = await page.locator('[data-upload-dialog] [role=dialog]').boundingBox();
    check('and so does its last step', (await overflow()) <= 0 && box2.x + box2.width <= 390 + 0.5 && box2.y >= 0 && (await page.locator('[data-upload-title]').evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= 390; })), JSON.stringify(box2));
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-upload-dialog]', { state: 'detached' });
    await page.setViewportSize({ width: 1280, height: 900 });

    // ── removing a book ──
    await page.goto(B + '/library');
    await page.waitForSelector('[data-my-books] .lib-shelf');
    await page.click('[data-books-manage]');
    check('removing is offered in a list, one book at a time, not on the covers', (await page.locator('[data-books-list] [data-book-remove]').count()) === 3 && (await page.locator('[data-my-books] .lib-shelf [data-book-remove]').count()) === 0);
    // ── correcting a title and author ──
    await page.click(`[data-book-row="upload:${txtId}"] [data-book-edit]`);
    const before = psql(`select title from user_books where id='${txtId}'`);
    check('editing starts from the current title and author', (await page.inputValue('[data-book-edit-title]')) === before);
    await page.fill('[data-book-edit-title]', '');
    check('a book cannot be left without a title', await page.locator('[data-book-edit-save]').isDisabled());
    await page.fill('[data-book-edit-title]', 'Tide Tables, Corrected');
    await page.fill('[data-book-edit-author]', 'N. Vance');
    await page.click('[data-book-edit-save]');
    await page.waitForSelector('[data-book-edit-form]', { state: 'detached', timeout: 15000 });
    await page.waitForFunction((id) => /Tide Tables, Corrected/.test(document.querySelector(`[data-book-row="upload:${id}"]`)?.textContent || ''), txtId, { timeout: 15000 }).catch(() => undefined);
    check('the new title and author are saved, on the shelf list and on the saved place', psql(`select title || '|' || author from user_books where id='${txtId}'`) === 'Tide Tables, Corrected|N. Vance' && /Tide Tables, Corrected/.test(await page.locator(`[data-book-row="upload:${txtId}"]`).innerText()) && ['', 'Tide Tables, Corrected|N. Vance'].includes(psql(`select title || '|' || author from reading_positions where book_id='upload:${txtId}'`)), psql(`select title from reading_positions where book_id like 'upload:%'`));
    {
      const other = await rpc(cy.tok, 'update_user_book', { p_id: txtId, p_title: 'Taken', p_author: null });
      const nobody = await rpc(null, 'update_user_book', { p_id: txtId, p_title: 'Taken', p_author: null });
      check('nobody else can rename it', other.status >= 400 && nobody.status >= 400 && psql(`select title from user_books where id='${txtId}'`) === 'Tide Tables, Corrected', other.status + ' ' + nobody.status);
    }
    await page.click(`[data-book-row="upload:${pdfId}"] [data-book-remove]`);
    check('it asks before removing', (await page.locator(`[data-book-row="upload:${pdfId}"] [data-book-remove-confirm]`).count()) === 1 && psql(`select count(*) from user_books where id='${pdfId}'`) === '1');
    await page.click(`[data-book-row="upload:${pdfId}"] [data-book-remove-confirm]`);
    await page.waitForSelector(`[data-my-books] [data-book="upload:${pdfId}"]`, { state: 'detached', timeout: 30000 });
    check('removing a book deletes it, the place in it, and its stored text and cover', psql(`select count(*) from user_books where id='${pdfId}'`) === '0' && psql(`select count(*) from reading_positions where book_id='upload:${pdfId}'`) === '0' && objects(`${ada.id}/${pdfId}/`) === 0 && objects(ada.id + '/') === 3, `${objects(ada.id + '/')} objects left`);
    check('the other books and places are untouched', (await shelved()) === 2 && psql(`select count(*) from reading_positions where user_id='${ada.id}' and source <> 'upload'`) !== '0' && (await page.locator(`[data-reading="upload:${pdfId}"]`).count()) === 0);
    check('a removed book can no longer be read', (await stored(pdfId)).status === 404);

    // ── deleting the account takes the files with it ──
    check('before the account is deleted its files are there', objects(cy.id + '/') === 1 && psql(`select count(*) from user_books where user_id='${cy.id}'`) === '1');
    await cy.page.goto(B + '/profile#delete'); await cy.page.waitForSelector('#delete');
    await cy.page.click('button:has-text("Delete my account")'); await cy.page.fill('#delete-confirm', 'DELETE');
    await cy.page.click('button:has-text("Delete everything")');
    await cy.page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 30000 });
    check('deleting an account leaves no book, no place and no stored file of theirs', psql(`select count(*) from auth.users where id='${cy.id}'`) === '0' && psql(`select count(*) from user_books where user_id='${cy.id}'`) === '0' && psql(`select count(*) from reading_positions where user_id='${cy.id}'`) === '0' && objects(cy.id + '/') === 0, `${objects(cy.id + '/')} objects left`);
    check('and nobody else’s', objects(ada.id + '/') === 3 && psql(`select count(*) from user_books where user_id='${ada.id}'`) === '2');
    await cy.context.close();

    check('the database file can be run again with books on the shelf', (() => { try { psql(MIGRATION); return psql(`select count(*) from user_books where user_id='${ada.id}'`) === '2' && psql(`select count(*) from migration_files where file='20270106000001_book_uploads.sql'`) === '1' && psql(`select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname like '%book files'`) === '4'; } catch (e) { return false; } })());
    x = await rpc(adaTok, 'save_reading_position', { p_book: 'upload:' + epubId, p_title: 'The Salt Road', p_author: 'Inês Carvalho', p_cover: null, p_source: 'upload', p_chapter: 1, p_offset: 0, p_percent: 40 });
    check('and a place can still be saved afterwards', x.status < 300 && psql(`select chapter from reading_positions where user_id='${ada.id}' and book_id='upload:${epubId}'`) === '1', x.text);
  }

  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 4).join(' ')); process.exit(1); });
