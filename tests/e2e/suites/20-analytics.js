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

  // ───────────── the first week: one note a day on days 2 to 7, and the numbers that say whether it works
  {
    const LD = `(now() at time zone 'Africa/Luanda')::date`;
    const at = (daysAgo) => `((${LD} - ${daysAgo})::timestamp + interval '10 hours') at time zone 'Africa/Luanda'`;
    const noon = (plus = 0) => `((${LD} + ${plus})::timestamp + interval '12 hours') at time zone 'Africa/Luanda'`;
    const rpcA = async (fn) => (await rpc(tokA, fn));
    check('nobody but the scheduled job can send first-week notes', (await rpcA('first_week_notices')).status >= 400 && (await rpc(null, 'first_week_notices')).status >= 400);
    check('nobody signed out can read the first-week numbers', (await rpc(null, 'admin_first_week')).status >= 400);
    const f0 = (await rpcA('admin_first_week')).body;
    check('an admin can read them, counts only', f0 && typeof f0.started === 'number' && !/@|[0-9a-f]{8}-[0-9a-f]{4}-/.test(JSON.stringify(f0)), JSON.stringify(f0));
    const F = {};
    for (const k of ['open', 'logged', 'empty', 'old', 'paused']) { const e = `an_f_${k}_${stamp}@example.com`; await auth('signup', e); F[k] = psql(`select id from auth.users where email='${e}'`); }
    psql(`update profiles set onboarding_completed_at = ${at(1)}, display_name = 'Fia' where id in ('${F.open}', '${F.logged}', '${F.paused}');
          update profiles set onboarding_completed_at = ${at(3)} where id = '${F.empty}';
          update profiles set onboarding_completed_at = ${at(8)} where id = '${F.old}';`);
    const run = {};
    for (const k of ['open', 'logged', 'old', 'paused']) {
      const ch = psql(`insert into challenges (creator_id, title, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level) values ('${F[k]}', 'Caminhar 20 minutos', '{body}', 1, 'daily', 30, 'sessions', 30, 'reflection', 'self') returning id`).split('\n')[0];
      run[k] = psql(`insert into user_challenges (user_id, challenge_id, status, start_date, deadline) values ('${F[k]}', '${ch}', 'active', ${LD} - 1, ${LD} + 29) returning id`).split('\n')[0];
    }
    psql(`set ascend.moving_dates = 'on'; update user_challenges set paused_at = now() where id = '${run.paused}'`);
    psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${run.logged}', '${F.logged}', 1, ${LD})`);
    const notes = (id) => psql(`select coalesce(string_agg(title || '|' || body || '|' || link || '|' || email_status, ' ;; ' order by created_at), '') from notifications where user_id='${id}' and type='first_week'`);
    psql(`select public.first_week_notices(((${LD})::timestamp + interval '2 hours') at time zone 'Africa/Luanda')`);
    check('no note is sent in the night', notes(F.open) === '');
    psql(`select public.first_week_notices(${noon()})`);
    check('on day 2 someone who has not logged gets one note naming their challenge', notes(F.open) === 'Day 2: Caminhar 20 minutos|Yesterday you started. One tap today keeps it going.|/dashboard|none', notes(F.open));
    check('someone who already logged today gets none', notes(F.logged) === '');
    check('someone who never started anything is invited to start, in one line', notes(F.empty) === 'Day 4: nothing is running yet|Say one thing you want to do, in a line, and it starts.|/challenges/new|none', notes(F.empty));
    check('after day 7 the notes have stopped', notes(F.old) === '');
    check('a paused challenge is left alone', notes(F.paused) === '');
    psql(`select public.first_week_notices(${noon()})`);
    check('a second run the same day sends nothing more', Number(psql(`select count(*) from notifications where type='first_week'`)) === 2);
    psql(`select public.first_week_notices(${noon(2)})`);
    check('the one who never started is asked on days 2, 4 and 7 only', notes(F.empty).split(' ;; ').length === 1 && /Day 4: Caminhar/.test(notes(F.open)), notes(F.empty));
    psql(`insert into notification_prefs (user_id, type, in_app, email, push) values ('${F.open}', 'first_week', false, false, false)`);
    psql(`select public.first_week_notices(${noon(3)})`);
    check('with the switch off, nothing more arrives', notes(F.open).split(' ;; ').length === 2, notes(F.open));
    psql(`delete from notifications where type='first_week' and not (user_id = '${F.open}' and dedupe_key = 'first-week:2') and not (user_id = '${F.empty}' and dedupe_key = 'first-week:4')`);

    // the numbers
    psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${run.open}', '${F.open}', 1, ${LD})`);
    const f1 = (await rpcA('admin_first_week')).body;
    check('the numbers count who started', f1.started === f0.started + 5 && f1.day2.of === f0.day2.of + 5, JSON.stringify(f1));
    check('who came back on day 2', f1.day2.n === f0.day2.n + 2, JSON.stringify(f1.day2));
    check('later steps count only people who have been here long enough', f1.three_days.of === f0.three_days.of + 1 && f1.week2.of === f0.week2.of, JSON.stringify(f1));
    check('and how many notes were followed by a log the same day', f1.notes.sent === 2 && f1.notes.followed === 1, JSON.stringify(f1.notes));
    await page.goto(B + '/admin/analytics'); await page.waitForSelector('[data-chart="first-week"]');
    const card = await page.locator('[data-chart="first-week"]').innerText();
    check('Analytics shows the first week', new RegExp(`${f1.day2.n} of ${f1.day2.of}`).test(await page.locator('[data-first-week=day2]').innerText()) && /2 first-week notes sent; 1 \(50%\) were followed by a log the same day/.test(card), card.replace(/\s+/g, ' ').slice(0, 300));
    check('a step nobody is old enough for says so', f1.week2.of > 0 || /Nobody has been here long enough yet/.test(await page.locator('[data-first-week=week2]').innerText()));
    await page.screenshot({ path: OUT + '20-first-week.png', fullPage: true });

    // the person reads the note in their own language, and has a switch for it
    const fc = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-PT' }); const fp = await fc.newPage();
    await fp.goto(B + '/login'); await fp.fill('#email', `an_f_open_${stamp}@example.com`); await fp.fill('#password', 'correct-horse-9'); await fp.click('button[type=submit]');
    await fp.waitForURL('**/dashboard');
    await fp.goto(B + '/notifications'); await fp.waitForSelector('main li');
    const seen = await fp.locator('main').innerText();
    check('the note is shown in Portuguese, with the person’s own title kept', /Dia 2: Caminhar 20 minutos/.test(seen) && /Ontem começaste\. Um toque hoje mantém o ritmo\./.test(seen), seen.slice(0, 300));
    await fp.goto(B + '/profile'); await fp.locator('#notifications').evaluate((d) => (d.open = true));
    check('Profile has a switch for the first-week notes', await fp.waitForSelector('main :text("Notas da primeira semana")', { timeout: 15000 }).then(() => true, () => false));
    await fc.close();
  }

  // ───────────── feedback: a few lines from inside the app, read in Admin
  {
    const email = `an_fb_${stamp}@example.com`; await auth('signup', email);
    const U = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name = 'Graça' where id='${U}'`);
    const tokU = (await auth('token?grant_type=password', email)).access_token;
    const call = async (tok, fn, body) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
    check('nobody signed out can send feedback', (await call(null, 'send_feedback', { p_message: 'hello there' })).status >= 400);
    check('a member cannot read other people’s feedback', (await call(tokU, 'admin_feedback', { p_status: 'open' })).status >= 400);
    const direct = await fetch(`${API}/rest/v1/feedback?select=*`, { headers: { apikey: ANON, Authorization: 'Bearer ' + tokU } });
    check('the table itself is closed to members', direct.status >= 400, direct.status);
    check('two characters are not feedback', (await call(tokU, 'send_feedback', { p_message: 'ab' })).status >= 400);

    const uc = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-PT' }); const up = await uc.newPage();
    await up.goto(B + '/login'); await up.fill('#email', email); await up.fill('#password', 'correct-horse-9'); await up.click('button[type=submit]');
    await up.waitForURL('**/dashboard'); await up.waitForLoadState('networkidle');
    await up.click('[data-nav-more]'); await up.click('#nav-more a:has-text("Enviar opinião")');
    await up.waitForSelector('[data-feedback-form]');
    check('“Send feedback” is under More and remembers the page it was opened from', /\/feedback\?from=%2Fdashboard$/.test(up.url()), up.url());
    check('nothing can be sent while the box is empty', await up.isDisabled('[data-feedback-send]'));
    check('the form says who will read it', /Vai para a equipa da ASCEND com o teu nome\. Mais ninguém a vê\./.test(await up.locator('[data-feedback-form]').innerText()));
    await up.fill('#feedback-text', 'Gostava de ver os desafios da minha equipa no início.\nObrigada!');
    await up.click('[data-feedback-send]'); await up.waitForSelector('[data-feedback-sent]');
    check('sending thanks the person', /Enviado\. Obrigado\./.test(await up.locator('[data-feedback-sent]').innerText()));
    check('it is stored with the page and the language', psql(`select message || '|' || page || '|' || locale || '|' || status from feedback where user_id='${U}'`) === 'Gostava de ver os desafios da minha equipa no início.\nObrigada!|/dashboard|pt|open');
    check('each admin is told, the sender is not', psql(`select count(*) from notifications where title='New feedback from Graça' and link='/admin/feedback' and user_id='${A}'`) === '1' && psql(`select count(*) from notifications where title like 'New feedback%' and user_id='${U}'`) === '0');
    psql(`insert into feedback (user_id, message) select '${U}', 'filler ' || g from generate_series(1, 4) g`);
    await up.click('[data-feedback-sent] button'); await up.fill('#feedback-text', 'Uma sexta mensagem'); await up.click('[data-feedback-send]');
    await up.waitForSelector('[data-feedback-form] [role=alert]');
    check('a sixth message the same day waits for tomorrow, said in Portuguese', /Já enviaste cinco mensagens hoje; a próxima pode seguir amanhã\./.test(await up.locator('[data-feedback-form] [role=alert]').innerText()) && psql(`select count(*) from feedback where user_id='${U}'`) === '5');
    await up.screenshot({ path: OUT + '20-feedback.png' });
    await uc.close();
    psql(`delete from feedback where message like 'filler %'`);

    await page.goto(B + '/admin/feedback'); await page.waitForSelector('[data-feedback=list]');
    const row = await page.locator('[data-feedback-row]').first().innerText();
    check('Admin → Feedback shows the message, who wrote it and from where', /Graça/.test(row) && /from \/dashboard/.test(row) && /PT/.test(row) && /Gostava de ver os desafios da minha equipa no início\./.test(row), row.replace(/\s+/g, ' ').slice(0, 200));
    check('Feedback is in the admin tabs', (await page.locator('nav[aria-label="Admin sections"] a[href="/admin/feedback"]').count()) === 1);
    await page.screenshot({ path: OUT + '20-admin-feedback.png', fullPage: true });
    await page.click('[data-feedback-row] button:has-text("Mark done")'); await page.waitForSelector('[data-feedback=empty]');
    check('marking it done clears the list', psql(`select status || '|' || (done_at is not null) from feedback where user_id='${U}'`) === 'done|true');
    await page.goto(B + '/admin/feedback?status=done'); await page.waitForSelector('[data-feedback-row]');
    await page.click('[data-feedback-row] button:has-text("Reopen")'); await page.waitForSelector('[data-feedback=empty]');

    // answering: the person is told, in the admin's own words, and the feedback is done
    const FID = psql(`select id from feedback where user_id='${U}'`);
    check('a member cannot answer feedback', (await call(tokU, 'admin_reply_feedback', { p_id: FID, p_reply: 'hello' })).status >= 400 && psql(`select count(*) from feedback where reply is not null`) === '0');
    await page.goto(B + '/admin/feedback'); await page.waitForSelector('[data-feedback-row]');
    await page.click('[data-feedback-reply-open]'); await page.waitForSelector('[data-feedback-reply-form]');
    check('an empty answer cannot be sent', await page.isDisabled('[data-feedback-reply-form] button[type=submit]'));
    await page.fill('[data-feedback-reply-form] textarea', 'Boa ideia, Graça. Já está na lista para janeiro.');
    await page.click('[data-feedback-reply-form] button[type=submit]'); await page.waitForSelector('[data-feedback=empty]');
    check('answering stores the answer and marks the feedback done', psql(`select reply || '|' || status || '|' || (replied_at is not null) || '|' || (replied_by = '${A}') from feedback where id='${FID}'`) === 'Boa ideia, Graça. Já está na lista para janeiro.|done|true|true');
    check('the person is notified with the answer itself', psql(`select title || '|' || body || '|' || link from notifications where user_id='${U}' and dedupe_key='feedback-reply:${FID}'`) === 'The ASCEND team answered your feedback|Boa ideia, Graça. Já está na lista para janeiro.|/feedback');
    await page.goto(B + '/admin/feedback?status=done'); await page.waitForSelector('[data-feedback-answer]');
    check('the Done list shows what was answered', /Answered/.test(await page.locator('[data-feedback-answer]').innerText()) && /Já está na lista para janeiro/.test(await page.locator('[data-feedback-answer]').innerText()));
    await page.click('[data-feedback-reply-open]'); await page.fill('[data-feedback-reply-form] textarea', 'Boa ideia, Graça. Chega em janeiro.'); await page.click('[data-feedback-reply-form] button[type=submit]');
    await page.waitForSelector('[data-feedback-answer]:has-text("Chega em janeiro")');
    check('an answer can be corrected, and the person is not told twice', psql(`select count(*) from notifications where user_id='${U}' and title='The ASCEND team answered your feedback'`) === '1');
    const rc = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-PT' }); const rp = await rc.newPage();
    await rp.goto(B + '/login'); await rp.fill('#email', email); await rp.fill('#password', 'correct-horse-9'); await rp.click('button[type=submit]');
    await rp.waitForURL('**/dashboard');
    await rp.goto(B + '/notifications'); await rp.waitForSelector('main li');
    check('the notification reads in Portuguese', /A equipa da ASCEND respondeu à tua opinião/.test(await rp.locator('main').innerText()));
    await rp.goto(B + '/feedback'); await rp.waitForSelector('[data-my-answer]');
    const mine = await rp.locator('[data-my-feedback]').innerText();
    check('the feedback page keeps the message and its answer', /O que enviaste/.test(mine) && /Gostava de ver os desafios/.test(mine) && /A equipa da ASCEND respondeu/.test(mine) && /Chega em janeiro/.test(mine), mine.replace(/\s+/g, ' ').slice(0, 300));
    await rp.screenshot({ path: OUT + '20-feedback-answer.png', fullPage: true });
    await rc.close();
    await page.goto(B + '/admin/feedback?status=done'); await page.waitForSelector('[data-feedback-row]');
    await page.click('[data-feedback-row] button:has-text("Reopen")'); await page.waitForSelector('[data-feedback=empty]');
    check('and it can be reopened', psql(`select status from feedback where user_id='${U}'`) === 'open');
    check('a member cannot mark feedback done', (await call(tokU, 'admin_resolve_feedback', { p_id: psql(`select id from feedback where user_id='${U}'`), p_done: true })).status >= 400);
  }

  // ───────────── cheers and nudges: one tap between squad mates, about today
  {
    const mk = async (tag, name) => { const email = `an_${tag}_${stamp}@example.com`; await auth('signup', email); const id = psql(`select id from auth.users where email='${email}'`); psql(`update profiles set onboarding_completed_at = now(), display_name = '${name}' where id='${id}'`); return { id, email, tok: (await auth('token?grant_type=password', email)).access_token }; };
    const me = await mk('sg_me', 'Marta'), done = await mk('sg_done', 'Rui'), late = await mk('sg_late', 'Sara'), third = await mk('sg_third', 'Tito'), out = await mk('sg_out', 'Fora');
    const call = async (tok, fn, body) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
    const SQ = psql(`insert into squads (name, created_by) values ('Sinais ${String(stamp).slice(-6)}', '${me.id}') returning id`).split('\n')[0];
    for (const [u, role] of [[me, 'admin'], [done, 'member'], [late, 'member'], [third, 'member']]) psql(`delete from squad_members where user_id='${u.id}'; insert into squad_members (squad_id, user_id, role) values ('${SQ}', '${u.id}', '${role}')`);
    const ch = psql(`insert into challenges (creator_id, title, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level) values ('${done.id}', 'Sinal', '{body}', 1, 'daily', 10, 'sessions', 30, 'reflection', 'self') returning id`).split('\n')[0];
    const ucDone = psql(`insert into user_challenges (user_id, challenge_id, status, start_date, deadline) values ('${done.id}', '${ch}', 'active', current_date, current_date + 30) returning id`).split('\n')[0];
    const TODAY = `(now() at time zone 'Africa/Luanda')::date`;
    psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${ucDone}', '${done.id}', 1, ${TODAY})`);
    const NOON = `((${TODAY} + time '12:00') at time zone 'Africa/Luanda')`, NIGHT = `((${TODAY} + time '23:00') at time zone 'Africa/Luanda')`;
    const at = (from, to, kind, when) => { try { psql(`select public.squad_signal_at('${from}', '${to}', '${kind}', ${when})`); return 'ok'; } catch (e) { return String(e.stderr || e.message); } };
    const signals = (to, kind) => psql(`select count(*) from squad_signals where to_id='${to}' and kind='${kind}'`);
    const notes = (to, like) => psql(`select count(*) from notifications where user_id='${to}' and title like '${like}'`);

    check('nobody signed out can read or send', (await call(null, 'squad_today', {})).status >= 400 && (await call(null, 'send_squad_signal', { p_user: done.id, p_kind: 'cheer' })).status >= 400);
    const direct = await fetch(`${API}/rest/v1/squad_signals?select=*`, { headers: { apikey: ANON, Authorization: 'Bearer ' + me.tok } });
    check('the table cannot be read or written directly', direct.status >= 400 || (await direct.json()).length === 0);
    check('the inner rules cannot be called by a member', (await call(me.tok, 'squad_signal_at', { p_from: late.id, p_user: done.id, p_kind: 'cheer', p_now: new Date().toISOString() })).status >= 400);
    let td = (await call(me.tok, 'squad_today', {})).body;
    check('today lists each mate, never me, with only “logged or not”', td.mates.length === 3 && !td.mates.some((m) => m.user_id === me.id) && td.mates.find((m) => m.user_id === done.id).logged === true && td.mates.find((m) => m.user_id === late.id).logged === false && Object.keys(td.mates[0]).sort().join() === 'cheered,logged,nudged_by,on_break,user_id', JSON.stringify(td));
    check('someone outside the squad can be neither cheered nor nudged', (await call(out.tok, 'send_squad_signal', { p_user: done.id, p_kind: 'cheer' })).status >= 400 && (await call(me.tok, 'send_squad_signal', { p_user: out.id, p_kind: 'nudge' })).status >= 400 && signals(done.id, 'cheer') === '0');
    check('nobody cheers or nudges themselves', (await call(me.tok, 'send_squad_signal', { p_user: me.id, p_kind: 'cheer' })).status >= 400);
    let r = await call(me.tok, 'send_squad_signal', { p_user: late.id, p_kind: 'cheer' });
    check('a cheer is only for someone who has logged today', r.status >= 400 && /has logged today/.test(r.body.message), JSON.stringify(r.body));
    check('a nudge is not for someone who has logged', /already logged today/.test(at(me.id, done.id, 'nudge', NOON)));
    check('no nudge goes out at night', /between 07:00 and 21:00/.test(at(me.id, late.id, 'nudge', NIGHT)) && signals(late.id, 'nudge') === '0');
    check('a nudge reaches a mate who has not logged', at(me.id, late.id, 'nudge', NOON) === 'ok' && signals(late.id, 'nudge') === '1');
    check('the nudge is kind and leads to today', psql(`select type || '|' || title || '|' || body || '|' || link from notifications where user_id='${late.id}' and title like '% is thinking of you'`) === 'squad_activity|Marta is thinking of you|One tap today keeps your rhythm going.|/dashboard');
    check('a second mate cannot nudge the same person that day', /already been nudged today/.test(at(third.id, late.id, 'nudge', NOON)) && signals(late.id, 'nudge') === '1' && notes(late.id, '% is thinking of you') === '1');
    td = (await call(third.tok, 'squad_today', {})).body;
    check('the others see who already nudged', td.mates.find((m) => m.user_id === late.id).nudged_by === 'Marta', JSON.stringify(td.mates));
    psql(`insert into blocks (blocker_id, blocked_id) values ('${done.id}', '${third.id}')`);
    check('a blocked mate can send nothing and is not listed', (await call(third.tok, 'send_squad_signal', { p_user: done.id, p_kind: 'cheer' })).status >= 400 && !(await call(third.tok, 'squad_today', {})).body.mates.some((m) => m.user_id === done.id) && !(await call(done.tok, 'squad_today', {})).body.mates.some((m) => m.user_id === third.id));

    // the screen: one tap
    const sc = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-PT' }); const sp = await sc.newPage();
    await sp.goto(B + '/login'); await sp.fill('#email', me.email); await sp.fill('#password', 'correct-horse-9'); await sp.click('button[type=submit]'); await sp.waitForURL('**/dashboard');
    await sp.goto(B + '/squad'); await sp.waitForSelector('[data-squad-today]');
    const card = sp.locator('[data-squad-today]');
    check('the squad page opens with today, in Portuguese', /Hoje na tua equipa/.test(await card.innerText()) && (await card.locator('[data-mate]').count()) === 3, await card.innerText());
    check('a mate who logged gets a cheer button, one already nudged gets none', (await card.locator(`[data-mate="${done.id}"] [data-signal=cheer]`).count()) === 1 && (await card.locator(`[data-mate="${late.id}"] button`).count()) === 0 && /Já lhe deste um toque hoje/.test(await card.locator(`[data-mate="${late.id}"]`).innerText()));
    await card.locator(`[data-mate="${done.id}"] [data-signal=cheer]`).click(); await card.locator(`[data-mate="${done.id}"] [data-signal-done=cheer]`).waitFor();
    check('one tap sends the cheer', signals(done.id, 'cheer') === '1' && psql(`select title || '|' || link from notifications where user_id='${done.id}' and title like '% cheered you on'`) === 'Marta cheered you on|/squad');
    check('a second cheer the same day changes nothing', (await call(me.tok, 'send_squad_signal', { p_user: done.id, p_kind: 'cheer' })).status < 300 && signals(done.id, 'cheer') === '1' && notes(done.id, '% cheered you on') === '1');
    await sp.reload(); await sp.waitForSelector('[data-squad-today]');
    check('after a reload the cheer still shows as given', (await sp.locator(`[data-mate="${done.id}"] [data-signal-done=cheer]`).count()) === 1);
    check('nothing in the card runs past the edge of the phone', await sp.evaluate(() => [...document.querySelectorAll('[data-squad-today] *')].every((e) => e.getBoundingClientRect().right <= 391)));
    await sp.screenshot({ path: OUT + '20-squad-today.png' });
    await sc.close();

    const dc = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-PT' }); const dp = await dc.newPage();
    await dp.goto(B + '/login'); await dp.fill('#email', done.email); await dp.fill('#password', 'correct-horse-9'); await dp.click('button[type=submit]'); await dp.waitForURL('**/dashboard');
    await dp.goto(B + '/squad'); await dp.waitForSelector('[data-cheered-by]');
    check('the person cheered sees who did it', /Marta deu-te força hoje\./.test(await dp.locator('[data-cheered-by]').innerText()));
    await dp.goto(B + '/notifications'); await dp.waitForSelector('main li');
    check('the cheer notification reads in Portuguese', /Marta deu-te força/.test(await dp.locator('main').innerText()) && /Viu que registaste hoje\./.test(await dp.locator('main').innerText()));
    await dc.close();

    psql(`delete from squad_signals where to_id='${late.id}'`);
    const brk = (await call(late.tok, 'start_break', { p_days: 7 })).status < 300 && psql(`select public.on_break('${late.id}')`) === 't';
    check('the break started', brk);
    check('nobody on a break is nudged', /on a break/.test(at(third.id, late.id, 'nudge', NOON)) && signals(late.id, 'nudge') === '0');
  }

  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
