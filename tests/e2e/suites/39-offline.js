// Without a connection: the running challenges as they last stood, progress that waits and is sent once, and books kept on the phone.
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
const rest = async (tok, method, p, body) => { const r = await fetch(`${API}/rest/v1/${p}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch {} return { status: r.status, data, text }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const store = (tok, method, p, body, headers = {}) => fetch(`${API}/storage/v1/${p}`, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), ...headers }, body });
const said = (r) => (r.data && r.data.message) || r.text;
const stamp = String(Date.now()).slice(-7);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const fresh = async (tag, { locale = 'en-US', mobile = false, headers } = {}) => {
    const ctx = await browser.newContext({ ...(mobile ? devices['Pixel 7'] : { viewport: { width: 1280, height: 900 } }), locale, ...(headers ? { extraHTTPHeaders: headers } : {}), permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    page.on('dialog', (d) => d.accept().catch(() => undefined));
    return { ctx, page, email: `${tag}39${stamp}@example.com` };
  };
  const person = async (tag, name, options) => {
    const who = await fresh(tag, options);
    await who.page.goto(B + '/signup'); await who.page.fill('#email', who.email); await who.page.fill('#password', 'correct-horse-9'); await who.page.click('button[type=submit]'); await who.page.waitForURL('**/onboarding', { timeout: 60000 });
    who.id = psql(`select id from auth.users where email='${who.email}'`); who.tok = await token(who.email); who.name = name;
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', mission_statement='To keep climbing, one step at a time.' where id='${who.id}'`);
    return who;
  };
  const signIn = async (who) => { await who.page.goto(B + '/login'); await who.page.fill('#email', who.email); await who.page.fill('#password', 'correct-horse-9'); await who.page.click('button[type=submit]'); await who.page.waitForURL('**/dashboard', { timeout: 60000 }); };
  const text = (page, sel = 'main') => page.locator(sel).first().innerText();
  const cookie = async (who) => ((await who.ctx.cookies()).find((c) => c.name === 'ascend_data') || {}).value || '';

  const challenge = (who, title) => psql(`with ch as (insert into challenges (creator_id,title,description,pillars,difficulty,target_value,unit,duration_days,verification_level) values ('${who.id}','${title}','','{body}',2,30,'walks',30,'self') returning id) insert into user_challenges (user_id, challenge_id, status, visibility, start_date, deadline, progress) select '${who.id}', id, 'active', 'private', current_date, current_date + 30, 0 from ch returning id`).split('\n')[0];
  const worker = (page) => page.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 40 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 250)); return Boolean(navigator.serviceWorker.controller); });
  const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
  const books = (page) => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('ascend-offline', 1); r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' }); r.onsuccess = () => { const a = r.result.transaction('books').objectStore('books').getAll(); a.onsuccess = () => res(a.result.map((b) => ({ id: b.id, user: b.user, title: b.title, chapters: b.text.chapters.length }))); }; r.onerror = () => res([]); }));

  const ana = await person('ana', 'Ana', { mobile: true });
  const p = ana.page;
  await ana.ctx.addCookies([{ name: 'ascend_locale', value: 'en', url: B }]);
  const walk = challenge(ana, 'Walk every day'), read = challenge(ana, 'Read each evening');
  const logs = (uc) => psql(`select count(*) || ':' || coalesce(sum(amount),0)::float from progress_logs where user_challenge_id='${uc}'`);

  await part('the database', async () => {
    check('progress logs can carry an id made on the phone, unique per person', psql(`select count(*) from pg_indexes where indexname='progress_logs_client_idx'`) === '1');
    check('the admin list knows the offline database file', psql(`select marker from migration_files where file='20270124000001_offline.sql'`) === 'public.progress_logs_client_idx');
  });

  await part('what the phone keeps', async () => {
    await p.goto(B + '/dashboard'); await p.waitForSelector('[data-mission-hero]'); await p.waitForLoadState('networkidle');
    check('the service worker controls the page', await worker(p));
    const today = await until(() => stored(p, 'ascend_offline_today'));
    check('Mission Control leaves the running challenges on the phone', today && today.user === ana.id && today.challenges.length === 2 && today.challenges.some((c) => c.id === walk && c.title === 'Walk every day' && c.target === 30 && c.unit === 'walks'), JSON.stringify(today));
    check('nothing else about the person is kept: no email, no money, no proof', today && Object.keys(today).sort().join() === 'at,challenges,name,user,v' && Object.keys(today.challenges[0]).sort().join() === 'deadline,id,progress,target,title,unit');
    await p.goto(B + '/profile'); await p.locator('#app').evaluate((d) => (d.open = true)); await p.waitForSelector('[data-offline-section]');
    check('Profile says what is on the device', /2 running challenges, 0 books, 0 entries waiting/.test(await until(async () => { const s = await text(p, '[data-offline-kept]'); return /running/.test(s) && s; })), await text(p, '[data-offline-kept]'));
    check('and that it goes at sign-out', /removed when you sign out/.test(await text(p, '[data-offline-section]')));
  });

  let bookId = '';
  await part('keeping a book', async () => {
    await p.goto(B + '/library'); await p.waitForSelector('[data-shelf] [data-book]'); await p.waitForLoadState('networkidle');
    await p.locator('[data-shelf] [data-book]').first().click();
    await p.waitForSelector('[data-reader][data-phase=open]', { timeout: 30000 });
    bookId = decodeURIComponent(new URL(p.url()).pathname.split('/').pop());
    const keep = p.locator('[data-keep-book]');
    check('the reader offers to keep the book, and it is not kept yet', (await keep.getAttribute('data-keep-book')) === 'no' && /Keep on this device/.test(await keep.getAttribute('aria-label')));
    await keep.click();
    check('one tap keeps it', await until(async () => (await keep.getAttribute('data-keep-book')) === 'kept'));
    const kept = await books(p);
    check('the whole text is on the phone, under this person', kept.length === 1 && kept[0].id === bookId && kept[0].user === ana.id && kept[0].chapters > 0, JSON.stringify(kept));
    await p.screenshot({ path: OUT + '39-reader-kept.png' });
  });

  await part('without a connection', async () => {
    await ana.ctx.setOffline(true);
    await p.goto(B + '/dashboard').catch(() => undefined);
    await p.waitForSelector('#challenges [data-offline-challenge]');
    check('any page opens on the offline page, with the challenges as they stood', (await p.locator('[data-offline-challenge]').count()) === 2 && /You are offline/.test(await p.title()) && /Walk every day/.test(await text(p)) && /As things stood on/.test(await text(p)));
    check('progress reads 0 of 30 walks', /0 of 30 walks/.test(await text(p, `[data-offline-challenge="${walk}"]`)), await text(p, `[data-offline-challenge="${walk}"]`));
    const card = p.locator(`[data-offline-challenge="${walk}"]`);
    await card.locator('input').fill('0'); await card.locator('button').click();
    check('an amount of zero is not taken', /greater than zero/.test(await text(p, `[data-offline-challenge="${walk}"]`)) && (await stored(p, 'ascend_offline_queue')) === null);
    await p.locator(`[data-offline-challenge="${walk}"] input`).fill('2'); await p.locator(`[data-offline-challenge="${walk}"] button`).click();
    await p.locator(`[data-offline-challenge="${walk}"] input`).fill('1,5'); await p.locator(`[data-offline-challenge="${walk}"] button`).click();
    await p.locator(`[data-offline-challenge="${read}"] input`).fill('1'); await p.locator(`[data-offline-challenge="${read}"] button`).click();
    const queue = await stored(p, 'ascend_offline_queue');
    check('three entries wait on the phone, each with its own id', queue.length === 3 && new Set(queue.map((q) => q.client_id)).size === 3 && queue.every((q) => q.user === ana.id && /^[0-9a-f-]{36}$/.test(q.client_id)), JSON.stringify(queue));
    check('a comma is read as a decimal', queue[1].amount === 1.5);
    check('the card counts what is waiting: 3.5 of 30', (await p.locator(`[data-offline-challenge="${walk}"] [data-offline-progress]`).getAttribute('data-offline-progress')) === '3.5');
    check('the waiting list shows them and says they are sent by themselves', (await p.locator('[data-queued]').count()) === 3 && /sent by themselves/.test(await text(p)));
    check('the page’s picture is shown from the cache', await p.evaluate(() => { const i = document.querySelector('header img'); return i.complete && i.naturalWidth > 0; }));
    check('nothing has reached the database', logs(walk) === '0:0');
    await p.screenshot({ path: OUT + '39-offline.png', fullPage: true });
    await p.locator('[data-queued]').nth(2).locator('button').click();
    check('an entry can be taken back before it is sent', (await stored(p, 'ascend_offline_queue')).length === 2 && (await p.locator('[data-queued]').count()) === 2);

    check('the kept book is listed', (await p.locator('[data-offline-book]').count()) === 1);
    await p.locator('[data-offline-book] button').click();
    check('and opens to its text', await until(async () => (await p.locator('#reader-text p').count()) > 0) && !(await p.locator('#reader').isHidden()));
    const firstText = await text(p, '#reader-text');
    if ((await p.locator('#reader-chapters option').count()) > 1) { await p.locator('#reader-next').click(); check('the next chapter is another text', (await text(p, '#reader-text')) !== firstText); }
    check('book text is written as text, never as markup', (await p.locator('#reader-text script, #reader-text img, #reader-text a').count()) === 0);
    await p.screenshot({ path: OUT + '39-offline-book.png' });
    await p.locator('#reader-back').click();
  });

  await part('the connection comes back', async () => {
    await ana.ctx.setOffline(false);
    await p.goto(B + '/dashboard'); await p.waitForSelector('[data-mission-hero]');
    check('what was logged is sent and said so', /2 entries you logged offline were saved/.test(await until(async () => { const s = await text(p, '[data-offline-sync]'); return /saved/.test(s) && s; })), await text(p, '[data-offline-sync]'));
    check('the database has both entries: 3.5 walks', logs(walk) === '2:3.5', logs(walk));
    check('the one taken back was never sent', logs(read) === '0:0');
    check('the phone holds nothing more to send', ((await stored(p, 'ascend_offline_queue')) || []).length === 0);
    check('the challenge moved', Number(psql(`select progress from user_challenges where id='${walk}'`)) === 3.5);
    await p.screenshot({ path: OUT + '39-sent.png' });
  });

  await part('sent twice, saved once', async () => {
    const jar = (await ana.ctx.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
    const post = async (entries, cookie = jar) => { const r = await fetch(B + '/api/offline/progress', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ entries }) }); return { status: r.status, body: await r.json().catch(() => null) }; };
    const id = psql(`select client_id from progress_logs where user_challenge_id='${walk}' limit 1`);
    const again = await post([{ client_id: id, user_challenge_id: walk, amount: 2, logged_on: new Date().toISOString().slice(0, 10) }]);
    check('the same entry sent again is not saved again', again.status === 200 && again.body.results[0].status === 'duplicate' && logs(walk) === '2:3.5', JSON.stringify(again));
    check('no one signed out can send', (await post([{ client_id: id, user_challenge_id: walk, amount: 1, logged_on: '2026-01-01' }], '')).status === 401);
    const bea = await person('bea', 'Bea');
    const hers = (await bea.ctx.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
    const cross = await post([{ client_id: '11111111-1111-4111-8111-111111111111', user_challenge_id: walk, amount: 5, logged_on: new Date().toISOString().slice(0, 10) }], hers);
    check('someone else cannot log on this challenge', cross.status === 200 && cross.body.results[0].status === 'refused' && logs(walk) === '2:3.5', JSON.stringify(cross));
    const bad = await post([{ client_id: '22222222-2222-4222-8222-222222222222', user_challenge_id: walk, amount: -4, logged_on: 'yesterday' }]);
    check('a bad entry is refused, not saved', bad.status === 200 && bad.body.results[0].status === 'refused' && logs(walk) === '2:3.5');
    psql(`update user_challenges set status='abandoned' where id='${read}'`);
    const gone = await post([{ client_id: '33333333-3333-4333-8333-333333333333', user_challenge_id: read, amount: 1, logged_on: new Date().toISOString().slice(0, 10) }]);
    check('an entry for a challenge that stopped is let go, not kept forever', gone.status === 200 && gone.body.results[0].status === 'refused', JSON.stringify(gone));
    await bea.ctx.close();
  });

  await part('Portuguese, and the kept book spends no data', async () => {
    await ana.ctx.addCookies([{ name: 'ascend_locale', value: 'pt', url: B }]);
    let asked = 0; p.on('request', (r) => { if (r.url().includes('/api/library/book')) asked++; });
    await p.goto(B + '/library/read/' + encodeURIComponent(bookId)); await p.waitForSelector('[data-reader][data-phase=open]', { timeout: 30000 });
    check('a kept book opens from the phone, without asking the server for its text', asked === 0, asked);
    check('the button says so in Portuguese', /Guardado neste dispositivo/.test(await p.locator('[data-keep-book]').getAttribute('aria-label')));
    await ana.ctx.setOffline(true);
    await p.goto(B + '/challenges').catch(() => undefined); await p.waitForSelector('[data-offline-challenge]');
    const pt = await text(p);
    check('the offline page is in Portuguese', /Estás sem ligação/.test(pt) && /Os teus desafios em curso/.test(pt) && /Livros guardados neste dispositivo/.test(pt) && /Registar/.test(pt) && !/You are offline|Log\b|Try again/.test(pt), pt.slice(0, 300));
    await p.screenshot({ path: OUT + '39-offline-pt.png', fullPage: true });
    await ana.ctx.setOffline(false);
    await ana.ctx.addCookies([{ name: 'ascend_locale', value: 'en', url: B }]);
  });

  await part('leaving', async () => {
    await p.goto(B + '/profile'); await p.locator('#app').evaluate((d) => (d.open = true)); await p.waitForSelector('[data-offline-section]'); await p.waitForLoadState('networkidle');
    check('Profile counts the kept book', /1 books/.test(await until(async () => { const s = await text(p, '[data-offline-kept]'); return /running/.test(s) && s; })), await text(p, '[data-offline-kept]'));
    await p.locator('[data-offline-clear]').click();
    check('"Remove from this device" empties the phone', await until(async () => (await stored(p, 'ascend_offline_today')) === null && (await books(p)).length === 0));
    await p.goto(B + '/dashboard'); await p.waitForSelector('[data-mission-hero]'); await p.waitForLoadState('networkidle');
    await until(() => stored(p, 'ascend_offline_today'));
    await p.evaluate((u) => localStorage.setItem('ascend_offline_queue', JSON.stringify([{ client_id: '44444444-4444-4444-8444-444444444444', user: 'someone-else', user_challenge_id: u, title: 'x', unit: 'x', amount: 1, logged_on: '2026-01-01', at: '' }])), walk);
    await p.reload(); await p.waitForSelector('[data-mission-hero]'); await p.waitForLoadState('networkidle');
    check('entries left by another account are dropped, never sent as this one', await until(async () => ((await stored(p, 'ascend_offline_queue')) || []).length === 0) && logs(walk) === '2:3.5');
    await p.goto(B + '/profile'); await p.locator('#app').evaluate((d) => (d.open = true)); await p.waitForLoadState('networkidle');
    await p.locator('#signout-form button').first().click();
    await p.waitForURL((u) => /\/(login)?$/.test(new URL(u).pathname), { timeout: 20000 });
    check('signing out removes what was kept', await until(async () => (await stored(p, 'ascend_offline_today')) === null));
    await ana.ctx.setOffline(true);
    await p.goto(B + '/dashboard').catch(() => undefined); await p.waitForSelector('#retry');
    check('offline after signing out shows no one’s challenges', (await p.locator('[data-offline-challenge]').count()) === 0 && /needs a connection/.test(await text(p)));
    await ana.ctx.setOffline(false);
  });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + first(e)); process.exit(1); });
