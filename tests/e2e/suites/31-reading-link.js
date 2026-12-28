// Books for a reading challenge. On a running challenge measured in books or chapters, a person
// chooses books from the library; reading a chosen book then counts on the challenge. What
// counts is what was read after the book was chosen, once. Nothing here gives XP.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && x !== undefined && x !== null ? ' :: ' + String(x).slice(0, 500) : '')); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { let v = false; try { v = await fn(); } catch {} if (v) return v; if (Date.now() > end) return false; await sleep(250); } };
const first = (e) => String((e && e.message) || e).split('\n')[0];
const part = async (name, fn) => { try { await fn(); } catch (e) { check(name + ': every step ran', false, first(e)); } };
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, p, body) => { const r = await fetch(`${API}/rest/v1/${p}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, text, json }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const stamp = String(Date.now()).slice(-7);

const PRIDE = { p_book: 'gutenberg:1342', p_title: 'Pride and Prejudice', p_author: 'Jane Austen', p_cover: null, p_source: 'gutenberg' };
const MEDIT = { p_book: 'gutenberg:2680', p_title: 'Meditations', p_author: 'Marcus Aurelius', p_cover: null, p_source: 'gutenberg' };
const WALDEN = { p_book: 'gutenberg:205', p_title: 'Walden', p_author: 'Henry David Thoreau', p_cover: null, p_source: 'gutenberg' };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const person = async (tag, name, locale = 'en-US') => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    const email = `${tag}31${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding', { timeout: 60000 });
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', locale='${locale.slice(0, 2)}' where id='${id}'`);
    return { ctx, page, email, id, name, tok: await token(email) };
  };
  // A running challenge, as rows.
  const challenge = (who, title, pillar, target, unit, tag = 'book') => psql(`with ch as (insert into challenges (creator_id,title,pillars,difficulty,target_value,unit,duration_days,tag) values ('${who.id}','${title}','{${pillar}}',2,${target},'${unit}',30,'${tag}') returning id) insert into user_challenges (user_id, challenge_id, status, start_date, deadline) select '${who.id}', id, 'active', current_date, current_date + 30 from ch returning id`).split('\n')[0];
  const progress = (uc) => psql(`select progress::int || ' ' || (select count(*) from progress_logs where user_challenge_id='${uc}' and source='library') from user_challenges where id='${uc}'`);
  const read = (who, book, chapter, percent, finished = false) => rpc(who.tok, 'save_reading_position', { ...book, p_chapter: chapter, p_offset: 0, p_percent: percent, p_finished: finished });
  const choose = (who, uc, book) => rpc(who.tok, 'choose_challenge_book', { p_user_challenge_id: uc, ...book });
  const xp = (id) => psql(`select xp || '/' || (select count(*) from xp_events where user_id='${id}') from profiles where id='${id}'`);

  const ana = await person('ana', 'Ana');
  const eve = await person('eve', 'Eve');
  const p = ana.page;
  const xpBefore = xp(ana.id);
  const BOOKS = challenge(ana, 'Read 3 books this month', 'mind', 3, 'books');
  const CHAPTERS = challenge(ana, 'Read 20 chapters', 'spirit', 20, 'chapters');
  const PAGES = challenge(ana, 'Read 200 pages', 'mind', 200, 'pages');
  const RUN = challenge(ana, 'Run 5 times', 'body', 5, 'runs', 'workout');

  // ───────────────────────────── the challenge page ─────────────────────────────
  await part('choosing on the page', async () => {
    await p.goto(B + `/challenges/${BOOKS}`); await p.waitForSelector('[data-challenge-books=book]');
    const card = p.locator('[data-challenge-books]');
    check('a reading challenge offers books to choose from', (await card.locator('[data-suggested-book]').count()) >= 6 && /Suggestions for you/.test(await card.innerText()) && /counts by itself when you finish it in the Library/.test(await card.innerText()), await card.locator('[data-suggested-book]').count());
    const ids = await card.locator('[data-suggested-book]').evaluateAll((els) => els.map((e) => e.getAttribute('data-suggested-book')));
    check('the suggestions fit the challenge’s area', ids.includes('gutenberg:2680') && ids[0] === 'gutenberg:2680' && !ids.includes('gutenberg:3300'), ids.join());
    check('every suggestion is a book the library holds', ids.every((i) => /^gutenberg:\d+$/.test(i)) && new Set(ids).size === ids.length);
    check('it says how to read something else, and that paper is logged by hand', /Open any book in the Library, or add your own/.test(await card.locator('[data-books-more]').innerText()) && /logged by hand below/.test(await card.locator('[data-books-more]').innerText()) && (await card.locator('[data-books-more] a[href="/library"]').count()) === 1);
    await card.locator('[data-suggested-book="gutenberg:2680"] [data-choose-book]').click();
    await card.locator('[data-chosen-book="gutenberg:2680"]').waitFor();
    check('a chosen book moves to the challenge, ready to start', psql(`select title || '|' || chapter_base || '|' || finish_counted from challenge_books where user_challenge_id='${BOOKS}'`) === 'Meditations|0|false' && /Not started/.test(await card.locator('[data-chosen-book] [data-book-state]').innerText()) && /Start reading/.test(await card.locator('[data-read-book]').innerText()) && (await card.locator('[data-read-book]').getAttribute('href')) === '/library/read/gutenberg%3A2680');
    check('choosing counts nothing by itself', progress(BOOKS) === '0 0' && (await card.locator('[data-suggested-book="gutenberg:2680"]').count()) === 0 && /Add another/.test(await card.innerText()));
    await p.screenshot({ path: OUT + '31-books.png', fullPage: true });
    for (const [uc, what] of [[PAGES, 'pages'], [RUN, 'something else']]) {
      await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('[data-pause-row], h1');
      check(`a challenge measured in ${what} offers no books`, (await p.locator('[data-challenge-books]').count()) === 0);
    }
  });

  // ───────────────────────────── books ─────────────────────────────
  await part('counting books', async () => {
    await read(ana, MEDIT, 2, 40);
    check('reading part of a book does not count a book', progress(BOOKS) === '0 0', progress(BOOKS));
    await p.goto(B + `/challenges/${BOOKS}`); await p.waitForSelector('[data-chosen-book]');
    check('the challenge shows how far the reader is', /40% read/.test(await p.locator('[data-chosen-book] [data-book-state]').innerText()) && /Continue/.test(await p.locator('[data-read-book]').innerText()));
    await read(ana, MEDIT, 11, 100, true);
    check('finishing a chosen book counts one book', progress(BOOKS) === '1 1' && psql(`select note || '|' || amount::int from progress_logs where user_challenge_id='${BOOKS}'`) === 'Meditations|1', progress(BOOKS));
    await read(ana, MEDIT, 0, 0); await read(ana, MEDIT, 11, 100, true);
    check('reading it again does not count it again', progress(BOOKS) === '1 1', progress(BOOKS));
    await p.reload(); await p.waitForSelector('[data-chosen-book]');
    check('the page says it was finished and counted, with where it came from', /Finished and counted/.test(await p.locator('[data-chosen-book] [data-book-state]').innerText()) && /read in the Library/.test(await p.locator('[data-source=library]').innerText()) && /Read again/.test(await p.locator('[data-read-book]').innerText()));
    // A book finished before it was chosen.
    await read(ana, WALDEN, 5, 100, true);
    let ids = await (async () => { await p.reload(); await p.waitForSelector('[data-suggested-books]'); return p.locator('[data-suggested-book]').evaluateAll((els) => els.map((e) => e.getAttribute('data-suggested-book'))); })();
    check('a book already read to the end is not suggested', !ids.includes('gutenberg:205'), ids.join());
    await choose(ana, BOOKS, WALDEN);
    await read(ana, WALDEN, 5, 100, true);
    check('a book finished before it was chosen does not count', progress(BOOKS) === '1 1', progress(BOOKS));
    // Taking a book off, and choosing it again.
    await p.reload(); await p.locator('[data-chosen-book="gutenberg:2680"] [data-remove-book]').click();
    await until(() => psql(`select count(*) from challenge_books where user_challenge_id='${BOOKS}' and book_id='gutenberg:2680'`) === '0');
    check('taking a book off keeps what was read', progress(BOOKS) === '1 1', progress(BOOKS));
    await choose(ana, BOOKS, MEDIT); await read(ana, MEDIT, 11, 100, true);
    check('choosing it again does not count it twice', progress(BOOKS) === '1 1', progress(BOOKS));
    // A book in hand is offered first.
    await read(ana, PRIDE, 1, 5);
    await p.reload(); await p.waitForSelector('[data-suggested-books]');
    const top = p.locator('[data-suggested-book]').first();
    check('a book the person is already reading is offered first', (await top.getAttribute('data-suggested-book')) === 'gutenberg:1342' && /In your books/.test(await top.locator('[data-book-tag]').innerText()));
    await top.locator('[data-choose-book]').click(); await p.locator('[data-chosen-book="gutenberg:1342"]').waitFor();
    await read(ana, PRIDE, 60, 100, true);
    check('a second chosen book counts when it is finished', progress(BOOKS) === '2 2', progress(BOOKS));
    psql(`delete from progress_logs where user_challenge_id='${BOOKS}' and note='Pride and Prejudice'`);
    await read(ana, PRIDE, 0, 1); await read(ana, PRIDE, 60, 100, true);
    check('a count removed by hand is not put back', progress(BOOKS) === '1 1', progress(BOOKS));
  });

  // ───────────────────────────── chapters ─────────────────────────────
  await part('counting chapters', async () => {
    const TAO = { p_book: 'gutenberg:216', p_title: 'Tao Te Ching', p_author: 'Laozi', p_cover: null, p_source: 'gutenberg' };
    await read(ana, TAO, 3, 10);
    await p.goto(B + `/challenges/${CHAPTERS}`); await p.waitForSelector('[data-challenge-books=chapter]');
    check('a challenge in chapters says each chapter counts', /Each chapter you read of a chosen book/.test(await p.locator('[data-challenge-books]').innerText()));
    const ids = await p.locator('[data-suggested-book]').evaluateAll((els) => els.map((e) => e.getAttribute('data-suggested-book')));
    check('its suggestions come from its own area', ids.includes('gutenberg:216') && ids.includes('gutenberg:2500'), ids.join());
    await p.locator('[data-suggested-book="gutenberg:216"] [data-choose-book]').click(); await p.locator('[data-chosen-book="gutenberg:216"]').waitFor();
    check('chapters read before the book was chosen do not count', progress(CHAPTERS) === '0 0' && psql(`select chapter_base from challenge_books where user_challenge_id='${CHAPTERS}'`) === '3');
    await read(ana, TAO, 3, 12);
    check('turning pages inside a chapter counts nothing', progress(CHAPTERS) === '0 0', progress(CHAPTERS));
    await read(ana, TAO, 5, 30);
    check('two chapters on, two chapters count', progress(CHAPTERS) === '2 1' && psql(`select amount::int from progress_logs where user_challenge_id='${CHAPTERS}'`) === '2', progress(CHAPTERS));
    await read(ana, TAO, 4, 25); await read(ana, TAO, 5, 30);
    check('going back and forward counts nothing twice', progress(CHAPTERS) === '2 1', progress(CHAPTERS));
    await read(ana, TAO, 6, 100, true);
    check('finishing counts the chapters left, with the last one', progress(CHAPTERS) === '4 2', progress(CHAPTERS));
    await p.reload(); await p.waitForSelector('[data-chosen-book]');
    check('the page says how many chapters counted', /4 chapters counted/.test(await p.locator('[data-chosen-book] [data-book-state]').innerText()), await p.locator('[data-chosen-book] [data-book-state]').innerText());
    check('the books challenge was not touched by the chapters', progress(BOOKS) === '1 1', progress(BOOKS));
  });

  // ───────────────────────────── rules and privacy ─────────────────────────────
  await part('rules', async () => {
    const said = (r) => (r.json && r.json.message) || r.text;
    let r = await choose(ana, PAGES, MEDIT);
    check('a book cannot be chosen on a challenge measured in pages', r.status === 400 && /measured in books or chapters/.test(said(r)), said(r));
    r = await choose(ana, RUN, MEDIT);
    check('nor on a challenge that is not about reading', r.status === 400, said(r));
    r = await choose(eve, BOOKS, MEDIT);
    check('nor on someone else’s challenge', r.status === 400 && psql(`select count(*) from challenge_books where user_id='${eve.id}'`) === '0', said(r));
    r = await choose(ana, BOOKS, { ...MEDIT, p_book: 'nonsense:1', p_source: 'nonsense' });
    check('only a book from the library can be chosen', r.status === 400 && /not a book from the library/.test(said(r)), said(r));
    r = await choose(ana, BOOKS, { p_book: 'upload:00000000-0000-4000-8000-000000000000', p_title: 'Mine', p_author: null, p_cover: null, p_source: 'upload' });
    check('nor a book of one’s own that does not exist', r.status === 400, said(r));
    const mine = await rest(ana.tok, 'GET', 'challenge_books?select=book_id');
    const theirs = await rest(eve.tok, 'GET', 'challenge_books?select=book_id');
    const nobody = await rest(null, 'GET', 'challenge_books?select=book_id');
    check('the chosen books are the person’s own: nobody else reads them', mine.json.length >= 3 && Array.isArray(theirs.json) && theirs.json.length === 0 && (nobody.status >= 400 || nobody.json.length === 0), `${mine.json.length} ${theirs.status} ${nobody.status}`);
    const write = await rest(ana.tok, 'POST', 'challenge_books', { user_challenge_id: BOOKS, user_id: ana.id, book_id: 'gutenberg:11', title: 'Alice', source: 'gutenberg', finish_counted: true });
    const patch = await rest(ana.tok, 'PATCH', `challenge_books?user_challenge_id=eq.${CHAPTERS}`, { chapters_counted: 0, chapter_base: 0 });
    check('what was counted cannot be rewritten by hand', write.status >= 400 && psql(`select chapters_counted from challenge_books where user_challenge_id='${CHAPTERS}'`) === '4', `${write.status} ${patch.status}`);
    r = await rpc(ana.tok, 'sync_reading_challenges', { p_user: ana.id });
    check('the function behind it cannot be called by a member', r.status >= 400, r.status);
    r = await rpc(eve.tok, 'remove_challenge_book', { p_user_challenge_id: BOOKS, p_book: 'gutenberg:2680' });
    check('another member cannot take a book off', psql(`select count(*) from challenge_books where user_challenge_id='${BOOKS}' and book_id='gutenberg:2680'`) === '1');
    for (let i = 0; i < 12; i++) await choose(ana, BOOKS, { p_book: `gutenberg:9${i}00`, p_title: `Book ${i}`, p_author: null, p_cover: null, p_source: 'gutenberg' });
    r = await choose(ana, BOOKS, { p_book: 'gutenberg:99999', p_title: 'One too many', p_author: null, p_cover: null, p_source: 'gutenberg' });
    check('a challenge holds up to twelve books', r.status === 400 && /up to 12 books/.test(said(r)) && psql(`select count(*) from challenge_books where user_challenge_id='${BOOKS}'`) === '12', said(r));
    psql(`delete from challenge_books where user_challenge_id='${BOOKS}' and title like 'Book %'`);
    // Waiting for verification: reading no longer moves it.
    const SIDD = { p_book: 'gutenberg:2500', p_title: 'Siddhartha', p_author: 'Hermann Hesse', p_cover: null, p_source: 'gutenberg' };
    await choose(ana, CHAPTERS, SIDD);
    psql(`update user_challenges set verification_requested_at = now() where id='${CHAPTERS}'`);
    await read(ana, SIDD, 4, 30);
    check('once verification is requested, reading no longer changes the challenge', progress(CHAPTERS) === '4 2', progress(CHAPTERS));
    r = await choose(ana, CHAPTERS, WALDEN);
    check('and no more books can be chosen', r.status === 400, said(r));
    await p.goto(B + `/challenges/${CHAPTERS}`); await p.waitForSelector('[data-chosen-book]');
    check('the chosen books stay on the page, without the choosing', (await p.locator('[data-chosen-book]').count()) === 2 && (await p.locator('[data-suggested-books]').count()) === 0 && (await p.locator('[data-remove-book]').count()) === 0);
    check('reading gave no XP', xp(ana.id) === xpBefore, `${xpBefore} → ${xp(ana.id)}`);
    const made = await rest(ana.tok, 'POST', 'challenges', { creator_id: ana.id, title: 'Ler 2 livros', pillars: ['mind'], difficulty: 1, target_value: 2, unit: 'livros', duration_days: 30 });
    check('a challenge written in Portuguese counts toward reading too', made.status < 300 && made.json[0].tag === 'book', made.text.slice(0, 200));
  });

  // ───────────────────────────── in Portuguese, on a phone ─────────────────────────────
  await part('Portuguese on a phone', async () => {
    const rui = await person('rui', 'Rui', 'pt-PT');
    const uc = challenge(rui, 'Ler 2 livros', 'wealth', 2, 'livros');
    const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-PT', storageState: await rui.ctx.storageState() });
    const ph = await ctx.newPage(); ph.on('pageerror', (e) => errors.push(`PHONE ${e.message}`));
    await ph.goto(B + `/challenges/${uc}`); await ph.waitForSelector('[data-challenge-books=book]');
    const card = ph.locator('[data-challenge-books]');
    const ids = await card.locator('[data-suggested-book]').evaluateAll((els) => els.map((e) => e.getAttribute('data-suggested-book')));
    check('a Portuguese reader is offered books in Portuguese first', ids[0] === 'gutenberg:3333' && ids.includes('gutenberg:3300'), ids.join());
    const text = await card.innerText();
    check('the card is in Portuguese, and says which books are in English', /Sugestões para ti/.test(text) && /Escolhe o que vais ler/.test(text) && /Em inglês/.test(await card.locator('[data-suggested-book="gutenberg:3300"]').innerText()) && !/Em inglês/.test(await card.locator('[data-suggested-book="gutenberg:3333"]').innerText()) && !/Suggestions|Choose|Open the Library/.test(text.replace(/Os Lusíadas|The [A-Z][^\n]*/g, '')), text.slice(0, 300));
    await card.locator('[data-suggested-book="gutenberg:3333"] [data-choose-book]').click();
    await card.locator('[data-chosen-book="gutenberg:3333"]').waitFor();
    check('choosing works on a phone, and the page fits', /Por começar/.test(await card.locator('[data-book-state]').innerText()) && /Começar a ler/.test(await card.locator('[data-read-book]').innerText()) && (await ph.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, (await card.locator('[data-book-state]').innerText()) + ' / ' + (await card.locator('[data-read-book]').innerText()) + ' / ' + (await ph.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)));
    await ph.screenshot({ path: OUT + '31-books-phone.png', fullPage: true });
    await read(rui, { p_book: 'gutenberg:3333', p_title: 'Os Lusíadas', p_author: 'Luís de Camões', p_cover: null, p_source: 'gutenberg' }, 10, 100, true);
    await ph.reload(); await ph.waitForSelector('[data-source=library]');
    check('a finished book counts on a challenge measured in “livros”', progress(uc) === '1 1' && /lido na Biblioteca/.test(await ph.locator('[data-source=library]').innerText()) && /Terminado e contado/.test(await card.locator('[data-book-state]').innerText()));
  });

  await part('more books in Portuguese', async () => {
    const lia = await person('lia', 'Lia', 'pt-PT');
    const uc = challenge(lia, 'Ler 1 livro', 'spirit', 1, 'livros');
    const q = lia.page;
    await q.goto(B + `/challenges/${uc}`); await q.waitForSelector('[data-suggested-books]');
    const ids = await q.locator('[data-suggested-book]').evaluateAll((els) => els.map((e) => e.getAttribute('data-suggested-book')));
    const tags = await q.locator('[data-suggested-book]').evaluateAll((els) => els.filter((e) => /Em inglês/.test(e.innerText)).length);
    check('for a challenge about the spirit, the Bible in Portuguese comes first', ids[0] === 'gutenberg:62383', ids.join());
    check('a Portuguese reader gets more books in Portuguese than in English', ids.length === 8 && tags <= 4 && ids.length - tags >= 4, `${ids.length} offered, ${tags} in English`);
    await q.goto(B + '/library'); await q.waitForSelector('[data-library-search]');
    const shelf = await q.locator('main').innerText();
    check('the Library has two shelves of books in Portuguese', /Em português/.test(shelf) && /Mais em português/.test(shelf) && (await q.locator('[data-book="gutenberg:16425"]').count()) >= 1 && (await q.locator('[data-book="gutenberg:62383"]').count()) >= 1);
    const asked = [];
    q.on('request', (r) => { if (r.url().includes('/api/library/search')) asked.push(r.url()); });
    await q.fill('[data-library-search]', 'maias');
    await q.locator('[data-library-language=pt]').waitFor();
    await until(() => asked.length >= 1);
    check('a search asks for every language until told otherwise', asked.length >= 1 && !/lang=pt/.test(asked[asked.length - 1]) && (await q.locator('[data-library-language=pt]').getAttribute('aria-pressed')) === 'false', asked.join(' '));
    await q.locator('[data-library-language=pt]').click();
    await until(() => /lang=pt/.test(asked[asked.length - 1] || ''));
    check('“Só em português” keeps the search to books in Portuguese', /lang=pt/.test(asked[asked.length - 1]) && /Só em português/.test(await q.locator('[data-library-language=pt]').innerText()) && (await q.locator('[data-library-language=pt]').getAttribute('aria-pressed')) === 'true' && /lang=pt/.test(q.url()), q.url());
    const r = await q.request.get(B + '/api/library/search?q=maias&lang=pt');
    const body = await r.json();
    check('with the filter on, no book in another language comes back', r.status() === 200 && Array.isArray(body.results) && body.results.every((b) => !b.language || b.language === 'pt'), JSON.stringify(body).slice(0, 200));
  });

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
