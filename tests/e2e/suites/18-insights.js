// Coach patterns: observations counted from the person's own rows, each with its evidence.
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
  const email = `p18_${stamp}@example.com`;
  const U = await signup(page, email, 'Ines');
  const tok = await token(email);
  const text = (sel) => page.locator(sel).innerText();
  const rpc = (t, fn, args) => rest(t, 'POST', 'rpc/' + fn, args ?? {});
  async function challenge(title, o = {}) {
    let r = await rest(tok, 'POST', 'challenges', { creator_id: U, title, pillars: o.pillars ?? ['mind'], difficulty: 1, cadence: 'weekly', target_value: o.target ?? 40, unit: 'sessions', duration_days: o.duration ?? 60, proof_type: 'reflection', verification_level: 'self' });
    if (r.status !== 201) throw new Error('challenge ' + r.text);
    r = await rest(tok, 'POST', 'user_challenges', { user_id: U, challenge_id: r.json[0].id, status: 'active', visibility: 'private', start_date: o.start ?? day(-30), deadline: o.deadline ?? day(30) });
    if (r.status !== 201) throw new Error('uc ' + r.text);
    return r.json[0].id;
  }
  const log = (uc, on) => psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${uc}', '${U}', 1, '${on}')`);
  const open = async () => { await page.goto(B + '/coach?tab=patterns'); await page.waitForSelector('[data-patterns]'); };
  const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
  const todayName = WEEKDAYS[new Date().getUTCDay()];

  // ───────────── nothing to say yet
  await open();
  check('the coach has a Patterns tab', (await page.locator('nav[aria-label="Coach sections"] a[aria-current="page"]').innerText()) === 'Patterns');
  let t = await text('[data-patterns]');
  check('with no history it says so instead of guessing', /nothing honest to say/.test(t) && (await page.locator('[data-insight]').count()) === 0);
  check('it states that no AI is involved and nothing changes by itself', /No AI is involved, nothing is guessed/.test(t) && /nothing changes unless you change it/.test(t));
  const study = await challenge('Study most days');
  for (const d of [0, -1, -2]) log(study, day(d));
  await open();
  check('a handful of sessions is still not enough', /You have logged 3 sessions/.test(await text('[data-patterns]')) && (await page.locator('[data-insight="best_day"]').count()) === 0);

  // ───────────── enough to see a pattern
  for (const d of [-3, -7, -14, -20, -21, -28]) log(study, day(d));
  const quiet = await challenge('Evening reflection', { pillars: ['spirit'] });
  await open();
  t = await text('[data-insight="best_day"]');
  check('the strongest day is counted from the logs', new RegExp(`${todayName} are your strongest day`).test(t) && new RegExp(`5 of your 9 logged sessions landed on ${todayName}`).test(t), t.replace(/\n+/g, ' / '));
  t = await text('[data-insight="momentum"]');
  check('the last fortnight is compared with the one before', /5 sessions in the last two weeks, up from 3 in the two before/.test(t), t.replace(/\n+/g, ' / '));
  t = await text('[data-insight="quiet_pillar"]');
  check('a running pillar with nothing logged for three weeks is noticed, kindly', /Spiritual has gone quiet/.test(t) && /Evening reflection/.test(t) && /pausing it is a fair choice/.test(t) && !/fail|lazy|behind|neglect|should have/i.test(t), t.replace(/\n+/g, ' / '));
  check('it links to the challenge', (await page.locator(`[data-insight="quiet_pillar"] a[href="/challenges/${quiet}"]`).count()) === 1);
  check('every insight says what it is based on', (await page.locator('[data-insight]').count()) === (await page.locator('[data-insight] [data-insight-basis]').count()) && /Based on: Sessions you logged in the last 8 weeks, counted by weekday/.test(await text('[data-insight="best_day"]')));
  await page.screenshot({ path: OUT + '18-patterns.png', fullPage: true });

  // ───────────── pausing or a break answers the quiet pillar
  await rpc(tok, 'pause_challenge', { p_user_challenge_id: quiet });
  await open();
  check('a paused challenge is no longer called quiet', (await page.locator('[data-insight="quiet_pillar"]').count()) === 0);
  await rpc(tok, 'resume_challenge', { p_user_challenge_id: quiet });
  await rpc(tok, 'start_break', { p_days: 7 });
  await open();
  check('nor is anything during a break', (await page.locator('[data-insight="quiet_pillar"]').count()) === 0);
  await rpc(tok, 'end_break');

  // ───────────── finish rates and proof need history
  check('with nothing finished there is no finish-rate or proof insight', (await page.locator('[data-insight="finish_length"], [data-insight="proof"]').count()) === 0);
  for (const n of [1, 2, 3, 4]) {
    const id = await challenge('Short sprint ' + n, { target: 1, duration: 7, start: day(0), deadline: day(6) });
    log(id, day(0));
    const r = await rpc(tok, 'complete_challenge', { p_user_challenge_id: id });
    if (r.status >= 300) throw new Error(r.text);
  }
  for (const n of [1, 2]) {
    const id = await challenge('Long haul ' + n, { duration: 90, start: day(0), deadline: day(89) });
    const r = await rest(tok, 'PATCH', `user_challenges?id=eq.${id}`, { status: 'abandoned' });
    if (r.status >= 300) throw new Error(r.text);
  }
  await open();
  t = await text('[data-insight="finish_length"]');
  check('finish rate by length uses every closed challenge', /You finish challenges of two weeks or less more often/.test(t) && /completed 4 of 4 challenges of two weeks or less, and 0 of 2 longer ones/.test(t), t.replace(/\n+/g, ' / '));
  t = await text('[data-insight="proof"]');
  check('how wins were verified is counted', /Most of your wins are self-verified/.test(t) && /0 of your 4 verified challenges had proof or peer review/.test(t), t.replace(/\n+/g, ' / '));
  check('no insight uses shame or pressure', !/overdue|hurry|you failed|lazy|disappoint|last chance|don’t lose/i.test(await text('[data-patterns]')));

  // ───────────── other people
  const octx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const op = await octx.newPage();
  await signup(op, `p18b_${stamp}@example.com`, 'Other');
  await op.goto(B + '/coach?tab=patterns'); await op.waitForSelector('[data-patterns]');
  check('another person sees none of this', (await op.locator('[data-insight]').count()) === 0);

  // ───────────── phone and reduced motion
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState(), reducedMotion: 'reduce' }); const mp = await mctx.newPage();
  await mp.goto(B + '/coach?tab=patterns'); await mp.waitForSelector('[data-insight]');
  check('patterns fit a phone', (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  check('with reduced motion nothing animates in', (await mp.evaluate(() => getComputedStyle(document.querySelector('[data-insight]')).animationName)) === 'none');
  check('with motion allowed the list arrives in sequence', (await page.evaluate(() => getComputedStyle(document.querySelector('[data-insight]')).animationName)) === 'rise-in');

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
