const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321', MOCK = 'http://127.0.0.1:4020';
const ANON = process.env.E2E_ANON_KEY;
const OUT = (process.env.E2E_OUT + '/');
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); if (!c) fails++; };
const stamp = Date.now();
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const control = (body) => fetch(MOCK + '/control', { method: 'POST', body: JSON.stringify(body) });
const calls = async () => (await fetch(MOCK + '/calls')).json();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, text: await r.text() }; };
(async () => {
  await control({ reset: true });
  const browser = await chromium.launch();
  const errors = [];
  async function person(tag, display) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    const email = `p8${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}' where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    return { ctx, page, email, id, display };
  }
  const a = await person('a', 'Ada'), b = await person('b', 'Ben');
  const page = a.page;
  const mk = (title, pillar, target, unit, tag, opts = '') => psql(`with ch as (insert into challenges (creator_id,title,pillars,difficulty,target_value,unit,duration_days,tag${opts ? ',verification_level' : ''}) values ('${a.id}','${title}','{${pillar}}',2,${target},'${unit}',14,'${tag}'${opts}) returning id) insert into user_challenges (user_id, challenge_id, status, start_date, deadline) select '${a.id}', id, 'active', current_date - 1, current_date + 13 from ch returning id`).split('\n')[0];
  const WORK = mk('Train six times', 'body', 6, 'workouts', 'workout');
  const KM = mk('Run 40 km', 'body', 40, 'km', 'workout');
  const MIN = mk('Move 300 minutes', 'body', 300, 'minutes', 'workout');
  const SLEEP = mk('Seven hours for ten nights', 'body', 10, 'nights', 'sleep');
  const BOOKS = mk('Read two books', 'mind', 2, 'books', 'book');
  const OTHER = mk('Meditate ten times', 'spirit', 10, 'sessions', 'none');
  const prog = (uc) => psql(`select progress from user_challenges where id='${uc}'`);
  const logs = (uc) => psql(`select coalesce(string_agg(amount||':'||source, ',' order by amount, source),'') from progress_logs where user_challenge_id='${uc}'`);

  // ── page before anything is connected
  await page.goto(B + '/profile'); await page.locator('#apps').evaluate((d) => (d.open = true)); await page.waitForSelector('a:has-text("Connect an app")');
  await page.click('a:has-text("Connect an app")'); await page.waitForSelector('h1:has-text("Let your apps log progress")');
  check('three apps offered', (await page.locator('[data-app]').count()) === 3 && (await page.locator('a:has-text("Connect Strava")').count()) === 1 && (await page.locator('a:has-text("Connect Fitbit")').count()) === 1 && (await page.locator('#ol-username').count()) === 1);
  const auto0 = await page.locator('main').last().innerText();
  check('matching challenges listed, others not', ['Train six times', 'Run 40 km', 'Seven hours for ten nights', 'Read two books'].every(t => auto0.includes(t)) && !auto0.includes('Meditate') && auto0.includes('Connect Strava or Fitbit to log this automatically'));

  // ── Strava: refused, missing permission, then connected
  await control({ strava: { mode: 'deny' } });
  await page.click('a:has-text("Connect Strava")'); await page.waitForSelector('div[role=alert]:has-text("did not allow ASCEND to read from Strava")'); check('refusing at Strava is explained', psql(`select count(*) from integrations`) === '0');
  await control({ strava: { mode: 'ok', scope: 'read' } });
  await page.click('a:has-text("Connect Strava")'); await page.waitForSelector('div[role=alert]:has-text("permission to read your activities was switched off")'); check('unticked permission is explained', psql(`select count(*) from integrations`) === '0');
  let res = await page.goto(B + '/api/integrations/strava/callback?code=stolen&state=forged&scope=read,activity:read'); await page.waitForSelector('div[role=alert]:has-text("took too long or was started in another browser")');
  check('a forged callback connects nothing', psql(`select count(*) from integrations`) === '0');
  await control({ strava: { scope: 'read,activity:read', activities: [
    { id: 9001, name: 'Morning Run', sport_type: 'Run', start_date_local: day(0) + 'T07:10:00Z', moving_time: 1860, distance: 5230.4 },
    { id: 9002, name: 'Evening Ride', sport_type: 'Ride', start_date_local: day(0) + 'T18:00:00Z', moving_time: 3600, distance: 20000 },
    { id: 9003, name: 'Old Run', sport_type: 'TrailRun', start_date_local: day(-10) + 'T07:00:00Z', moving_time: 2400, distance: 8000 },
  ] } });
  await page.click('a:has-text("Connect Strava")'); await page.waitForSelector('div[role=status]:has-text("Strava is connected.")');
  check('connected as the Strava athlete', (await page.locator('[data-app=strava]').innerText()).includes('Ada Runner') && (await page.locator('[data-app=strava]').innerText()).includes('Connected'));
  check('workouts counted one each, only inside the challenge dates', logs(WORK) === '1.00:strava,1.00:strava' && prog(WORK) === '2.00', logs(WORK));
  check('kilometres taken from the activities', logs(KM) === '5.23:strava,20.00:strava' && prog(KM) === '25.23', logs(KM));
  check('minutes taken from the activities', logs(MIN) === '31.00:strava,60.00:strava', logs(MIN));
  check('other challenges untouched', logs(SLEEP) === '' && logs(BOOKS) === '' && logs(OTHER) === '');
  const recent = await page.locator('ul[aria-label="Imported activity"]').innerText();
  check('imported list shows all three', recent.includes('Morning Run (Run)') && recent.includes('Old Run (Trail Run)') && recent.includes('5.2 km') && recent.includes('31 min'), recent.replace(/\n+/g, ' / ').slice(0, 200));
  check('tokens stored where no client can read them', psql(`select access_token||'|'||refresh_token from integration_tokens`) === 'strava-access-1|strava-refresh-1');
  await page.screenshot({ path: OUT + '01-connected-apps.png', fullPage: true });

  // challenge page: labels
  await page.goto(B + '/challenges/' + KM); await page.waitForSelector('[data-source=strava]');
  const logText = await page.locator('ul[aria-label="Progress history"]').innerText();
  check('entries are labelled and named', logText.includes('from Strava') && logText.includes('Morning Run (Run)') && (await page.locator('[data-auto-import]').innerText()).includes('Strava logs this for you'), logText.replace(/\n+/g, ' / '));
  await page.screenshot({ path: OUT + '02-challenge.png', fullPage: true });
  // no duplicates on re-import; a deleted entry is not re-added
  await page.click('button[aria-label^="Delete the entry"] >> nth=0'); await page.waitForFunction(() => document.querySelectorAll('[data-source=strava]').length === 1);
  psql(`update integrations set last_synced_at = now() - interval '2 hours'`);
  await page.goto(B + '/profile/integrations'); await page.waitForSelector('button:has-text("Import now")');
  await page.click('button:has-text("Import now")'); await page.waitForSelector('text=Up to date. Nothing new to log.');
  check('importing again adds nothing, and a deleted entry stays deleted', logs(WORK) === '1.00:strava,1.00:strava' && psql(`select count(*) from progress_logs where user_challenge_id='${KM}'`) === '1' && psql(`select count(*) from external_activities`) === '3');

  // manual entries cannot be passed off as imported
  const ta = await token(a.email), tb = await token(b.email);
  let r = await rest(ta, 'POST', 'progress_logs', { user_challenge_id: KM, user_id: a.id, amount: 30, logged_on: day(0), source: 'strava' });
  check('a client cannot label its own entry "from Strava"', r.status >= 400 && psql(`select count(*) from progress_logs where amount = 30`) === '0', r.status + ' ' + r.text.slice(0, 80));
  r = await rest(ta, 'POST', 'progress_logs', { user_challenge_id: KM, user_id: a.id, amount: 3, logged_on: day(0) }); check('manual logging still works', r.status === 201 && logs(KM).includes('3.00:manual'));
  for (const [what, method, path, body] of [
    ['read tokens', 'GET', 'integration_tokens?select=access_token'], ['insert a connection', 'POST', 'integrations', { user_id: a.id, provider: 'fitbit', external_id: 'x' }],
    ['insert an activity', 'POST', 'external_activities', { user_id: a.id, provider: 'strava', external_id: 'fake', kind: 'workout', title: 'Fake', occurred_on: day(0) }],
    ['edit a connection', 'PATCH', `integrations?user_id=eq.${a.id}`, { external_name: 'Hacked' }], ['read links', 'GET', 'activity_links?select=activity_id'],
    ['call save_integration', 'POST', 'rpc/save_integration', { p_user: a.id, p_provider: 'fitbit', p_external_id: 'x', p_name: 'x', p_access: 'x', p_refresh: 'x', p_expires: null }],
    ['call claim_integration_sync', 'POST', 'rpc/claim_integration_sync', { p_user: a.id, p_provider: 'strava' }],
    ['call finish_integration_sync', 'POST', 'rpc/finish_integration_sync', { p_user: a.id, p_provider: 'strava', p_items: [{ external_id: 'f', kind: 'workout', title: 'Fake', occurred_on: day(0), distance_km: 500 }] }],
    ['call apply_external_activities', 'POST', 'rpc/apply_external_activities', { p_user: a.id }], ['call integrations_due', 'POST', 'rpc/integrations_due', {}],
  ]) { r = await rest(ta, method, path, body); check('client cannot ' + what, r.status >= 400 && r.status !== 404, r.status + ' ' + r.text.slice(0, 70)); }
  r = await rest(tb, 'GET', 'integrations?select=provider'); const r2 = await rest(tb, 'GET', 'external_activities?select=id');
  check('another person sees none of it', r.text === '[]' && r2.text === '[]');
  r = await rest(tb, 'POST', 'rpc/set_auto_import', { p_user_challenge_id: KM, p_on: false }); check('another person cannot change the setting', r.status === 400 && psql(`select auto_import::text from user_challenges where id='${KM}'`) === 'true');

  // same Strava account on a second ASCEND account
  await b.page.goto(B + '/profile/integrations'); await b.page.click('a:has-text("Connect Strava")'); await b.page.waitForSelector('div[role=alert]:has-text("already connected to another ASCEND account")');
  check('one Strava account feeds one ASCEND account', psql(`select count(*) from integrations`) === '1');

  // ── switch off per challenge
  await page.click('button[role=switch][aria-label="Log “Train six times” automatically"]'); await page.waitForSelector('button[role=switch][aria-label="Log “Train six times” automatically"][aria-checked=false]');
  await control({ strava: { activities: [{ id: 9004, name: 'Lunch Walk', sport_type: 'Walk', start_date_local: day(0) + 'T12:00:00Z', moving_time: 1200, distance: 2000 }] } });
  psql(`update integrations set last_synced_at = now() - interval '2 hours'`);
  await page.click('button:has-text("Import now")'); await page.waitForSelector('text=/Up to date. 2 new entries were logged/');
  check('switched-off challenge is skipped, the others get it', prog(WORK) === '2.00' && logs(MIN).includes('20.00:strava') && logs(KM).includes('2.00:strava'), logs(WORK) + ' | ' + logs(KM));
  await page.click('button[role=switch][aria-label="Log “Train six times” automatically"]'); await page.waitForSelector('button[role=switch][aria-label="Log “Train six times” automatically"][aria-checked=true]');
  await page.waitForFunction(() => true); await new Promise(r => setTimeout(r, 800));
  check('switching it back on catches up', prog(WORK) === '3.00', prog(WORK));

  // ── Fitbit
  await control({ fitbit: { activities: [{ logId: 501, activityName: 'Treadmill', startTime: day(0) + 'T06:30:00.000+01:00', activeDuration: 1800000, distance: 2.5, distanceUnit: 'Kilometer', steps: 4100 }, { logId: 502, activityName: 'Hike', startTime: day(-1) + 'T10:00:00.000+01:00', activeDuration: 5400000, distance: 3, distanceUnit: 'Mile', steps: 9000 }],
    sleep: [{ logId: 701, dateOfSleep: day(0), minutesAsleep: 452, isMainSleep: true }, { logId: 702, dateOfSleep: day(-1), minutesAsleep: 380, isMainSleep: true }, { logId: 703, dateOfSleep: day(0), minutesAsleep: 480, isMainSleep: false }] } });
  await page.click('a:has-text("Connect Fitbit")'); await page.waitForSelector('div[role=status]:has-text("Fitbit is connected.")');
  check('Fitbit workouts counted; miles converted', prog(WORK) === '5.00' && logs(KM).includes('2.50:fitbit') && logs(KM).includes('4.83:fitbit'), logs(KM));
  check('only nights of seven hours count; naps ignored', logs(SLEEP) === '1.00:fitbit' && psql(`select count(*) from external_activities where kind='sleep'`) === '2', logs(SLEEP));
  check('Fitbit token sent with Basic client auth', (await calls()).some(c => c.path === '/fitbit/oauth2/token' && c.auth && c.auth.startsWith('Basic ')));
  // expired token → refreshed once, new pair saved
  psql(`update integration_tokens t set expires_at = now() - interval '1 minute' from integrations i where i.id = t.integration_id and i.provider='fitbit'; update integrations set last_synced_at = now() - interval '2 hours'`);
  await control({ fitbit: { activities: [{ logId: 503, activityName: 'Swim', startTime: day(0) + 'T19:00:00.000+01:00', activeDuration: 2400000, distance: 1, distanceUnit: 'Kilometer', steps: 0 }] } });
  await page.click('button:has-text("Import now")'); await page.waitForSelector('text=/Up to date. \\d new entries were logged/');
  check('expired sign-in refreshed and the new pair saved', psql(`select access_token||'|'||refresh_token from integration_tokens t join integrations i on i.id=t.integration_id where i.provider='fitbit'`) === 'fb-access-2|fb-refresh-2' && prog(WORK) === '6.00');
  // refresh refused → needs reconnecting
  psql(`update integration_tokens t set expires_at = now() - interval '1 minute' from integrations i where i.id = t.integration_id and i.provider='fitbit'; update integrations set last_synced_at = now() - interval '2 hours'`);
  await control({ fitbit: { refreshMode: 'revoked' } });
  await page.click('button:has-text("Import now")'); await page.waitForSelector('div[role=alert]:has-text("Fitbit: Connect it again")');
  await page.waitForSelector('[data-app=fitbit] >> text=Needs reconnecting'); check('withdrawn access is shown, with a reconnect button', (await page.locator('a:has-text("Reconnect Fitbit")').count()) === 1 && psql(`select status from integrations where provider='fitbit'`) === 'needs_reconnect');
  await control({ fitbit: { refreshMode: 'ok', n: 5, refresh: 'fb-refresh-5' } });
  await page.click('a:has-text("Reconnect Fitbit")'); await page.waitForSelector('div[role=status]:has-text("Fitbit is connected.")');
  check('reconnecting restores it without duplicates', psql(`select status from integrations where provider='fitbit'`) === 'connected' && prog(WORK) === '6.00');
  // provider down → message, nothing lost
  await control({ strava: { mode: 'down' } }); psql(`update integrations set last_synced_at = now() - interval '2 hours'`);
  await page.click('button:has-text("Import now")'); await page.waitForSelector('div[role=alert]:has-text("Strava did not return your activities")');
  check('an outage is reported and the connection kept', psql(`select status||'|'||(last_error is not null) from integrations where provider='strava'`) === 'connected|true');
  await control({ strava: { mode: 'ok' } });

  // ── Open Library
  await control({ ol: { users: { hidden: 'private', adareads: [
    { work: { title: 'Deep Work', key: '/works/OL1W', author_names: ['Cal Newport'] }, logged_date: day(0).replace(/-/g, '/') + ', 08:15:00' },
    { work: { title: 'Old Favourite', key: '/works/OL2W', author_names: ['Someone'] }, logged_date: day(-30).replace(/-/g, '/') + ', 08:15:00' },
  ] }, search: [{ key: '/works/OL1W', title: 'Deep Work', author_name: ['Cal Newport'], first_publish_year: 2016, cover_i: 1234 }, { key: '/works/OL9W', title: 'Deep Thinking', author_name: ['Garry Kasparov'], first_publish_year: 2017 }] } });
  await page.fill('#ol-username', 'x'); check('too-short username cannot be sent', await page.locator('[data-app=openlibrary] button:has-text("Connect")').isDisabled());
  await page.fill('#ol-username', 'nobody-here'); await page.click('[data-app=openlibrary] button:has-text("Connect")'); await page.waitForSelector('div[role=alert]:has-text("no account with that username")'); check('unknown username explained', true);
  await page.fill('#ol-username', 'hidden'); await page.click('[data-app=openlibrary] button:has-text("Connect")'); await page.waitForSelector('div[role=alert]:has-text("reading log is private")'); check('private reading log explained', true);
  await page.fill('#ol-username', 'https://openlibrary.org/people/AdaReads/books'); await page.click('[data-app=openlibrary] button:has-text("Connect")');
  await page.waitForSelector('div[role=status]:has-text("Open Library is connected. 1 finished book was logged.")');
  check('finished book counted once; older book ignored', logs(BOOKS) === '1.00:openlibrary' && psql(`select note from progress_logs where user_challenge_id='${BOOKS}'`) === 'Deep Work — Cal Newport');
  check('nothing about the person was sent to Open Library', (await calls()).filter(c => c.path.startsWith('/ol/')).every(c => !c.query.includes('example.com') && !c.body && !c.auth));
  await page.goto(B + '/profile/integrations'); await page.waitForSelector('[data-app=openlibrary] >> text=Connected'); await page.screenshot({ path: OUT + '03-all-connected.png', fullPage: true });

  // book search
  await page.goto(B + '/challenges/' + BOOKS); await page.waitForSelector('#log-book');
  await page.fill('#log-book', 'deep'); await page.waitForSelector('ul[aria-label="Books found"] button');
  check('book search lists matches', (await page.locator('ul[aria-label="Books found"] li').count()) === 2);
  await page.click('ul[aria-label="Books found"] button:has-text("Deep Thinking")');
  check('picking a book fills the note', (await page.inputValue('#log-note')) === 'Deep Thinking — Garry Kasparov');
  await page.screenshot({ path: OUT + '04-book-search.png' });
  await control({ ol: { search: 'down' } }); await page.fill('#log-book', 'anything'); await page.waitForSelector('text=Book search is not answering right now'); check('search outage leaves typing by hand', true);

  // ── scheduled job
  await control({ strava: { activities: [{ id: 9005, name: 'Cron Run', sport_type: 'Run', start_date_local: day(0) + 'T20:00:00Z', moving_time: 600, distance: 1000 }] } });
  psql(`update integrations set last_synced_at = now() - interval '7 hours'`);
  let cron = await fetch(B + '/api/cron/notifications'); check('scheduled job refuses callers without the secret', cron.status === 401);
  cron = await fetch(B + '/api/cron/notifications', { headers: { Authorization: 'Bearer test-cron-secret' } }); const cj = await cron.json();
  check('scheduled job imports for everyone due', cron.status === 200 && cj.imported === 3 && logs(KM).includes('1.00:strava'), JSON.stringify(cj));

  // ── under squad review nothing is added
  psql(`update user_challenges set verification_requested_at = now() where id='${MIN}'`);
  await control({ strava: { activities: [{ id: 9006, name: 'During Review', sport_type: 'Run', start_date_local: day(0) + 'T21:00:00Z', moving_time: 900, distance: 1500 }] } });
  psql(`update integrations set last_synced_at = now() - interval '2 hours'`);
  await page.goto(B + '/profile/integrations'); await page.click('button:has-text("Import now")'); await page.waitForSelector('text=/Up to date/');
  check('a challenge under squad review is left alone', !logs(MIN).includes('15.00') && logs(KM).includes('1.50:strava'));
  psql(`update user_challenges set verification_requested_at = null where id='${MIN}'`);

  // ── disconnect and delete imported data
  const before = prog(KM);
  await page.click('[data-app=strava] button:has-text("Disconnect…")'); await page.click('button:has-text("Yes, disconnect")'); await page.waitForSelector('text=Strava is disconnected.');
  check('disconnect removes the connection and tokens, tells Strava, keeps progress', psql(`select (select count(*) from integrations where provider='strava')||'|'||(select count(*) from integration_tokens)||'|'||(select count(*) from external_activities where provider='strava')`) === '0|1|6' && prog(KM) === before && (await calls()).some(c => c.path === '/strava/oauth/deauthorize' && c.auth === 'Bearer strava-access-1'), psql(`select (select count(*) from integrations where provider='strava')||'|'||(select count(*) from integration_tokens)||'|'||(select count(*) from external_activities where provider='strava')`));
  await page.click('button:has-text("ASCEND still holds 6 imported items from Strava")'); await page.click('button:has-text("Yes, delete")'); await page.waitForSelector('text=What was imported from Strava has been deleted.');
  check('deleting imported data removes it and its entries on running challenges', psql(`select count(*) from external_activities where provider='strava'`) === '0' && !logs(KM).includes('strava') && logs(KM).includes('fitbit') && logs(KM).includes('manual'), logs(KM));
  r = await rest(ta, 'POST', 'rpc/forget_imported_activities', { p_provider: 'fitbit' }); check('data of a connected app cannot be deleted before disconnecting', r.text.includes('disconnect the app first'));

  // ── suspended account
  psql(`update profiles set suspended_at = now(), suspended_reason = 'testing the lock' where id='${a.id}'; update integrations set last_synced_at = now() - interval '2 hours'`);
  const sres = await page.request.post(B + '/api/integrations/sync'); check('a suspended account cannot import', sres.status() === 403, String(sres.status()));
  psql(`update profiles set suspended_at = null, suspended_reason = null where id='${a.id}'`);

  // ── admin view, mobile
  psql(`insert into platform_admins (user_id) values ('${a.id}')`);
  await page.goto(B + '/admin/system'); await page.waitForSelector('h2:has-text("Integrations in use")');
  const sys = await page.locator('main').last().innerText();
  check('admin sees which apps are set up and how much they are used', sys.includes('Strava (STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET): set') && /Fitbit connections\s+1/.test(sys) && /Open Library connections\s+1/.test(sys) && !sys.includes('ssecret') && !sys.includes('fsecret'));
  const m = await browser.newContext({ ...devices['iPhone 13'], storageState: await a.ctx.storageState() });
  const mp = await m.newPage(); mp.on('pageerror', e => errors.push('mobile PAGEERROR ' + e.message));
  for (const path of ['/profile/integrations', '/challenges/' + KM, '/challenges/' + BOOKS, '/profile']) { await mp.goto(B + path); await mp.waitForSelector('main h1'); const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); check('mobile no overflow ' + path.replace(/[0-9a-f-]{36}/, ':id'), over <= 0, String(over)); }
  await mp.goto(B + '/profile/integrations'); await mp.waitForSelector('[data-app]'); await mp.screenshot({ path: OUT + '05-mobile.png' });

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
