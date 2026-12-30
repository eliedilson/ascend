// Lighter proof, part one: a photo straight from the camera, and squad confirmation in one tap.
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
  const person = async (tag, name, locale = 'en-US', mobile = false) => {
    const ctx = await browser.newContext(mobile ? { ...devices['Pixel 7'], locale } : { viewport: { width: 1280, height: 900 }, locale });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    const email = `${tag}34${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding', { timeout: 60000 });
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', locale='${locale.slice(0, 2)}' where id='${id}'`);
    return { ctx, page, email, id, name, tok: await token(email) };
  };
  // An active challenge with its target already logged.
  const challenge = (who, title, level, difficulty) => {
    const uc = psql(`with ch as (insert into challenges (creator_id,title,pillars,difficulty,target_value,unit,duration_days,verification_level,proof_type) values ('${who.id}','${title}','{body}',${difficulty},3,'sessions',14,'${level}','photo') returning id) insert into user_challenges (user_id, challenge_id, status, visibility, start_date, deadline) select '${who.id}', id, 'active', 'squad', current_date, current_date + 14 from ch returning id`).split('\n')[0];
    psql(`insert into progress_logs (user_challenge_id, user_id, amount) values ('${uc}', '${who.id}', 3)`);
    return uc;
  };
  const status = (uc) => psql(`select status || '|' || (verification_requested_at is not null) from user_challenges where id='${uc}'`);
  const notes = (id) => psql(`select coalesce(string_agg(title, ' | ' order by created_at), '') from notifications where user_id='${id}'`);

  const ana = await person('ana', 'Ana', 'en-US', true);
  const ben = await person('ben', 'Ben');
  const cy = await person('cy', 'Cy');
  const p = ana.page;
  // A large photo, as a phone camera gives it: 4000 × 3000 of noise that does not compress well.
  const PHOTO = Buffer.from(await ben.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const x = c.getContext('2d'); const d = x.createImageData(4000, 3000); for (let i = 0; i < d.data.length; i += 4) { const v = (i * 2654435761) >>> 24; d.data[i] = v; d.data[i + 1] = (v * 7) & 255; d.data[i + 2] = (v * 13) & 255; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); x.fillStyle = '#135'; x.fillRect(200, 200, 3600, 600); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }), 'base64');
  // Proof given without the page: the file to storage, then the row, both as the person.
  const photoProof = async (who, uc) => { const path = `${who.id}/${uc}/${Date.now()}.jpg`; const up = await store(who.tok, 'POST', `object/proofs/${path}`, PHOTO.subarray(0, 200000), { 'Content-Type': 'image/jpeg' }); const row = await rest(who.tok, 'POST', 'proofs', { user_challenge_id: uc, user_id: who.id, kind: 'photo', file_path: path, file_name: 'photo.jpg' }); if (up.status >= 300 || row.status >= 300) throw new Error('photo proof: ' + up.status + ' ' + row.text); return path; };

  let r = await rpc(ana.tok, 'create_squad', { p_name: 'Proof ' + stamp, p_description: '' });
  const code = psql(`select invite_code from squads where created_by='${ana.id}'`);
  await rpc(ben.tok, 'join_squad', { p_code: code }); await rpc(cy.tok, 'join_squad', { p_code: code });

  // ───────────────────────────── a photo from the camera ─────────────────────────────
  await part('camera proof', async () => {
    check('the test photo is as heavy as a phone’s', PHOTO.length > 1500000, PHOTO.length);
    const uc = challenge(ana, 'Three gym sessions', 'proof', 3);
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('[data-quick-proof]');
    check('on a phone the first thing offered is the camera', await p.locator('label:has([data-proof-camera])').isVisible() && (await p.locator('[data-proof-camera]').getAttribute('capture')) === 'environment' && /Take a photo/.test(await p.locator('[data-quick-proof]').innerText()));
    await p.locator('[data-quick-proof]').scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + '34-camera-button-phone.png' });
    check('the challenge cannot be completed before proof', await p.locator('button:has-text("Mark completed")').isDisabled());
    await p.waitForLoadState('networkidle');
    await p.setInputFiles('[data-proof-camera]', { name: 'IMG_0001.jpg', mimeType: 'image/jpeg', buffer: PHOTO });
    await p.waitForSelector('[data-proof-photo]', { timeout: 30000 });
    const row = psql(`select kind || '|' || file_path from proofs where user_challenge_id='${uc}'`);
    check('one motion: the photo is proof, with nothing to fill in', /^photo\|.+\.jpg$/.test(row) && row.split('|')[1].startsWith(`${ana.id}/${uc}/`), row);
    const signed = await (await store(ana.tok, 'POST', `object/sign/proofs/${row.split('|')[1]}`, JSON.stringify({ expiresIn: 60 }), { 'Content-Type': 'application/json' })).json();
    const got = await fetch(`${API}/storage/v1${signed.signedURL}`); const bytes = Buffer.from(await got.arrayBuffer());
    check('the photo was made small before it was sent', got.headers.get('content-type') === 'image/jpeg' && bytes.length > 1000 && bytes.length < PHOTO.length / 3, `${bytes.length} of ${PHOTO.length}`);
    const size = await p.locator('[data-proof-photo]').first().evaluate((img) => new Promise((res) => { const done = () => res([img.naturalWidth, img.naturalHeight]); if (img.complete && img.naturalWidth) done(); else { img.onload = done; img.onerror = () => res([0, 0]); } }));
    check('it is shown on the challenge, at no more than 1600px', size[0] > 0 && Math.max(...size) <= 1600, size.join('×'));
    await p.screenshot({ path: OUT + '34-photo-proof-phone.png', fullPage: true });
    check('the page fits a phone', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.locator('button:has-text("Mark completed")').click();
    check('a photo alone completes a proof challenge, for full points', await until(() => status(uc) === 'completed|false') && psql(`select xp_awarded from verifications where user_challenge_id='${uc}'`) === '200', status(uc));
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('[data-proof-photo]');
    check('the photo stays on the finished challenge', (await p.locator('[data-quick-proof]').count()) === 0);
    await p.goto(B + '/journey'); await p.waitForSelector('#pictures'); await p.waitForLoadState('networkidle'); await p.click('#pictures summary'); await p.waitForSelector('[data-proof-pictures]');
    check('and My Journey keeps it as a picture of what was done', (await p.locator('[data-proof-pictures] img').count()) === 1 && (await p.locator('[data-proof-pictures] a').getAttribute('href')) === `/challenges/${uc}`);
    await p.screenshot({ path: OUT + '34-journey-pictures.png', fullPage: true });

    const other = challenge(ana, 'Stretch three times', 'proof', 2);
    await p.goto(B + `/challenges/${other}`); await p.waitForSelector('[data-quick-proof]');
    await p.waitForLoadState('networkidle');
    await p.setInputFiles('[data-proof-photo-input]', { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a picture at all') });
    check('a file that is not a picture is refused, kindly', await until(async () => /could not be read/.test(await p.locator('[data-quick-error]').innerText())) && psql(`select count(*) from proofs where user_challenge_id='${other}'`) === '0');
    check('the written ways are still there', (await p.locator('#proof-kind').count()) === 1 && /Or prove it another way/.test(await p.locator('main').innerText()));
    await ben.page.goto(B + `/challenges/${challenge(ben, 'Desk check', 'proof', 2)}`); await ben.page.waitForSelector('[data-quick-proof]');
    check('on a computer the camera button is not shown, choosing a photo is', !(await ben.page.locator('label:has([data-proof-camera])').isVisible()) && await ben.page.locator('label:has([data-proof-photo-input])').isVisible());
  });

  // ───────────────────────────── one tap ─────────────────────────────
  await part('one tap', async () => {
    const uc = challenge(ana, 'Run three times', 'peer', 3);
    const path = await photoProof(ana, uc);
    r = await rpc(ana.tok, 'request_peer_verification', { p_user_challenge_id: uc });
    check('the request goes to the squad', r.status < 300 && status(uc) === 'active|true', said(r));
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('h1');
    check('the owner is told one squad mate is enough', /one squad mate confirms it/.test(await p.locator('main').innerText()) && /Waiting for a squad mate to confirm/.test(await p.locator('main').innerText()));
    const q = ben.page;
    await q.goto(B + '/notifications'); await q.waitForSelector(`[data-notification-review="${uc}"]`);
    const card = q.locator(`[data-notification-review="${uc}"]`);
    const loaded = await card.locator('[data-proof-photo]').evaluate((img) => new Promise((res) => { if (img.complete && img.naturalWidth) res(true); else { img.onload = () => res(true); img.onerror = () => res(false); } }));
    check('the notification carries the proof itself', loaded && /Ana asks you to verify a challenge/.test(await card.innerText()) && (await card.locator('[data-review-confirm]').count()) === 1 && (await card.locator('[data-review-not-yet]').count()) === 1);
    await q.screenshot({ path: OUT + '34-notification-confirm.png', fullPage: true });
    await card.locator('[data-review-confirm]').click();
    check('one tap verifies it', await until(() => status(uc) === 'completed|false'), status(uc));
    check('and says so', await until(async () => /Ana’s challenge is verified/.test(await q.locator('main').innerText())));
    check('the owner hears about it, and earns the squad bonus', /Your squad verified your challenge/.test(notes(ana.id)) && psql(`select peer_bonus_pct from verifications where user_challenge_id='${uc}'`) === '10');
    await cy.page.goto(B + '/notifications'); await cy.page.waitForSelector('h1');
    check('the other squad mate is not asked for something already settled', (await cy.page.locator('[data-notification-review]').count()) === 0 && /asks you to verify/.test(await cy.page.locator('main').innerText()));
    r = await rpc(cy.tok, 'review_peer_verification', { p_user_challenge_id: uc, p_approve: true, p_note: null });
    check('and cannot answer it late', r.status >= 400 && /not waiting for verification/.test(said(r)), said(r));
    const late = await store(ben.tok, 'POST', `object/sign/proofs/${path}`, JSON.stringify({ expiresIn: 60 }), { 'Content-Type': 'application/json' });
    check('once it is settled the reviewer can no longer open the proof', late.status >= 400, late.status);
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('h1');
    check('the finished challenge says who verified it', /verified by your squad on/.test(await p.locator('main').innerText()));
  });

  await part('not yet', async () => {
    const uc = challenge(ana, 'Swim three times', 'peer', 2);
    await photoProof(ana, uc);
    await rpc(ana.tok, 'request_peer_verification', { p_user_challenge_id: uc });
    const q = ben.page;
    await q.goto(B + '/squad'); await q.waitForSelector(`[data-feed-review="${uc}"]`);
    const card = q.locator(`[data-feed-review="${uc}"]`);
    check('the squad feed carries the same card, with the photo', (await card.locator('[data-proof-photo]').count()) === 1);
    await card.locator('[data-review-not-yet]').click();
    await card.locator('[data-not-yet-send]').click();
    check('“Not yet” is never silent: it asks for one line', /Say what’s missing/.test(await card.innerText()) && status(uc) === 'active|true');
    await card.locator('[data-not-yet-note]').fill('The photo shows the pool, not the swim.');
    await card.locator('[data-not-yet-send]').click();
    check('one “not yet” sends an easy challenge back, with the line', await until(() => status(uc) === 'active|false') && psql(`select verification_feedback from user_challenges where id='${uc}'`) === 'The photo shows the pool, not the swim.', status(uc));
    check('the owner is told, with no penalty', /Your squad sent a challenge back/.test(notes(ana.id)) && psql(`select count(*) from verifications where user_challenge_id='${uc}'`) === '0');
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('h1');
    check('and can read the line and add better proof', /The photo shows the pool, not the swim\./.test(await p.locator('main').innerText()) && (await p.locator('[data-quick-proof]').count()) === 1);
  });

  await part('hard challenges keep two', async () => {
    const uc = challenge(ana, 'Race a half marathon', 'peer', 4);
    await photoProof(ana, uc);
    await rpc(ana.tok, 'request_peer_verification', { p_user_challenge_id: uc });
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('h1');
    check('the owner sees two are needed', /0 of 2 approvals so far/.test(await p.locator('main').innerText()) && /Waiting for two squad mates/.test(await p.locator('main').innerText()));
    await ben.page.goto(B + '/notifications'); await ben.page.waitForSelector(`[data-notification-review="${uc}"]`);
    await ben.page.locator(`[data-notification-review="${uc}"] [data-review-confirm]`).click();
    check('the first confirmation is not enough', await until(async () => /One more squad mate is needed/.test(await ben.page.locator('main').innerText())) && status(uc) === 'active|true', status(uc));
    await cy.page.goto(B + `/squad/review/${uc}`); await cy.page.waitForSelector('[data-review-buttons]');
    check('the review page shows the photo and how many have agreed', (await cy.page.locator('[data-proof-photo]').count()) === 1 && /1 of 2 approvals so far/.test(await cy.page.locator('main').innerText()));
    await cy.page.locator('[data-review-confirm]').click();
    check('the second one verifies it', await until(() => status(uc) === 'completed|false') && await until(async () => /That was the second approval/.test(await cy.page.locator('main').innerText())), status(uc));
  });

  await part('rules', async () => {
    const dee = await person('dee', 'Dee'), eli = await person('eli', 'Eli', 'pt-PT', true), out = await person('out', 'Out');
    await rpc(dee.tok, 'create_squad', { p_name: 'Pair ' + stamp, p_description: '' });
    await rpc(eli.tok, 'join_squad', { p_code: psql(`select invite_code from squads where created_by='${dee.id}'`) });
    const easy = challenge(dee, 'Walk three times', 'peer', 3), hard = challenge(dee, 'Climb three peaks', 'peer', 5);
    const path = await photoProof(dee, easy); await photoProof(dee, hard);
    r = await rpc(dee.tok, 'request_peer_verification', { p_user_challenge_id: hard });
    check('a squad of two cannot verify a hard challenge', r.status >= 400 && /at least two other members/.test(said(r)), said(r));
    await dee.page.goto(B + `/challenges/${hard}`); await dee.page.waitForSelector('h1');
    check('and the page says why', /at least two other members/.test(await dee.page.locator('main').innerText()));
    r = await rpc(dee.tok, 'request_peer_verification', { p_user_challenge_id: easy });
    check('but it can verify an easier one', r.status < 300 && status(easy) === 'active|true', said(r));
    r = await rpc(dee.tok, 'review_peer_verification', { p_user_challenge_id: easy, p_approve: true, p_note: null });
    check('nobody confirms their own challenge', r.status >= 400 && /cannot verify your own/.test(said(r)));
    r = await rpc(out.tok, 'review_peer_verification', { p_user_challenge_id: easy, p_approve: true, p_note: null });
    const seen = await rpc(out.tok, 'pending_reviews');
    const peek = await store(out.tok, 'POST', `object/sign/proofs/${path}`, JSON.stringify({ expiresIn: 60 }), { 'Content-Type': 'application/json' });
    check('someone outside the squad can neither confirm, see the request nor open the photo', r.status >= 400 && /only squad mates/.test(said(r)) && Array.isArray(seen.data) && seen.data.length === 0 && peek.status >= 400, `${r.status} ${seen.text.slice(0, 60)} ${peek.status}`);
    check('signed-out visitors cannot ask what is waiting', (await rpc(null, 'pending_reviews')).status >= 400);
    r = await rpc(dee.tok, 'complete_challenge', { p_user_challenge_id: easy });
    check('the owner cannot complete it around the squad', r.status >= 400 && /when your squad confirms it/.test(said(r)), said(r));
    r = await rest(dee.tok, 'POST', 'proofs', { user_challenge_id: easy, user_id: dee.id, kind: 'reflection', body: 'x'.repeat(60) });
    check('proof is locked while the squad looks at it', r.status >= 400, r.status);

    // Portuguese, on a phone
    const q = eli.page;
    await q.goto(B + '/notifications'); await q.waitForSelector(`[data-notification-review="${easy}"]`);
    const text = await q.locator(`[data-notification-review="${easy}"]`).innerText();
    check('the card is in Portuguese', /Dee pede-te para verificares um desafio/.test(text) && /Confirmar/.test(text) && /Ainda não/.test(text) && /Foto/.test(text) && !/Confirm\b|Not yet|Photo/.test(text), text);
    check('and fits a phone', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await q.screenshot({ path: OUT + '34-notification-phone-pt.png', fullPage: true });
    await q.locator('[data-review-not-yet]').click();
    check('“Ainda não” asks for a line in Portuguese', /O que falta\? Uma linha chega\./.test(await q.locator('main').innerText()));
    await q.locator('button:has-text("Cancelar")').click();
    await q.locator('[data-review-confirm]').click();
    check('one tap from the phone verifies it', await until(() => status(easy) === 'completed|false') && await until(async () => /Confirmado\. O desafio de Dee está verificado\./.test(await q.locator('main').innerText())), status(easy));
    await dee.ctx.close(); await eli.ctx.close(); await out.ctx.close();
  });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
