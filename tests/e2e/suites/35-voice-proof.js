// Lighter proof, part two: a voice note of up to a minute as proof, deleted 30 days after the challenge is closed.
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
  // A stand-in microphone that needs no permission prompt.
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errors = [];
  const person = async (tag, name, locale = 'en-US', mobile = false, from = browser) => {
    const ctx = await from.newContext(mobile ? { ...devices['Pixel 7'], locale } : { viewport: { width: 1280, height: 900 }, locale });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    const email = `${tag}35${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding', { timeout: 60000 });
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', locale='${locale.slice(0, 2)}' where id='${id}'`);
    return { ctx, page, email, id, name, tok: await token(email) };
  };
  const challenge = (who, title, level, difficulty) => {
    const uc = psql(`with ch as (insert into challenges (creator_id,title,pillars,difficulty,target_value,unit,duration_days,verification_level,proof_type) values ('${who.id}','${title}','{spirit}',${difficulty},3,'sessions',14,'${level}','reflection') returning id) insert into user_challenges (user_id, challenge_id, status, visibility, start_date, deadline) select '${who.id}', id, 'active', 'squad', current_date, current_date + 14 from ch returning id`).split('\n')[0];
    psql(`insert into progress_logs (user_challenge_id, user_id, amount) values ('${uc}', '${who.id}', 3)`);
    return uc;
  };
  const status = (uc) => psql(`select status || '|' || (verification_requested_at is not null) from user_challenges where id='${uc}'`);
  const proofs = (uc) => psql(`select coalesce(string_agg(kind || '|' || coalesce(file_name, '') || '|' || coalesce(file_path, 'no file'), ' ; ' order by created_at), '') from proofs where user_challenge_id='${uc}'`);
  const sign = (who, path) => store(who.tok, 'POST', `object/sign/proofs/${path}`, JSON.stringify({ expiresIn: 60 }), { 'Content-Type': 'application/json' });
  // Records for a few seconds, as a person would, and stops.
  const recordFor = async (page, ms) => { await page.locator('[data-voice-record]').click(); await page.waitForSelector('[data-voice-recording]'); await sleep(ms); await page.locator('[data-voice-stop]').click(); };

  const ana = await person('ana', 'Ana', 'en-US', true);
  const ben = await person('ben', 'Ben');
  const p = ana.page;
  let r = await rpc(ana.tok, 'create_squad', { p_name: 'Voice ' + stamp, p_description: '' });
  await rpc(ben.tok, 'join_squad', { p_code: psql(`select invite_code from squads where created_by='${ana.id}'`) });

  // ───────────────────────────── recording ─────────────────────────────
  let kept = null;
  await part('a voice note', async () => {
    const uc = challenge(ana, 'Three quiet mornings', 'proof', 3);
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('[data-voice-record]');
    await p.waitForLoadState('networkidle');
    check('beside the photo, the person can record a voice note', /Record a voice note/.test(await p.locator('[data-quick-proof]').innerText()) && /photo or a short voice note is proof enough/.test(await p.locator('[data-quick-proof]').innerText()));
    await p.locator('[data-voice-record]').click(); await p.waitForSelector('[data-voice-recording]');
    check('recording shows the time against the one-minute limit', /Recording 0:0\d of 1:00/.test(await p.locator('[data-voice-recording]').innerText()));
    await p.locator('[data-voice-stop]').click();
    check('a recording of a second is not taken as proof', await until(async () => /too short to count/.test(await p.locator('[data-voice-error]').innerText())) && proofs(uc) === '');
    await recordFor(p, 4300);
    await p.waitForSelector('[data-voice-ready]');
    check('after stopping, the person hears it first: nothing is sent yet', /Your voice note, 0:0[45]\. Listen, then use it\./.test(await p.locator('[data-voice-ready]').innerText()) && (await p.locator('[data-voice-ready] audio').count()) === 1 && proofs(uc) === '' && /deleted 30 days after the challenge is closed/.test(await p.locator('[data-voice-ready]').innerText()), await p.locator('[data-voice-ready]').innerText());
    await p.screenshot({ path: OUT + '35-voice-ready-phone.png' });
    await p.locator('[data-voice-ready] button:has-text("Discard")').click();
    check('it can be thrown away', (await p.locator('[data-voice-record]').count()) === 1 && proofs(uc) === '');
    await recordFor(p, 3400);
    await p.locator('[data-voice-use]').click();
    await p.waitForSelector('[data-proof-voice]', { timeout: 30000 });
    const row = proofs(uc);
    check('using it makes it proof, with its length', /^voice\|voice-note-[34]s\.webm\|/.test(row) && row.split('|')[2].startsWith(`${ana.id}/${uc}/`) && /Voice note added as proof/.test(await p.locator('[data-proof-added]').innerText()), row);
    const path = row.split('|')[2]; kept = { uc, path };
    const signed = await (await sign(ana, path)).json();
    const got = await fetch(`${API}/storage/v1${signed.signedURL}`); const bytes = Buffer.from(await got.arrayBuffer());
    check('the recording is small and stored as audio', got.headers.get('content-type') === 'audio/webm' && bytes.length > 500 && bytes.length < 100000, `${got.headers.get('content-type')} ${bytes.length}`);
    check('the challenge shows it with a player', /Voice note · 0:0[34]/.test(await p.locator('main').innerText()) && await p.locator('[data-proof-voice]').evaluate((a) => new Promise((res) => { if (a.readyState >= 1) res(true); else { a.onloadedmetadata = () => res(true); a.onerror = () => res(false); setTimeout(() => res(a.readyState >= 1), 8000); } })));
    await p.screenshot({ path: OUT + '35-voice-proof-phone.png', fullPage: true });
    check('the page fits a phone', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.locator('button:has-text("Mark completed")').click();
    check('a voice note alone completes a proof challenge, for full points', await until(() => status(uc) === 'completed|false') && psql(`select base_xp from verifications where user_challenge_id='${uc}'`) === '200', status(uc));
  });

  // ───────────────────────────── the squad hears it ─────────────────────────────
  await part('confirming a voice note', async () => {
    const uc = challenge(ana, 'Three evening prayers', 'peer', 2);
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('[data-voice-record]'); await p.waitForLoadState('networkidle');
    await recordFor(p, 3400); await p.locator('[data-voice-use]').click(); await p.waitForSelector('[data-proof-voice]', { timeout: 30000 });
    const path = proofs(uc).split('|')[2];
    check('before a request, a squad mate cannot open the recording', (await sign(ben, path)).status >= 400);
    await p.locator('button:has-text("Ask squad to verify")').click();
    check('the request goes out with only a voice note', await until(() => status(uc) === 'active|true'), status(uc));
    const q = ben.page;
    await q.goto(B + '/notifications'); await q.waitForSelector(`[data-notification-review="${uc}"]`);
    const card = q.locator(`[data-notification-review="${uc}"]`);
    const src = await card.locator('[data-proof-voice]').getAttribute('src');
    const heard = await fetch(src);
    check('the squad mate can play it from the notification', heard.status === 200 && heard.headers.get('content-type') === 'audio/webm' && /Voice note · 0:0[34]/.test(await card.innerText()), `${heard.status} ${heard.headers.get('content-type')}`);
    await q.screenshot({ path: OUT + '35-voice-confirm.png', fullPage: true });
    await card.locator('[data-review-confirm]').click();
    check('and confirm in one tap', await until(() => status(uc) === 'completed|false'), status(uc));
    check('after that the squad mate can no longer open it', (await sign(ben, path)).status >= 400);
  });

  // ───────────────────────────── kept for 30 days ─────────────────────────────
  await part('deleted after 30 days', async () => {
    const young = challenge(ana, 'Three psalms', 'proof', 2);
    const youngPath = `${ana.id}/${young}/${Date.now()}.webm`;
    const up = await store(ana.tok, 'POST', `object/proofs/${youngPath}`, Buffer.alloc(900, 7), { 'Content-Type': 'audio/webm' });
    r = await rest(ana.tok, 'POST', 'proofs', { user_challenge_id: young, user_id: ana.id, kind: 'voice', file_path: youngPath, file_name: 'voice-note-9s.webm' });
    check('a recording can also be given without the page, under the same rules', up.status < 300 && r.status < 300, `${up.status} ${r.status} ${r.text.slice(0, 120)}`);
    await rpc(ana.tok, 'complete_challenge', { p_user_challenge_id: young });
    psql(`set session_replication_role = replica; update user_challenges set completed_at = now() - interval '31 days' where id='${kept.uc}'; update user_challenges set completed_at = now() - interval '29 days' where id='${young}'; set session_replication_role = default;`);
    r = await rpc(ana.tok, 'expired_voice_proofs', { p_limit: 10 });
    const r2 = await rpc(ana.tok, 'mark_voice_proofs_removed', { p_ids: [psql(`select id from proofs where user_challenge_id='${kept.uc}'`)] });
    check('members cannot list or mark recordings for deletion', r.status >= 400 && r2.status >= 400 && /^voice\|.+\.webm$/.test(proofs(kept.uc).replace(/\|voice-note-\ds\.webm/, '')), `${r.status} ${r2.status}`);
    const cron = await fetch(B + '/api/cron/notifications', { headers: { Authorization: 'Bearer test-cron-secret' } });
    check('the scheduled job runs', cron.status === 200, cron.status + ' ' + (await cron.text()).slice(0, 200));
    check('a recording 31 days after its challenge closed is deleted, and the proof remembers that', /\|no file$/.test(proofs(kept.uc)) && psql(`select (file_removed_at is not null)::text from proofs where user_challenge_id='${kept.uc}'`) === 'true' && psql(`select count(*) from storage.objects where bucket_id='proofs' and name='${kept.path}'`) === '0' && (await sign(ana, kept.path)).status >= 400, proofs(kept.uc));
    check('one at 29 days is kept', proofs(young).endsWith(youngPath) && (await sign(ana, youngPath)).status < 300);
    check('a recording on a challenge still running is never touched', psql(`select count(*) from proofs p join user_challenges uc on uc.id = p.user_challenge_id where p.kind='voice' and p.file_path is null and uc.status='active'`) === '0');
    await p.goto(B + `/challenges/${kept.uc}`); await p.waitForSelector('[data-voice-removed]');
    check('the finished challenge says so plainly, and keeps its points', /deleted 30 days after this challenge was closed, as promised/.test(await p.locator('[data-voice-removed]').innerText()) && (await p.locator('[data-proof-voice]').count()) === 0 && psql(`select count(*) from verifications where user_challenge_id='${kept.uc}'`) === '1');
    r = await rest(ana.tok, 'POST', 'proofs', { user_challenge_id: challenge(ana, 'No file', 'proof', 2), user_id: ana.id, kind: 'voice' });
    check('a voice proof with no recording is still refused', r.status >= 400, r.status);
    const exe = await store(ana.tok, 'POST', `object/proofs/${ana.id}/${young}/x.webm`, Buffer.alloc(900, 7), { 'Content-Type': 'video/mp4' });
    check('the proofs bucket takes recordings, not video', exe.status >= 400, exe.status);
  });

  // ───────────────────────────── other browsers, other languages ─────────────────────────────
  await part('Portuguese, and no microphone', async () => {
    const rui = await person('rui', 'Rui', 'pt-PT', true);
    const uc = challenge(rui, 'Três manhãs calmas', 'proof', 2);
    const q = rui.page;
    await q.goto(B + `/challenges/${uc}`); await q.waitForSelector('[data-voice-record]'); await q.waitForLoadState('networkidle');
    check('the button is in Portuguese', /Gravar uma nota de voz/.test(await q.locator('[data-quick-proof]').innerText()));
    await recordFor(q, 3300); await q.waitForSelector('[data-voice-ready]');
    const text = await q.locator('[data-voice-ready]').innerText();
    check('so is the recorder', /A tua nota de voz, 0:0[34]\. Ouve e depois usa-a\./.test(text) && /Usar como prova/.test(text) && /Gravar outra vez/.test(text) && /apagada 30 dias depois/.test(text), text);
    await q.locator('[data-voice-use]').click(); await q.waitForSelector('[data-proof-voice]', { timeout: 30000 });
    check('and the proof', /Nota de voz · 0:0[34]/.test(await q.locator('main').innerText()) && /Nota de voz adicionada como prova/.test(await q.locator('[data-proof-added]').innerText()));
    await rui.ctx.close();

    // A browser where the microphone is refused.
    const plain = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--deny-permission-prompts'] });
    const ctx = await plain.newContext({ viewport: { width: 1280, height: 900 }, storageState: await ben.ctx.storageState() });
    const page = await ctx.newPage();
    const mine = challenge(ben, 'Three walks', 'proof', 2);
    await page.goto(B + `/challenges/${mine}`); await page.waitForSelector('[data-voice-record]'); await page.waitForLoadState('networkidle');
    await page.locator('[data-voice-record]').click();
    check('when the microphone is refused, the person is told what to do', await until(async () => /could not use the microphone/.test(await page.locator('[data-voice-error]').innerText())), await page.locator('[data-quick-proof]').innerText().catch(() => ''));
    check('and the other ways to prove it are still there', (await page.locator('[data-proof-photo-input]').count()) === 1 && (await page.locator('#proof-kind').count()) === 1);
    await plain.close();
  });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
