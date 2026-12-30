// Challenge rhythm: grouped views, the 25/50/75% moments, animated XP and personal records.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 300) : '')); if (!c) fails++; };
const stamp = Date.now();
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, text, json }; };

const fs = require('fs');
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing")'), async (btn) => { await btn.click(); });
  const signup = async (pg, email, name) => {
    await pg.goto(B + '/signup'); await pg.fill('#email', email); await pg.fill('#password', 'correct-horse-9'); await pg.click('button[type=submit]');
    await pg.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}' where id='${id}'; update pillar_scores set score = 20 where user_id='${id}';`);
    return id;
  };
  const email = `p16_${stamp}@example.com`;
  const U = await signup(page, email, 'Mo');
  const tok = await token(email);
  const text = (sel) => page.locator(sel).innerText();
  const rpc = (t, fn, args) => rest(t, 'POST', 'rpc/' + fn, args ?? {});
  async function challenge(title, o = {}) {
    let r = await rest(tok, 'POST', 'challenges', { creator_id: U, title, pillars: o.pillars ?? ['mind'], difficulty: 1, cadence: o.cadence ?? 'weekly', target_value: o.target ?? 12, unit: o.unit ?? 'chapters', duration_days: o.duration ?? 30, proof_type: 'reflection', verification_level: 'self' });
    if (r.status !== 201) throw new Error('challenge ' + r.text);
    r = await rest(tok, 'POST', 'user_challenges', { user_id: U, challenge_id: r.json[0].id, status: 'active', visibility: 'private', start_date: o.start ?? day(-10), deadline: o.deadline ?? day(19) });
    if (r.status !== 201) throw new Error('uc ' + r.text);
    return r.json[0].id;
  }
  const log = (uc, amount, on) => psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${uc}', '${U}', ${amount}, '${on ?? day(0)}')`);
  const marks = (uc) => psql(`select coalesce(string_agg(percent::text, ',' order by percent), '') from challenge_moments where user_challenge_id='${uc}'`);

  // ───────────── grouped by rhythm
  const read = await challenge('Read twelve chapters');
  await challenge('Stretch every morning', { cadence: 'daily', target: 30, unit: 'mornings', pillars: ['body'] });
  await challenge('Review the month', { cadence: 'monthly', target: 2, unit: 'reviews', pillars: ['wealth'] });
  await challenge('Learn the language', { cadence: 'life', target: 100, unit: 'lessons' });
  await challenge('Run a spring race', { cadence: 'quarterly', target: 20, unit: 'runs', pillars: ['body'] });
  await page.goto(B + '/challenges'); await page.waitForSelector('[data-running-list]');
  const rows = await page.locator('[data-running-list] article').evaluateAll(els => els.map(e => e.getAttribute('data-running') + '|' + e.querySelector('h2').innerText + '|' + (e.querySelector('[data-quick-done], [data-complete-now]') ? 'tap' : 'none')));
  check('running challenges are one list, each on one line with its name and progress', rows.length === 5 && (await page.locator('[data-running-list] [role=progressbar]').count()) === 5 && (await page.locator('[data-horizon]').count()) === 0, rows.join(' ; '));
  check('what is open today comes first, each with its one tap', rows[0].endsWith('|tap') && !rows.slice(rows.findIndex(r => r.endsWith('|none')) < 0 ? rows.length : rows.findIndex(r => r.endsWith('|none'))).some(r => r.endsWith('|tap')), rows.join(' ; '));
  const lists = await page.evaluate(() => { const n = document.querySelector('nav[aria-label="Challenge lists"]'); const l = document.querySelector('[data-running-list]'); return (l.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) ? 'below' : 'above'; });
  check('the other lists sit under what is running', lists === 'below' && /Running/.test(await page.locator('nav[aria-label="Challenge lists"] [aria-current=page]').innerText()));
  await page.waitForLoadState('networkidle');
  const before = psql(`select count(*) from progress_logs where user_id='${U}'`);
  await page.locator('[data-running-list] article:has-text("Learn the language") [data-quick-done]').click();
  await page.waitForSelector('[data-running-list] [data-row-done]');
  check('one tap on a row logs today’s share without leaving the page', Number(psql(`select count(*) from progress_logs where user_id='${U}'`)) === Number(before) + 1 && /\/challenges$/.test(page.url()));
  check('nothing is pushed sideways', (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  await page.screenshot({ path: OUT + '16-challenges.png', fullPage: true });

  // ───────────── moments on the way
  check('no moment before any progress', marks(read) === '');
  log(read, 2);
  check('below a quarter nothing is recorded', marks(read) === '');
  log(read, 1);
  check('crossing 25% is recorded by the database', marks(read) === '25' && psql(`select reached_on from challenge_moments where user_challenge_id='${read}'`) === day(0));
  await page.goto(B + '/challenges/' + read); await page.waitForSelector('[data-moments]');
  check('the challenge page marks it', /A quarter of the way · today/.test(await text('[data-moment="25"]')) && (await page.locator('[data-moment]').count()) === 1);
  await page.goto(B + '/dashboard'); await page.waitForSelector('[data-today-moments]');
  check('Today mentions it once', /A quarter of the way on “Read twelve chapters”/.test(await text('[data-today-moments]')) && (await page.locator('[data-today-moments] li').count()) === 1);
  log(read, 7); // 10 of 12: past 50 and 75 in one step
  check('one large step records every mark it crosses', marks(read) === '25,50,75');
  await page.reload(); await page.waitForSelector('[data-today-moments]');
  check('Today shows only the furthest mark for a challenge', (await page.locator('[data-today-moments] li').count()) === 1 && /Three quarters done/.test(await text('[data-today-moments]')));
  check('a moment carries no pressure words', !/hurry|only|left|deadline|don’t stop|keep going or/i.test(await text('[data-today-moments]')));
  await page.screenshot({ path: OUT + '16-today-moment.png' });
  psql(`delete from progress_logs where user_challenge_id='${read}' and amount = 7`);
  check('removing a log does not erase a moment already reached', marks(read) === '25,50,75' && psql(`select progress::int from user_challenges where id='${read}'`) === '3');
  let r = await rest(tok, 'POST', 'challenge_moments', { user_challenge_id: read, user_id: U, percent: 25 });
  check('moments cannot be written from the app', r.status >= 400, r.status);
  r = await rest(tok, 'DELETE', `challenge_moments?user_challenge_id=eq.${read}`);
  check('or deleted', marks(read) === '25,50,75', r.status);
  // the one-off catch-up in the migration dates each mark from the logs
  const old = await challenge('Old habit', { target: 10, unit: 'sessions' });
  log(old, 3, day(-9)); log(old, 3, day(-6)); log(old, 2, day(-2));
  psql(`delete from challenge_moments`);
  const mig = fs.readFileSync(__dirname + '/../../../supabase/migrations/20261228000001_moments.sql', 'utf8');
  psql(mig.slice(mig.indexOf('insert into public.challenge_moments (user_challenge_id, user_id, percent, reached_on)'), mig.indexOf('-- ───────────────────────────── Personal records')));
  check('existing challenges get their marks dated from the logs', psql(`select string_agg(percent || '@' || reached_on, ' ' order by percent) from challenge_moments where user_challenge_id='${old}'`) === `25@${day(-9)} 50@${day(-6)} 75@${day(-2)}`, psql(`select string_agg(percent || '@' || reached_on, ' ' order by percent) from challenge_moments where user_challenge_id='${old}'`));

  // ───────────── completion: XP counts up to the real number
  const quick = await challenge('One essay', { target: 1, unit: 'essays', duration: 7 });
  log(quick, 1);
  await page.goto(B + '/challenges/' + quick);
  await page.click('button:has-text("Mark completed")');
  await page.waitForSelector('[data-xp-awarded]');
  const awarded = psql(`select xp_awarded from verifications where user_challenge_id='${quick}'`);
  check('the celebration carries the XP the database awarded', (await page.getAttribute('[data-xp-awarded]', 'data-xp-awarded')) === awarded && Number(awarded) > 0, awarded);
  await page.waitForFunction((n) => document.querySelector('[data-count-up]')?.textContent === `+${Number(n).toLocaleString('en-US')} XP`, awarded);
  check('the count-up lands exactly on it', (await text('[data-count-up]')) === `+${Number(awarded).toLocaleString('en-US')} XP`);
  check('screen readers get the final number at once', (await page.getAttribute('[data-xp-awarded] > span', 'aria-label')) === `+${Number(awarded).toLocaleString('en-US')} XP`);
  check('a first verification claims no record', (await page.locator('[data-new-records]').count()) === 0);
  await page.screenshot({ path: OUT + '16-completed.png' });

  // ───────────── personal records
  r = await rpc(tok, 'my_records');
  const rec = Object.fromEntries(r.json.map(x => [x.key, x]));
  check('records come from real rows', rec.week_xp.value === Number(awarded) && rec.month_verified.value === 1 && rec.longest.value === 7 && rec.longest.title === 'One essay' && rec.streak.value === 1 && rec.week_sessions.value >= 1, JSON.stringify(r.json).slice(0, 260));
  await page.goto(B + '/journey'); await page.waitForSelector('#numbers'); await page.waitForLoadState('networkidle');
  check('the numbers are folded away until asked for', !(await page.locator('[data-records]').isVisible()));
  await page.click('#numbers summary'); await page.waitForSelector('[data-records]');
  check('My Journey lists them', (await page.locator('[data-record]').count()) === 6 && /Measured against nobody but you/.test(await text('[data-records]')) && new RegExp(Number(awarded).toLocaleString('en-US') + ' XP').test(await text('[data-record="week_xp"]')));
  check('no record is about money or other people', !/\$|€|£|rank|beat|ahead of/i.test(await text('[data-records]')));
  // last week also had a verification and a little XP: finishing another now makes a 2-week streak and a best week
  psql(`update verifications set verified_at = now() - interval '7 days' where user_challenge_id='${quick}'; update xp_events set created_at = now() - interval '7 days' where user_id='${U}';`);
  const second = await challenge('Two essays', { target: 1, unit: 'essays', duration: 14 });
  log(second, 1);
  const rctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', storageState: await ctx.storageState() }); const rp = await rctx.newPage();
  await rp.addLocatorHandler(rp.locator('dialog[open] button:has-text("Keep climbing")'), async (btn) => { await btn.click(); });
  await rp.goto(B + '/challenges/' + second);
  await rp.click('button:has-text("Mark completed")');
  await rp.waitForSelector('[data-xp-awarded]');
  const awarded2 = psql(`select xp_awarded from verifications where user_challenge_id='${second}'`);
  check('with reduced motion the number is simply there', (await rp.locator('[data-count-up]').innerText()) === `+${Number(awarded2).toLocaleString('en-US')} XP`);
  const t = await rp.locator('[data-new-records]').innerText().catch(() => '');
  check('a real new best is named', /New personal record\. Longest streak: 2 weeks in a row/.test(t) && /Most XP in a week/.test(t), t);
  check('the streak bonus was applied by the database as before', psql(`select streak_bonus_pct from verifications where user_challenge_id='${second}'`) === '10' && Number(awarded2) > Number(awarded));
  r = await rpc(tok, 'my_records');
  check('the longest challenge is now the 14-day one', r.json.find(x => x.key === 'longest').value === 14 && r.json.find(x => x.key === 'streak').value === 2);

  // ───────────── other people
  const octx = await browser.newContext(); const op = await octx.newPage();
  const email2 = `p16b_${stamp}@example.com`; await signup(op, email2, 'Other'); const tok2 = await token(email2);
  r = await rpc(tok2, 'my_records');
  check('someone with nothing verified has no records', r.status === 200 && r.json.length === 0, r.text);
  r = await rest(tok2, 'GET', 'challenge_moments?select=percent');
  check('moments are private to their owner', r.status === 200 && r.json.length === 0);
  r = await fetch(`${API}/rest/v1/rpc/my_records`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: '{}' });
  check('signed-out visitors get nothing', r.status >= 400, r.status);

  // ───────────── phone
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState() }); const mp = await mctx.newPage();
  for (const path of ['/challenges', '/journey', '/challenges/' + read]) {
    await mp.goto(B + path); await mp.waitForSelector('main');
    check(`${path.slice(0, 12)} fits a phone`, (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  }

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
