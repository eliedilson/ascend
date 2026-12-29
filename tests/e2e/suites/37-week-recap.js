// Your week in ASCEND: the recap screen, the card to share, and one notification on Sunday evening.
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
  const fresh = async (tag, locale = 'en-US', mobile = false) => {
    const ctx = await browser.newContext(mobile ? { ...devices['Pixel 7'], locale } : { viewport: { width: 1280, height: 900 }, locale });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    return { ctx, page, email: `${tag}37${stamp}@example.com` };
  };
  const person = async (tag, name, locale = 'en-US', mobile = false) => {
    const who = await fresh(tag, locale, mobile);
    await who.page.goto(B + '/signup'); await who.page.fill('#email', who.email); await who.page.fill('#password', 'correct-horse-9'); await who.page.click('button[type=submit]'); await who.page.waitForURL('**/onboarding', { timeout: 60000 });
    who.id = psql(`select id from auth.users where email='${who.email}'`); who.tok = await token(who.email); who.name = name;
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', mission_statement='To keep climbing, one step at a time.' where id='${who.id}'`);
    return who;
  };
  const challenge = (who, title, pillars) => psql(`with ch as (insert into challenges (creator_id,title,description,pillars,difficulty,target_value,unit,duration_days,verification_level) values ('${who.id}','${title}','','${pillars}',2,3,'times',14,'self') returning id) insert into user_challenges (user_id, challenge_id, status, visibility, start_date, deadline, progress) select '${who.id}', id, 'active', 'private', current_date, current_date + 14, 0 from ch returning id`).split('\n')[0];
  const log = (who, uc, amount = 3) => psql(`insert into progress_logs (user_challenge_id, user_id, amount) values ('${uc}', '${who.id}', ${amount})`);
  const finish = async (who, uc) => { log(who, uc); const r = await rpc(who.tok, 'complete_challenge', { p_user_challenge_id: uc }); if (r.status >= 300) throw new Error('complete: ' + r.text); };
  // Moves a verified challenge, and what it earned, one week back.
  const lastWeek = (uc) => psql(`update verifications set verified_at = verified_at - interval '7 days' where user_challenge_id='${uc}'; update xp_events set created_at = created_at - interval '7 days' where user_challenge_id='${uc}'; update progress_logs set created_at = created_at - interval '7 days' where user_challenge_id='${uc}'`);
  const monday = psql(`select date_trunc('week', now() at time zone 'Africa/Luanda')::date`);
  const at = (offset) => psql(`select ((date_trunc('week', now() at time zone 'Africa/Luanda') + interval '${offset}') at time zone 'Africa/Luanda')::text`);
  const notices = (when) => Number(psql(`select recap_notices('${when}'::timestamptz)`));
  const recapNote = (id) => psql(`select coalesce(string_agg(title || ' / ' || body || ' / ' || link, ' | '), '') from notifications where user_id='${id}' and dedupe_key like 'recap:%'`);
  const text = (page, sel = 'main') => page.locator(sel).first().innerText();
  const png = (buf) => ({ ok: buf.subarray(1, 4).toString() === 'PNG', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

  const ana = await person('ana', 'Ana'), ben = await person('ben', 'Ben');
  const p = ana.page;
  const run = challenge(ana, 'Run three times', '{body}'), read = challenge(ana, 'Read and stretch', '{mind,body}'), old = challenge(ana, 'Call my sister', '{heart}');

  // ───────────────────────────── a quiet week ─────────────────────────────
  await part('a quiet week', async () => {
    await p.goto(B + '/journey'); await p.waitForSelector('[data-recap-link]');
    await p.locator('[data-recap-link]').click(); await p.waitForSelector('[data-recap]');
    check('My Journey leads to the week', new URL(p.url()).pathname === '/recap' && (await p.locator('[data-recap]').getAttribute('data-recap')) === monday);
    let s = await text(p);
    check('a week with nothing in it is met kindly', /Your week so far/.test(s) && /A quiet week\. Nothing is lost\./.test(s) && /takes away nothing you have earned/.test(s) && !/fail|missed|lost your/i.test(s), s.slice(0, 300));
    check('and there is nothing to share', (await p.locator('[data-share-card]').count()) === 0 && (await p.locator('[data-recap-quiet]').count()) === 1);
    log(ana, run, 1);
    await p.reload(); await p.waitForSelector('[data-recap]');
    check('work in motion is noticed', /You logged progress once this week\. Nothing is closed yet/.test(await text(p, '[data-recap-line]')));
  });

  // ───────────────────────────── a week with something in it ─────────────────────────────
  await part('the five facts', async () => {
    const path = `${ana.id}/${run}/${Date.now()}.jpg`;
    const JPEG = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d'); x.fillStyle = '#246'; x.fillRect(0, 0, 320, 240); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; }), 'base64');
    const up = await store(ana.tok, 'POST', `object/proofs/${path}`, JPEG, { 'Content-Type': 'image/jpeg' });
    const row = await rest(ana.tok, 'POST', 'proofs', { user_challenge_id: run, user_id: ana.id, kind: 'photo', file_path: path, file_name: 'photo.jpg' });
    if (up.status >= 300 || row.status >= 300) throw new Error('photo: ' + up.status + ' ' + row.text);
    await finish(ana, run); await finish(ana, read); await finish(ana, old); lastWeek(old);
    const xp = psql(`select sum(amount) from xp_events where user_id='${ana.id}' and user_challenge_id in ('${run}','${read}')`);
    await p.goto(B + '/recap'); await p.waitForSelector('[data-recap-facts]');
    const facts = (await text(p, '[data-recap-facts]')).replace(/\s+/g, ' ');
    check('challenges verified and XP earned are this week’s only', new RegExp(`Challenges verified 2 XP earned ${xp} `).test(facts) && Number(xp) > 0, facts + ' :: ' + xp);
    check('the streak counts the week before too', /Streak 2 weeks/.test(facts), facts);
    check('the pillar that moved most is named', (await p.locator('[data-recap-pillar]').getAttribute('data-recap-pillar')) === 'body' && /Moved most Physical/.test(facts), facts);
    check('each pillar that moved is drawn', /Physical[\s\S]*Intellectual/.test(await text(p, '[data-recap-pillars]')) && !/Social/.test(await text(p, '[data-recap-pillars]')));
    check('the line is written from the numbers', (await text(p, '[data-recap-line]')) === '2 weeks in a row with something verified. That is consistency.', await text(p, '[data-recap-line]'));
    const list = await text(p, '[data-recap-challenges]');
    check('what was verified is listed, without last week’s', /Run three times/.test(list) && /Read and stretch/.test(list) && !/Call my sister/.test(list), list);
    check('one proof photo from the week is shown, to its owner', (await p.locator('[data-recap-photo] img').count()) === 1 && /only you can see it here/i.test(await text(p, '[data-recap-photo]')) && await until(() => p.locator('[data-recap-photo] img').evaluate((i) => i.complete && i.naturalWidth === 320)));
    await p.screenshot({ path: OUT + '37-recap.png', fullPage: true });
  });

  await part('the card to share', async () => {
    check('nothing is drawn until it is asked for', (await p.locator('[data-card-image]').count()) === 0);
    let s = await text(p);
    check('the page says what the card shows and what it never shows', /It never shows money, proof or the titles of your challenges\./.test(s) && /your level \(Explorer\)/.test(s), s.slice(-400));
    await p.waitForLoadState('networkidle');
    await p.locator('[data-card-show]').click();
    check('the card is a picture sized for a status or a story', await until(() => p.locator('[data-card-image]').evaluate((i) => i.complete && i.naturalWidth === 1080 && i.naturalHeight === 1920), 30000));
    check('by default it carries no points and no pillar', (await p.locator('[data-card-image]').getAttribute('src')) === `/recap/card?week=${monday}` && !(await p.locator('[data-card-detail]').isChecked()));
    const plain = await p.request.get(B + `/recap/card?week=${monday}`), full = await p.request.get(B + `/recap/card?week=${monday}&detail=1`);
    const a = png(await plain.body()), b = png(await full.body());
    check('it is a PNG of 1080 × 1920', plain.status() === 200 && plain.headers()['content-type'] === 'image/png' && a.ok && a.w === 1080 && a.h === 1920 && /no-store/.test(plain.headers()['cache-control'] || ''), `${plain.status()} ${a.w}x${a.h}`);
    check('ticking the box adds the points and the pillar', b.ok && !(await plain.body()).equals(await full.body()));
    await p.locator('[data-card-detail]').check();
    check('the page then asks for that version', (await p.locator('[data-card-image]').getAttribute('src')) === `/recap/card?week=${monday}&detail=1` && (await p.locator('[data-card-download]').getAttribute('href')) === `/recap/card?week=${monday}&detail=1` && (await p.locator('[data-card-download]').getAttribute('download')) === `ascend-${monday}.png`);
    require('fs').writeFileSync(OUT + '37-card.png', await plain.body()); require('fs').writeFileSync(OUT + '37-card-detail.png', await full.body());
    const out = await fresh('out');
    const stranger = await out.page.request.get(B + `/recap/card?week=${monday}`);
    check('nobody signed out gets a card', !/image\/png/.test(stranger.headers()['content-type'] || '') && /\/login/.test(stranger.url()), stranger.url());
    await out.ctx.close();
  });

  await part('other weeks, other people', async () => {
    await p.locator('[data-recap-previous]').click(); await p.waitForFunction((m) => document.querySelector('[data-recap]')?.getAttribute('data-recap') !== m, monday);
    const s = await text(p);
    check('the week before has its own numbers', /Your week in ASCEND/.test(s) && /Call my sister/.test(s) && !/Run three times/.test(s) && /Challenges verified\s*1/.test(s) && /Streak\s*1 week/.test(s), s.slice(0, 400));
    check('and a way forward again', (await p.locator('[data-recap-next]').count()) === 1);
    await p.goto(B + '/recap?week=2099-01-05'); await p.waitForSelector('[data-recap]');
    check('a week that has not happened shows this one', (await p.locator('[data-recap]').getAttribute('data-recap')) === monday && (await p.locator('[data-recap-next]').count()) === 0);
    await p.goto(B + '/recap?week=%3Cscript%3E'); await p.waitForSelector('[data-recap]');
    check('a nonsense week shows this one', (await p.locator('[data-recap]').getAttribute('data-recap')) === monday);
    let r = await rpc(ben.tok, 'week_recap', {});
    check('someone else sees only their own week', r.status < 300 && r.data.verified === 0 && r.data.xp === 0 && r.data.challenges.length === 0 && r.data.photo === null, r.text.slice(0, 200));
    r = await rpc(null, 'week_recap', {});
    check('a visitor gets nothing', r.status >= 400);
    r = await rpc(ana.tok, 'recap_notices', {});
    check('members cannot send the Sunday notices themselves', r.status >= 400);
  });

  // ───────────────────────────── Sunday evening ─────────────────────────────
  await part('one notification, on Sunday evening', async () => {
    const cy = await person('cy', 'Cy'), dee = await person('dee', 'Dee'), eve = await person('eve', 'Eve', 'pt-PT', true), gus = await person('gus', 'Gus');
    const c1 = challenge(cy, 'Walk', '{body}'); log(cy, c1, 1); psql(`update progress_logs set created_at = now() - interval '10 days' where user_challenge_id='${c1}'`);
    const d1 = challenge(dee, 'Swim', '{body}'); await finish(dee, d1); psql(`insert into breaks (user_id, kind, started_on, until_on) values ('${dee.id}', 'break', current_date, current_date + 14)`);
    const e1 = challenge(eve, 'Ler um livro', '{mind}'); await finish(eve, e1);
    const g1 = challenge(gus, 'Long ago', '{body}'); log(gus, g1, 1); psql(`update progress_logs set created_at = now() - interval '40 days' where user_challenge_id='${g1}'`);
    const mine = () => Number(psql(`select count(*) from notifications where dedupe_key like 'recap:%' and user_id in ('${[ana, ben, cy, dee, eve, gus].map((w) => w.id).join("','")}')`));
    psql(`delete from notifications where dedupe_key like 'recap:%'`);
    check('nothing goes out midweek', notices(at('2 days 12 hours')) === 0);
    check('nor on Sunday before six in the evening, Luanda time', notices(at('6 days 17 hours 55 minutes')) === 0 && recapNote(ana.id) === '');
    const sent = notices(at('6 days 18 hours 5 minutes'));
    check('at six it does', sent >= 3 && mine() === 3 && recapNote(ana.id) === `Your week in ASCEND is ready / 2 challenges verified this week. See your week, and share it if you like. / /recap?week=${monday}`, sent + ' ' + recapNote(ana.id));
    check('one verified challenge is said in the singular', /^Your week in ASCEND is ready \/ 1 challenge verified this week\./.test(recapNote(eve.id)), recapNote(eve.id));
    check('a quiet week after recent work gets a kind word, not a push', recapNote(cy.id) === `Your week in ASCEND / A quiet week is part of the climb too. See where you stand before the next one starts. / /recap?week=${monday}`, recapNote(cy.id));
    check('someone on a break hears nothing', recapNote(dee.id) === '');
    check('someone who has been away for weeks is not called back', recapNote(gus.id) === '' && recapNote(ben.id) === '');
    check('there is no follow-up: a second run sends nothing', notices(at('6 days 19 hours')) === 0 && notices(at('6 days 23 hours 30 minutes')) === 0 && notices(at('7 days 7 hours')) === 0 && psql(`select count(*) from notifications where user_id='${ana.id}' and dedupe_key like 'recap:%'`) === '1');
    psql(`delete from notifications where dedupe_key like 'recap:%'`);
    check('if Sunday’s run was missed, Monday morning’s sends it once', notices(at('7 days 7 hours')) >= 3 && mine() === 3 && recapNote(ana.id).endsWith(`/recap?week=${monday}`) && notices(at('7 days 9 hours')) === 0, recapNote(ana.id));
    check('and Tuesday is too late to bother anyone', (() => { psql(`delete from notifications where dedupe_key like 'recap:%'`); return notices(at('8 days 7 hours')) === 0; })());
    const cron = await fetch(B + '/api/cron/notifications', { headers: { Authorization: 'Bearer test-cron-secret' } });
    check('the scheduled job runs with the recap in it', cron.status === 200, cron.status + ' ' + (await cron.text()).slice(0, 200));

    // The notification and the page, in Portuguese, on a phone.
    psql(`delete from notifications where dedupe_key like 'recap:%'`); notices(at('6 days 18 hours 5 minutes'));
    const q = eve.page;
    await q.goto(B + '/notifications'); await q.waitForSelector('main');
    let s = await text(q);
    check('the notification is in Portuguese', /A tua semana no ASCEND está pronta/.test(s) && /1 desafio verificado esta semana\. Vê a tua semana e partilha-a, se quiseres\./.test(s), s.slice(0, 400));
    await q.locator('a:has-text("A tua semana no ASCEND está pronta")').first().click(); await q.waitForSelector('[data-recap]');
    s = await text(q);
    check('it opens that week', new URL(q.url()).search === `?week=${monday}` && /Desafios verificados\s*1/.test(s) && /Pontos ganhos/.test(s) && /Sequência\s*1 semana/.test(s) && /Um desafio verificado faz uma semana a sério/.test(s), s.slice(0, 500));
    check('nothing on it is left in English', !/Your week|XP earned|Share your week|Moved most|Download|See the card|verified/.test(s), s);
    check('the page fits a phone', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await q.waitForTimeout(1500); await q.screenshot({ path: OUT + '37-recap-pt-phone.png', fullPage: true });
    const card = await q.request.get(B + `/recap/card?week=${monday}&detail=1`);
    check('the Portuguese card is drawn too', card.status() === 200 && png(await card.body()).ok);
    require('fs').writeFileSync(OUT + '37-card-pt.png', await card.body());

    await dee.page.goto(B + '/recap'); await dee.page.waitForSelector('[data-recap]');
    s = await text(dee.page);
    check('on a break the page says the streak is held', /You are on a break and your streak is held\./.test(s), s.slice(0, 300));
    for (const who of [cy, dee, eve, gus]) await who.ctx.close();
  });

  await part('one message about the week', async () => {
    psql(`update user_challenges set created_at = now() - interval '70 days' where user_id='${ana.id}'`);
    psql(`delete from notifications where user_id='${ana.id}' and (title like 'Your weekly report%' or title like 'Your monthly report%')`);
    psql(`select public.generate_due_notifications('${ana.id}', date_trunc('week', current_date)::date)`);
    psql(`select public.generate_due_notifications('${ana.id}', (date_trunc('week', current_date) + interval '3 days')::date)`);
    check('the Monday “weekly report is ready” notice is no longer sent', psql(`select count(*) from notifications where user_id='${ana.id}' and title='Your weekly report is ready'`) === '0');
    check('the monthly report is still announced', psql(`select count(*) from notifications where user_id='${ana.id}' and title='Your monthly report is ready'`) === '1');
    check('the week is told once, by the recap', psql(`select count(*) from notifications where user_id='${ana.id}' and dedupe_key like 'recap:%' and created_at > now() - interval '1 hour'`) === '1');
    await ana.page.goto(B + '/recap'); await ana.page.waitForSelector('[data-recap-report]');
    check('the recap links to the weekly report and its three priorities', (await ana.page.locator('[data-recap-report]').getAttribute('href')) === '/coach?tab=reports');
  });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
