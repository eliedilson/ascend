// Admin analytics: weekly activity, retention by sign-up week, the funnel, and who may see it.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 300) : '')); if (!c) fails++; };
const stamp = Date.now();
const auth = async (path, email) => (await fetch(`${API}/auth/v1/${path}`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json();
const rpc = async (tok, fn) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), 'Content-Type': 'application/json' }, body: '{}' }); return { status: r.status, body: await r.json().catch(() => null) }; };
const wide = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } }); const page = await ctx.newPage();
  await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing")'), async (b) => { await b.click(); });
  const adminEmail = `an_admin_${stamp}@example.com`;
  await page.goto(B + '/signup'); await page.fill('#email', adminEmail); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
  await page.waitForURL('**/onboarding');
  const A = psql(`select id from auth.users where email='${adminEmail}'`);
  psql(`update profiles set onboarding_completed_at = now(), display_name='Ana' where id='${A}'`);

  // ───────────── closed to everyone but admins
  const tokA = (await auth('token?grant_type=password', adminEmail)).access_token;
  check('a normal account cannot read analytics', (await rpc(tokA, 'admin_analytics')).status >= 400);
  check('nobody signed out can read analytics', (await rpc(null, 'admin_analytics')).status >= 400);
  await page.goto(B + '/admin/analytics'); await page.waitForLoadState('networkidle');
  check('the page is "not found" for a normal account', /not found|could not be found|404/i.test(await page.locator('body').innerText()) && !(await page.locator('[data-analytics]').count()));
  psql(`insert into platform_admins (user_id) values ('${A}')`);
  const before = (await rpc(tokA, 'admin_analytics')).body;
  check('an admin can read analytics', before && Array.isArray(before.weekly) && before.weekly.length === 12 && before.cohorts.length === 8, JSON.stringify(before).slice(0, 200));
  check('it carries counts only, nothing personal', !/@|example\.com|username|display_name|[0-9a-f]{8}-[0-9a-f]{4}-/.test(JSON.stringify(before)));

  // ───────────── four people who signed up three weeks ago
  const W = (n) => `(date_trunc('week', (now() at time zone 'utc'))::date - ${7 * n})`;   // Monday, n weeks back
  const ids = [];
  for (let i = 1; i <= 4; i++) { const e = `an_c${i}_${stamp}@example.com`; await auth('signup', e); ids.push(psql(`select id from auth.users where email='${e}'`)); }
  check('the four accounts exist', ids.every((x) => /^[0-9a-f-]{36}$/.test(x)), ids.join(','));
  psql(`update profiles set created_at = ${W(3)} + interval '10 hours', onboarding_completed_at = ${W(3)} + interval '12 hours' where id in ('${ids.join("','")}')`);
  const uc = {};
  ids.forEach((id, i) => {
    const made = i < 3 ? `${W(3)} + interval '13 hours'` : `${W(0)} + interval '1 minute'`;   // the fourth only starts this week
    const ch = psql(`insert into challenges (creator_id, title, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level) values ('${id}', 'Analytics fixture ${i}', '{body}', 1, 'daily', 10, 'sessions', 60, 'reflection', 'self') returning id`).split('\n')[0];
    uc[id] = psql(`insert into user_challenges (user_id, challenge_id, status, start_date, deadline, created_at) values ('${id}', '${ch}', 'active', (${made})::date, (${made})::date + 60, ${made}) returning id`).split('\n')[0];
  });
  // two of them came back the week after and logged progress
  for (const id of ids.slice(0, 2)) psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on, created_at) values ('${uc[id]}', '${id}', 1, ${W(2)}, ${W(2)} + interval '9 hours')`);
  // the first one logged 20 hours after signing up
  psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on, created_at) values ('${uc[ids[0]]}', '${ids[0]}', 1, ${W(3)} + 1, ${W(3)} + interval '30 hours')`);
  const cohortWeek = psql(`select ${W(3)}`);

  const after = (await rpc(tokA, 'admin_analytics')).body;
  const row = after.cohorts.find((c) => c.week === cohortWeek);
  check('the sign-up week holds exactly those four', row && row.size === 4, JSON.stringify(row));
  check('retention counts who was active each later week', row && JSON.stringify(row.kept) === '[3,2,0,1]', JSON.stringify(row && row.kept));
  const wk = (n) => after.weekly.find((w) => w.week === psql(`select ${W(n)}`));
  check('weekly active people match', wk(3).active === before.weekly.find((w) => w.week === cohortWeek).active + 3 && wk(2).active === 2 + before.weekly[before.weekly.length - 3].active, `${wk(3).active} ${wk(2).active}`);
  check('weekly new accounts match', wk(3).signups === 4);
  check('someone active twice in a week is one person, two days', wk(3).days_each > 1 && wk(3).active === 3, wk(3).days_each);
  check('the funnel grew by the same people', after.funnel.signed_up === before.funnel.signed_up + 4 && after.funnel.onboarded === before.funnel.onboarded + 4 && after.funnel.started === before.funnel.started + 4 && after.funnel.logged === before.funnel.logged + 2, JSON.stringify(after.funnel));
  check('each funnel step is no larger than the one before', after.funnel.signed_up >= after.funnel.onboarded && after.funnel.started >= after.funnel.logged && after.funnel.logged >= after.funnel.verified);
  check('people with a running challenge and two silent weeks count as quiet', after.quiet === before.quiet + 3, `${before.quiet} -> ${after.quiet}`);
  check('active in the last 7 days includes the one who came back', after.active_7d === before.active_7d + 1, `${before.active_7d} -> ${after.active_7d}`);
  check('the 28-day figure covers all four', after.active_28d === before.active_28d + 4, `${before.active_28d} -> ${after.active_28d}`);

  // a draft is not activity, a future-dated row is ignored
  psql(`insert into challenges (creator_id, title, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level) values ('${A}', 'Draft only', '{mind}', 1, 'daily', 5, 'pages', 30, 'reflection', 'self')`);
  psql(`insert into user_challenges (user_id, challenge_id, status, created_at) select '${A}', id, 'draft', ${W(5)} from challenges where title='Draft only'`);
  const again = (await rpc(tokA, 'admin_analytics')).body;
  check('saving a draft does not make someone active', again.weekly.find((w) => w.week === psql(`select ${W(5)}`)).active === after.weekly.find((w) => w.week === psql(`select ${W(5)}`)).active);
  check('reading analytics changes nothing', JSON.stringify(again) === JSON.stringify((await rpc(tokA, 'admin_analytics')).body));

  // ───────────── the page
  await page.goto(B + '/admin/analytics'); await page.waitForSelector('[data-analytics=ready]');
  check('Analytics is in the admin tabs', (await page.locator('nav[aria-label="Admin sections"] a[href="/admin/analytics"]').getAttribute('aria-current')) === 'page');
  const text = await page.locator('main').innerText();
  check('the page says what "active" means', /Opening the\s+app does not count/.test(text) && /Monday to Sunday/.test(text));
  check('the key numbers match the database', (await page.locator('[data-stat=active_7d] p').nth(1).innerText()) === String(after.active_7d) && (await page.locator('[data-stat=active_28d] p').nth(1).innerText()) === String(after.active_28d) && (await page.locator('[data-stat=quiet] p').nth(1).innerText()) === String(after.quiet));
  const cells = await page.locator(`[data-cohort="${cohortWeek}"] td`).allInnerTexts();
  check('the retention row reads 4 people: 75%, 50%, 0%, 25%', cells.slice(0, 5).join(' ') === '4 75% 50% 0% 25%', cells.join(' '));
  check('weeks that have not happened yet are blank', cells.slice(5).every((c) => c.trim() === ''), cells.slice(5).join('|'));
  const newest = await page.locator('[data-cohort]').first().locator('td[data-kept]').count();
  check('this week’s sign-ups have only week 0', newest <= 1);
  check('the charts have tables for screen readers', (await page.locator('[data-chart=active] table.sr-only tr').count()) === 12 && (await page.locator('[data-chart=signups] table.sr-only').innerText()).includes('4'));
  const funnel = await page.locator('[data-funnel]').evaluateAll((els) => els.map((e) => e.dataset.funnel + '=' + e.lastElementChild.firstChild.textContent.trim()));
  check('the funnel shows the same numbers', funnel.join(' ') === `signed_up=${again.funnel.signed_up} onboarded=${again.funnel.onboarded} started=${again.funnel.started} logged=${again.funnel.logged} verified=${again.funnel.verified}`, funnel.join(' '));
  check('speed figures are shown as times', /\d (min|h|days)/.test(await page.locator('[data-speed=onboard]').innerText()) && /\d (min|h|days)/.test(await page.locator('[data-speed=log]').innerText()), await page.locator('[data-speed=log]').innerText());
  check('no names, emails or money on the page', !/@example\.com|Analytics fixture|\$\d/.test(text));
  check('nothing on the page links to a person', (await page.locator('main a[href*="/admin/users/"], main a[href*="/u/"]').count()) === 0);
  await page.screenshot({ path: OUT + '20-analytics.png', fullPage: true });

  // overview pillar bars are muted too
  await page.goto(B + '/admin'); await page.waitForSelector('h1:has-text("Overview")');
  const loud = await page.evaluate((rgb) => [...document.querySelectorAll('main *')].filter(e => rgb.includes(getComputedStyle(e).backgroundColor)).length, ['rgb(242, 184, 75)', 'rgb(255, 122, 102)', 'rgb(164, 139, 255)', 'rgb(79, 209, 232)', 'rgb(255, 126, 182)', 'rgb(74, 222, 128)']);
  check('the overview’s pillar bars are muted', loud === 0, loud);

  // phone
  const ph = await (await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState() })).newPage();
  await ph.goto(B + '/admin/analytics'); await ph.waitForSelector('[data-analytics=ready]');
  check('the page fits a phone; the retention table scrolls inside its card', (await wide(ph)) <= 0, await wide(ph));
  await ph.screenshot({ path: OUT + '20-analytics-phone.png', fullPage: true });

  // ───────────── before the database file is run, the page explains instead of breaking
  psql(`alter function public.admin_analytics() rename to admin_analytics_off; notify pgrst, 'reload schema';`);
  await page.waitForTimeout(1500);
  try {
    await page.goto(B + '/admin/analytics'); await page.waitForSelector('[data-analytics]');
    check('without the database file the page names the file to run', (await page.locator('[data-analytics=missing]').count()) === 1 && /20261231000001_analytics\.sql/.test(await page.locator('main').innerText()));
    await page.goto(B + '/admin'); await page.waitForSelector('h1:has-text("Overview")');
    check('the rest of admin still works', true);
  } finally {
    psql(`alter function public.admin_analytics_off() rename to admin_analytics; notify pgrst, 'reload schema';`);
    await page.waitForTimeout(1500);
  }
  await page.goto(B + '/admin/analytics'); await page.waitForSelector('[data-analytics=ready]');
  check('and comes back once it is there', true);

  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
