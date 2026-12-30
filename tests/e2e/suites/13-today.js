// Mission Control's Today panel, the renamed pillars, and colour kept to the progression screen.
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
  const email = `p13_${stamp}@example.com`;
  await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
  await page.waitForURL('**/onboarding');
  const U = psql(`select id from auth.users where email='${email}'`);
  psql(`update profiles set onboarding_completed_at = now(), display_name='Tess' where id='${U}'; update pillar_scores set score = 20 where user_id='${U}'; update pillar_scores set score = 4 where user_id='${U}' and pillar='wealth';`);
  const tok = await token(email);
  const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { let v = false; try { v = await fn(); } catch {} if (v) return v; if (Date.now() > end) return false; await new Promise((r) => setTimeout(r, 250)); } };
  const open = async () => { await page.goto(B + '/dashboard'); await page.waitForSelector('[data-today]'); };
  const text = (sel) => page.locator(sel).innerText();
  // a real challenge, created through the same tables and rules the app uses
  async function challenge(title, o = {}) {
    let r = await rest(tok, 'POST', 'challenges', { creator_id: U, title, pillars: o.pillars ?? ['body'], difficulty: 1, cadence: o.cadence ?? 'weekly', target_value: o.target ?? 10, unit: o.unit ?? 'sessions', duration_days: o.duration ?? 30, proof_type: 'reflection', verification_level: 'self' });
    if (r.status !== 201) throw new Error('challenge ' + r.text);
    r = await rest(tok, 'POST', 'user_challenges', { user_id: U, challenge_id: r.json[0].id, status: 'active', visibility: 'private', start_date: o.start ?? day(0), deadline: o.deadline ?? day(29) });
    if (r.status !== 201) throw new Error('uc ' + r.text);
    return r.json[0].id;
  }
  const log = (uc, amount, on) => psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${uc}', '${U}', ${amount}, '${on}')`);

  // ───────────── nothing running yet
  await open();
  check('with nothing active, Today says so and offers a start', (await text('[data-today-headline]')) === 'Nothing is running yet.' && (await page.locator('[data-today-next="none"] a[href="/challenges/new"]').count()) === 1 && (await page.locator('[data-today-next="none"] a[href="/challenges/suggest"]').count()) === 1);
  check('AI proposals are described as needing approval', /nothing starts until you approve it/.test(await text('[data-today-next="none"]')));
  let t = await text('[data-today-balance]');
  check('the balance note names the lowest pillar by its new name', /Financial is your lowest pillar at 4/.test(t) && /Nothing active builds it yet/.test(t), t);
  t = await text('[data-today-week]');
  check('an empty week reads as a fresh start, not a failure', /A new week/.test(t) && !/missed|failed|behind|lost/i.test(t), t.replace(/\n+/g, ' / '));
  check('the week shows seven days with today marked', (await page.locator('[data-today-week] [data-day]').count()) === 7 && (await page.locator('[data-today-week] [data-day].ring-2').count()) === 1);

  // ───────────── a daily mission
  const daily = await challenge('Walk every day', { cadence: 'daily', target: 30, unit: 'walks' });
  await open();
  check('a daily challenge not yet logged is the one thing to do', (await text('[data-today-headline]')) === 'One thing to do today' && (await page.locator('[data-today-next="log_today"]').count()) === 1);
  t = await text('[data-today-next]');
  check('the next mission says what and why', /Walk every day/.test(t) && /Daily · not logged yet today · 30 walks to go/.test(t), t.replace(/\n+/g, ' / '));
  check('with no dream linked it names the pillar it builds', (await page.locator('[data-today-toward="pillar"]').count()) === 1 && /Builds your Physical pillar, now at 20/.test(t), t.replace(/\n+/g, ' / '));
  check('one tap offers one day’s share', (await page.locator('[data-today-next] [data-done-today]').getAttribute('data-done-today')) === '1' && /Done today · 1 walks/.test(t) && (await page.locator(`#today-log-${daily}`).count()) === 0);
  await page.screenshot({ path: OUT + '13-today.png' });
  await page.click('[data-today-next] [data-done-today]');
  await page.waitForFunction(() => document.querySelector('[data-today-headline]')?.textContent.startsWith('Done for today'));
  check('logging from Today is stored for today', psql(`select amount::int || '|' || logged_on from progress_logs where user_challenge_id='${daily}'`) === `1|${day(0)}` && psql(`select progress::int from user_challenges where id='${daily}'`) === '1');
  t = await text('[data-today]');
  check('once logged, Today says the day is yours', /Done for today\. The rest of the day is yours\./.test(t) && /not from time spent in here/.test(t));
  check('the logged mission is ticked off', (await page.locator('[data-today-item="done_today"]').count()) === 1 && /Logged 1 walks today · 29 walks to go/.test(await text('[data-today-list]')));
  check('the week counts the session and marks today', (await text('[data-week="sessions"]')) === '1' && (await page.locator('[data-today-week] [data-day="active"].ring-2').count()) === 1);

  // ───────────── pace, order, and the long-term link
  const behind = await challenge('Read twelve chapters', { pillars: ['mind'], target: 12, unit: 'chapters', start: day(-20), deadline: day(9) });
  log(behind, 2, day(-18));
  const steady = await challenge('Save a little each week', { pillars: ['wealth'], target: 4, unit: 'deposits', start: day(-1), deadline: day(27) });
  await open();
  check('a challenge behind its own pace comes first, without alarm words', (await page.locator('[data-today-next="catch_up"]').count()) === 1 && /Read twelve chapters/.test(await text('[data-today-next]')) && /10 chapters to go · 9 days left · a little behind your own pace/.test(await text('[data-today-next]')), (await text('[data-today-next]')).replace(/\n+/g, ' / '));
  await page.click('[data-today-next] [data-other-amount]');
  check('“Other amount” opens the field, with what is left spread over the days left', (await page.inputValue(`#today-log-${behind}`)) === '1');
  check('an on-pace challenge is listed but not counted as due', /Save a little each week/.test(await text('[data-today-list]')) && (await page.locator('[data-today-item="on_pace"]').count()) === 1 && (await text('[data-today-headline]')) === 'One thing to do today');
  check('once a low pillar is covered the balance note says so', /Financial is your lowest pillar at 4\. One of your active challenges is building it\./.test((await text('[data-today-balance]')).replace(/\s+/g, ' ')));
  const dream = psql(`insert into dreams (user_id, title, category) values ('${U}', 'Open my own bookshop', 'business') returning id`).split('\n')[0];
  const ms = psql(`insert into dream_milestones (dream_id, user_id, percent, title) values ('${dream}', '${U}', 25, 'Learn the trade') returning id`).split('\n')[0];
  psql(`insert into dream_milestone_challenges (milestone_id, user_challenge_id, user_id) values ('${ms}', '${behind}', '${U}')`);
  await open();
  t = await text('[data-today-next]');
  check('a linked challenge shows the dream it builds toward', (await page.locator('[data-today-toward="dream"]').count()) === 1 && /Builds toward Open my own bookshop · the 25% milestone/.test(t.replace(/\s+/g, ' ')) && (await page.locator(`[data-today-next] a[href="/dreams/${dream}"]`).count()) === 1, t.replace(/\n+/g, ' / '));

  // ───────────── ready to complete, then verified
  const quick = await challenge('One long run', { target: 1, unit: 'run' });
  log(quick, 1, day(0));
  await open();
  check('a challenge that reached its target is first, with the way to finish it', (await page.locator('[data-today-next="complete"]').count()) === 1 && /Target reached\. It is ready to complete\./.test(await text('[data-today-next]')) && (await page.locator('[data-today-next] [data-complete-now]').count()) === 1 && (await page.locator('[data-today-next] a:has-text("Add proof and complete")').count()) === 0);
  await page.waitForLoadState('networkidle');
  await page.click('[data-complete-now]'); await page.waitForURL(`**/challenges/${quick}`);
  let r = { status: 200 };
  check('one tap completes a self-verified challenge, through the app’s own rule', psql(`select status from user_challenges where id='${quick}'`) === 'completed' && Number(psql(`select coalesce(sum(amount), 0) from xp_events where user_id='${U}'`)) > 0, psql(`select status from user_challenges where id='${quick}'`));
  {
    const made = await rest(tok, 'POST', 'challenges', { creator_id: U, title: 'Run with a photo', pillars: ['body'], difficulty: 1, cadence: 'weekly', target_value: 1, unit: 'run', duration_days: 30, proof_type: 'photo', verification_level: 'proof' });
    const cid = made.json[0].id;
    const uc = await rest(tok, 'POST', 'user_challenges', { user_id: U, challenge_id: cid, status: 'active', visibility: 'private', start_date: day(0), deadline: day(30) });
    const pid = uc.json[0].id; log(pid, 1, day(0));
    await open();
    check('a challenge that needs proof still goes through its proof, not one tap', (await page.locator(`[data-today] a[href="/challenges/${pid}"]:has-text("Add proof and complete")`).count()) >= 1 && (await page.locator(`[data-today-next="complete"] [data-complete-now]`).count()) === 0, await text('[data-today-next]'));
    psql(`delete from challenges where id='${cid}'`);
  }
  await open();
  const xp = psql(`select coalesce(sum(amount), 0) from xp_events where user_id='${U}'`);
  check('the week shows what was verified and the XP it earned', (await text('[data-week="verified"]')) === '1' && Number(xp) > 0 && (await text('[data-week="xp"]')).replace(/,/g, '') === xp, (await text('[data-today-week]')).replace(/\n+/g, ' / '));

  // ───────────── a challenge past its date is a decision, not a to-do
  const late = await challenge('Finish the old course', { start: day(-40), deadline: day(-3) });
  await open();
  t = await text('[data-today-attention]');
  check('a challenge past its date is listed as a decision', /“Finish the old course” is past the date you set\. Nothing closes on its own\./.test(t) && (await page.locator(`[data-today-attention] a[href="/challenges/${late}"]`).count()) === 1, t);
  check('it is not among today’s missions', !/Finish the old course/.test(await text('[data-today-next]')) && !/Finish the old course/.test(await text('[data-today-list]')));
  const all = await text('[data-today]');
  check('Today uses no shame or pressure words', !/overdue|urgent|hurry|don’t lose|you failed|last chance|streak at risk/i.test(all), all.match(/overdue|urgent|hurry|don’t lose|you failed|last chance/i));
  await page.screenshot({ path: OUT + '13-today-full.png', fullPage: true });

  // ───────────── quick log refuses nonsense
  if (!(await page.locator(`#today-log-${behind}`).count())) await page.click('[data-today-next] [data-other-amount]');
  await page.fill(`#today-log-${behind}`, '0');
  check('zero cannot be logged', await page.locator('[data-today-next] button[type=submit]').isDisabled());

  // ───────────── someone else sees nothing of this
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p2 = await ctx2.newPage();
  const email2 = `p13b_${stamp}@example.com`;
  await p2.goto(B + '/signup'); await p2.fill('#email', email2); await p2.fill('#password', 'correct-horse-9'); await p2.click('button[type=submit]'); await p2.waitForURL('**/onboarding');
  psql(`update profiles set onboarding_completed_at = now() where id=(select id from auth.users where email='${email2}')`);
  await p2.goto(B + '/dashboard'); await p2.waitForSelector('[data-today]');
  check('another member’s Today shows none of it', !/Read twelve chapters|bookshop|Walk every day/.test(await p2.locator('main').innerText()) && (await p2.locator('[data-week="sessions"]').innerText()) === '0');
  const tok2 = await token(email2);
  r = await rest(tok2, 'POST', 'progress_logs', { user_challenge_id: behind, user_id: U, amount: 5, logged_on: day(0) });
  check('another member cannot log on these challenges', r.status >= 400 && psql(`select count(*) from progress_logs where user_challenge_id='${behind}'`) === '1', r.status);

  // ───────────── new pillar names everywhere, colour only on the progression screen
  const names = ['Financial', 'Physical', 'Intellectual', 'Spiritual', 'Social', 'Lifestyle'];
  const radar = await page.locator('svg text').allTextContents();
  check('the Life Radar uses the new short names', names.every(n => radar.includes(n)), radar.join(','));
  await page.goto(B + '/challenges/new?full=1'); await page.waitForSelector('#title');
  t = await page.locator('main').innerText();
  check('the challenge form offers the new pillar names', names.every(n => t.includes(n)) && !/\b(Wealth|Body|Mind|Heart)\b/.test(t), t.match(/\b(Wealth|Body|Mind|Heart)\b/));
  await ctx.newPage().then(async (v) => { await v.goto(B + '/journey'); await v.waitForSelector('h1'); const j = await v.locator('main').innerText();
    check('My Journey lists the pillars by their full new names', ['Financial', 'Physical', 'Intellectual', 'Spiritual', 'Social & Emotional', 'Lifestyle & Freedom'].every(n => j.includes(n)), j.slice(0, 200));
    const coloured = await v.evaluate(() => [...document.querySelectorAll('main .bar-fill[data-pillar-fill]')].map(e => getComputedStyle(e).backgroundColor));
    const P = ['rgb(242, 184, 75)', 'rgb(255, 122, 102)', 'rgb(164, 139, 255)', 'rgb(79, 209, 232)', 'rgb(255, 126, 182)', 'rgb(74, 222, 128)'];
    await v.waitForSelector('main svg text');   // the radar draws once the page has measured itself
    const fills = await v.evaluate(() => [...document.querySelectorAll('main svg text')].map(e => getComputedStyle(e).fill));
    check('on My Journey every pillar’s bar is in the one blue, and the names on the Life Radar stay muted', coloured.length >= 12 && !coloured.some(c => P.includes(c)) && new Set(coloured).size === 1 && fills.length >= 6 && !fills.some(c => P.includes(c)), coloured.slice(0, 3).join(' ') + ' / ' + fills.slice(0, 2).join(' '));
    const loud = await v.evaluate((rgb) => [...document.querySelectorAll('main svg, main [data-badge-tile]')].filter(e => { const c = getComputedStyle(e); return rgb.includes(c.color) || rgb.includes(c.borderTopColor) || rgb.includes(c.stroke); }).length, ['rgb(242, 184, 75)', 'rgb(255, 122, 102)', 'rgb(164, 139, 255)', 'rgb(79, 209, 232)', 'rgb(255, 126, 182)', 'rgb(74, 222, 128)']);
    check('icons and badges on My Journey are muted', loud === 0 && (await v.locator('[data-badge-tile]').count()) > 0, loud);
    await v.goto(B + '/challenges'); await v.waitForSelector('nav[aria-label="Challenge lists"]');
    const bar = await v.evaluate(() => { const n = document.querySelector('nav[aria-label="Challenge lists"]'); const c = getComputedStyle(n); return c.overflowY + '|' + c.scrollbarWidth + '|' + (n.offsetHeight - n.clientHeight); });
    check('tab bars show no scrollbar', bar === 'hidden|none|1' || bar === 'hidden|none|0', bar);
    // moving between pages: a line while the next one loads, and the page fades in when it is there
    check('each page of the app arrives inside the fading wrapper', (await v.locator('main > .page-in, main .page-in').count()) >= 1 && (await v.evaluate(() => getComputedStyle(document.querySelector('.page-in')).animationName)) === 'page-in');
    const slow = (pg) => pg.route(/\/challenges\?tab=drafts/, async (r) => { await new Promise((ok) => setTimeout(ok, 900)); await r.continue().catch(() => {}); });
    await v.waitForLoadState('networkidle'); await slow(v);
    await v.click('nav[aria-label="Challenge lists"] a[href="/challenges?tab=drafts"]');
    await v.waitForSelector('[data-nav-progress]:visible');
    const line = await v.evaluate(() => { const e = [...document.querySelectorAll('[data-nav-progress]')].find((x) => x.offsetParent !== null || getComputedStyle(x).display !== 'none'); const r = e.getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), vw: innerWidth, anim: getComputedStyle(e.firstElementChild).animationName }; });
    check('while the next page loads a thin moving line shows', line.h === 2 && line.w === line.vw && line.anim === 'nav-progress', JSON.stringify(line));
    await v.waitForURL('**/challenges?tab=drafts'); await v.waitForSelector('[data-nav-progress]', { state: 'detached' });
    check('and it is gone once the page is there', true);
    const ph = await (await browser.newContext({ viewport: { width: 390, height: 800 }, storageState: await v.context().storageState() })).newPage();
    await ph.goto(B + '/challenges'); await ph.waitForSelector('nav[aria-label="Challenge lists"]'); await ph.waitForLoadState('networkidle'); await slow(ph);
    await ph.click('nav[aria-label="Challenge lists"] a[href="/challenges?tab=drafts"]');
    await ph.waitForSelector('[data-nav-progress="under"]:visible');
    const under = await ph.evaluate(() => { const r = document.querySelector('[data-nav-progress="under"]').getBoundingClientRect(); const h = document.querySelector('header[data-app-chrome]').getBoundingClientRect(); return { line: Math.round(r.bottom), header: Math.round(h.bottom), w: Math.round(r.width), vw: innerWidth }; });
    check('on a phone the line runs underneath the top bar', Math.abs(under.line - under.header) <= 2 && under.w === under.vw, JSON.stringify(under));
    await ph.close();
    await v.goto(B + '/journey'); await v.waitForSelector('h1');
    await v.screenshot({ path: OUT + '13-journey.png', fullPage: true }); await v.close(); });
  await open();
  const PILLAR_RGB = ['rgb(242, 184, 75)', 'rgb(255, 122, 102)', 'rgb(164, 139, 255)', 'rgb(79, 209, 232)', 'rgb(255, 126, 182)', 'rgb(74, 222, 128)'];
  const stray = await page.evaluate((rgb) => [...document.querySelectorAll('main *:not([data-pillar-fill])')].filter(e => { const s = getComputedStyle(e); return rgb.includes(s.color) || rgb.includes(s.backgroundColor) || rgb.includes(s.fill) || rgb.includes(s.stroke); }).length, PILLAR_RGB);
  check('on Mission Control pillar colour is on progress only: never on words, icons or borders', stray === 0, stray);
  const heroBars = await page.evaluate(() => [...document.querySelectorAll('[data-hero-pillars] [data-pillar-ring] circle[data-pillar-fill]')].map(e => getComputedStyle(e).stroke));
  check('the six pillars at the top each sit in a ring, all in the one blue of the level ring', heroBars.length === 6 && new Set(heroBars).size === 1 && !PILLAR_RGB.includes(heroBars[0]) && heroBars[0] === await page.evaluate(() => getComputedStyle(document.querySelector('[data-level-ring] circle.ring-fill')).stroke), heroBars.join(' '));
  check('the top of Mission Control shows the level as a ring, this week, the streak and what was verified', (await page.locator('[data-mission-hero] [data-level-ring][role=progressbar]').count()) === 1 && /^\d+$/.test((await page.locator('[data-level-number]').innerText()).trim()) && (await page.locator('[data-hero-stat]').count()) === 3 && (await page.locator('[data-hero-weeks] span').count()) === 8 && (await page.locator('[data-mission-hero] h1').count()) === 1);
  await page.goto(B + '/'); // signed in → dashboard; the public page is checked signed out
  const pub = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); await pub.goto(B + '/'); await pub.waitForSelector('#pillars');
  t = await pub.locator('#pillars').innerText();
  check('the landing page names the six pillars the new way', ['Financial', 'Physical', 'Intellectual', 'Spiritual', 'Social & Emotional', 'Lifestyle & Freedom'].every(n => t.includes(n)), t.slice(0, 200));

  // ───────────── phone
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState() }); const mp = await mctx.newPage();
  await mp.goto(B + '/dashboard'); await mp.waitForSelector('[data-today]');
  check('Today fits a phone with no sideways scroll', (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  check('on a phone, Today comes before the level card and the challenge list', (await mp.evaluate(() => { const top = (el) => el.getBoundingClientRect().top; const t = top(document.querySelector('[data-today]')); const later = [...document.querySelectorAll('main h2, main h3, main p')].filter(h => /^(Active challenges|Life Radar|Journey timeline)$/.test(h.textContent.trim())); document.querySelector('[data-more-progress]').open = true; return later.length === 3 && later.every(h => top(h) > t); })));
  await mp.screenshot({ path: OUT + '13-today-phone.png', fullPage: true });

  // ───────────── one tap: logging, starting, and a quieter first screen
  const tapA = await challenge('Stretch each morning', { cadence: 'daily', target: 30, unit: 'stretches' });
  const tapB = await challenge('Drink water', { cadence: 'daily', target: 30, unit: 'glasses' });
  await open(); await page.waitForLoadState('networkidle');
  const taps = page.locator('[data-today-list] [data-quick-done]');
  check('other open missions carry their own one-tap button', (await taps.count()) >= 1, await taps.count());
  const label = await taps.first().getAttribute('aria-label');
  const which = /Drink water/.test(label) ? tapB : /Stretch each morning/.test(label) ? tapA : null;
  check('its label says what one tap logs', which !== null && /^Log 1 (glasses|stretches) today on “/.test(label), label);
  const logsBefore = which ? psql(`select count(*) from progress_logs where user_challenge_id='${which}'`) : '';
  await taps.first().click();
  check('one tap on the list logs the day’s share', which !== null && await until(() => psql(`select count(*) || '|' || coalesce(sum(amount),0)::int from progress_logs where user_challenge_id='${which}'`) === `${Number(logsBefore) + 1}|1`));
  check('“Everything else” is closed until asked for', (await page.locator('[data-more-progress]').count()) === 1 && !(await page.locator('[data-more-progress]').evaluate((d) => d.open)) && !(await page.locator('text="Journey timeline"').isVisible()));
  await page.locator('[data-more-progress] summary').click();
  check('one tap opens it', await page.locator('text="Journey timeline"').isVisible() && await page.locator('text="Life Radar"').first().isVisible());
  await page.reload(); await page.waitForSelector('[data-today]'); await page.waitForLoadState('networkidle');
  check('and it stays open on this device', await until(() => page.locator('[data-more-progress]').evaluate((d) => d.open)));
  await page.locator('[data-more-progress] summary').click();
  const shown = await page.locator('aside nav[aria-label=Main] a:visible').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  check('the sidebar shows five places', shown.join() === '/dashboard,/challenges,/coach,/squad,/journey', shown.join());
  check('the rest is under “More”, closed', (await page.locator('[data-nav-more]').getAttribute('aria-expanded')) === 'false' && !(await page.locator('aside nav a[href="/money"]').isVisible()));
  await page.click('[data-nav-more]');
  check('“More” opens Dream Builder, Money, Library, Community and Send feedback', (await page.locator('#nav-more a:visible').evaluateAll((as) => as.map((a) => a.getAttribute('href').split('?')[0]).join())) === '/dreams,/money,/library,/community,/feedback');
  await page.click('[data-nav-more]');
  await page.goto(B + '/money'); await page.waitForLoadState('networkidle');
  check('a page from “More” keeps the list open and marks itself', (await page.locator('aside nav a[href="/money"]').getAttribute('aria-current')) === 'page' && await page.locator('aside nav a[href="/money"]').isVisible());
  await page.goto(B + '/challenges?tab=library'); await page.waitForSelector('[data-template-start]'); await page.waitForLoadState('networkidle');
  const startLabel = await page.locator('[data-template-start]').first().getAttribute('aria-label');
  await page.locator('[data-template-start]').first().click(); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  const started = page.url().split('/').pop();
  check('“Start now” on a template starts it in one tap', psql(`select status || '|' || (start_date = current_date) || '|' || (deadline > current_date) from user_challenges where id='${started}'`) === 'active|true|true', startLabel);
  await page.screenshot({ path: OUT + '13-one-tap.png' });

  // ───────────── one line becomes a challenge
  await page.goto(B + '/challenges/new'); await page.waitForSelector('[data-quick-create]'); await page.waitForLoadState('networkidle');
  check('the page opens on one line; the full form waits under “More options”', !(await page.locator('#title').isVisible()) && await page.locator('[data-quick-start]').isDisabled());
  await page.fill('#quick-line', 'Read 12 chapters this month');
  let read = (await page.locator('[data-quick-read]').innerText()).replace(/\s+/g, ' ');
  check('it shows what it understood: how much and for how long', /^12 chapters · 30 days · Monthly · starts today$/.test(read) && (await page.locator('[data-quick-pillar=mind]').getAttribute('aria-checked')) === 'true', read);
  await page.fill('#quick-line', 'Walk 30 minutes a day for two weeks');
  read = (await page.locator('[data-quick-read]').innerText()).replace(/\s+/g, ' ');
  check('“a day for two weeks” is fourteen days, one tap each', /^14 days · Daily · starts today$/.test(read) && (await page.locator('[data-quick-pillar=body]').getAttribute('aria-checked')) === 'true', read);
  await page.click('[data-quick-pillar=heart]');
  await page.click('[data-quick-start]'); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  const made = page.url().split('/').pop();
  const row = psql(`select uc.status, c.title, c.target_value::int, c.unit, c.duration_days, c.cadence, c.pillars, c.verification_level, c.source, (uc.start_date = current_date), (uc.deadline = current_date + 14) from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.id='${made}'`);
  check('one tap starts it today with the pillar that was picked', row === 'active|Walk 30 minutes a day for two weeks|14|days|14|daily|{heart}|self|user|t|t', row);
  await open();
  check('and it is on Mission Control with its own one-tap button', /Walk 30 minutes a day for two weeks/.test(await text('[data-today]')));
  await page.goto(B + '/challenges/new'); await page.waitForSelector('[data-full-form]'); await page.waitForLoadState('networkidle');
  await page.locator('[data-full-form] summary').click();
  check('“More options” opens the full form', await page.locator('#title').isVisible());
  await page.goto(B + '/challenges/new?title=' + encodeURIComponent('Read “Walden”')); await page.waitForSelector('#title');
  check('a title handed over by the Library opens the full form, filled in', await page.locator('#title').isVisible() && (await page.inputValue('#title')) === 'Read “Walden”');
  const jar = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  check('a line of two letters starts nothing', await page.evaluate(() => { document.querySelector('#quick-line').focus(); return true; }) && (await (async () => { await page.fill('#quick-line', 'ab'); return page.locator('[data-quick-start]').isDisabled(); })()) && jar.length > 0);
  await page.screenshot({ path: OUT + '13-one-line.png' });

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
