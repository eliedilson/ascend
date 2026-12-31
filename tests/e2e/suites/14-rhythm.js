// A kinder rhythm: pausing a mission, break mode, quiet hours, and coming back after time away.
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Lisbon' });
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
  const email = `p14_${stamp}@example.com`;
  const U = await signup(page, email, 'Rhea');
  const tok = await token(email);
  const open = async () => { await page.goto(B + '/dashboard'); await page.waitForSelector('[data-today]'); };
  const text = (sel) => page.locator(sel).innerText();
  // dates only move through the database's own functions; tests move time the same way
  const shift = (sql) => psql(`select set_config('ascend.moving_dates','on',false); ${sql}`);
  const deadline = (id) => psql(`select deadline from user_challenges where id='${id}'`);
  async function challenge(title, o = {}) {
    let r = await rest(tok, 'POST', 'challenges', { creator_id: U, title, pillars: o.pillars ?? ['body'], difficulty: 1, cadence: o.cadence ?? 'weekly', target_value: o.target ?? 10, unit: o.unit ?? 'sessions', duration_days: o.duration ?? 30, proof_type: 'reflection', verification_level: 'self' });
    if (r.status !== 201) throw new Error('challenge ' + r.text);
    r = await rest(tok, 'POST', 'user_challenges', { user_id: U, challenge_id: r.json[0].id, status: 'active', visibility: 'private', start_date: o.start ?? day(0), deadline: o.deadline ?? day(29) });
    if (r.status !== 201) throw new Error('uc ' + r.text);
    return r.json[0].id;
  }
  const rpc = (t, fn, args) => rest(t, 'POST', 'rpc/' + fn, args ?? {});

  // ───────────── pause one mission
  const walk = await challenge('Walk every day', { cadence: 'daily', target: 30, unit: 'walks', deadline: day(1) });
  const read = await challenge('Read twelve chapters', { pillars: ['mind'], target: 12, unit: 'chapters', deadline: day(1) });
  await open();
  check('before pausing, the daily mission is next', /Walk every day/.test(await text('[data-today-next]')));
  await page.goto(B + '/challenges/' + walk); await page.waitForSelector('[data-pause-row]');
  let t = await text('[data-pause-row]');
  check('the challenge page explains pausing without pressure', /Life happens/.test(t) && /date moves forward/.test(t), t);
  await page.click('[data-pause="pause"]');
  await page.waitForSelector('[data-pause="resume"]');
  check('pausing is stored', psql(`select paused_at is not null and status = 'active' from user_challenges where id='${walk}'`) === 't');
  check('a paused challenge shows when it was paused', /Paused since/.test(await text('[data-pause-row]')));
  await open();
  t = await text('[data-today]');
  check('a paused mission leaves Today', !/Walk every day/.test(await text('[data-today-next]')) && /Read twelve chapters/.test(await text('[data-today-next]')));
  check('it is listed as paused, with a way back', (await page.locator('[data-today-paused] [data-pause="resume"]').count()) === 1 && /Walk every day/.test(await text('[data-today-paused]')));
  check('its card says Paused instead of counting days', (await page.locator('article:has-text("Walk every day") [data-paused]').count()) === 1);
  // reminders: both are due tomorrow, only the running one is reminded
  psql(`delete from notifications where user_id='${U}'; select generate_due_notifications('${U}')`);
  check('no deadline reminder for a paused mission', psql(`select string_agg(title, '|' order by title) from notifications where user_id='${U}' and type='deadline'`) === 'Due tomorrow: Read twelve chapters');
  // five days pass
  shift(`update user_challenges set paused_at = now() - interval '5 days' where id='${walk}'`);
  const before = deadline(walk);
  await open(); await page.click('[data-today-paused] [data-pause="resume"]');
  await page.waitForFunction(() => !document.querySelector('[data-today-paused]'));
  check('resuming gives back every paused day', deadline(walk) === day(6) && before === day(1) && psql(`select paused_at is null from user_challenges where id='${walk}'`) === 't', deadline(walk));
  check('the mission is back in Today', /Walk every day/.test(await text('[data-today]')));
  // the rules live in the database
  let r = await rest(tok, 'PATCH', `user_challenges?id=eq.${walk}`, { paused_at: new Date().toISOString() });
  check('paused_at cannot be written directly', r.status >= 400, r.status);
  r = await rest(tok, 'PATCH', `user_challenges?id=eq.${walk}`, { deadline: day(200) });
  check('a deadline still cannot be moved by hand', r.status >= 400 && deadline(walk) === day(6), r.status);
  r = await rpc(tok, 'resume_challenge', { p_user_challenge_id: walk });
  check('resuming something that is not paused is refused', r.status >= 400 && /not paused/.test(r.text), r.text);
  const octx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const op = await octx.newPage();
  const email2 = `p14b_${stamp}@example.com`; const V = await signup(op, email2, 'Other'); const tok2 = await token(email2);
  r = await rpc(tok2, 'pause_challenge', { p_user_challenge_id: walk });
  check('nobody can pause someone else’s challenge', r.status >= 400 && /not found/.test(r.text) && psql(`select paused_at is null from user_challenges where id='${walk}'`) === 't', r.text);
  r = await rest(tok2, 'GET', `breaks?select=id`);
  check('breaks are private to their owner', r.status === 200 && r.json.length === 0);
  r = await fetch(`${API}/rest/v1/rpc/my_rhythm`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: '{}' });
  check('signed-out visitors cannot call the rhythm functions', r.status >= 400, r.status);
  for (const fn of ['move_open_dates', 'finish_break', 'settle_break']) {
    r = await rpc(tok2, fn, fn === 'move_open_dates' ? { p_user: U, p_days: 30 } : { p_user: U, p_today: day(0) });
    check(`the internal function ${fn} is not callable from the app`, r.status >= 400, r.status);
  }

  // ───────────── a break
  await page.goto(B + '/profile'); await page.locator('#rhythm').evaluate((d) => (d.open = true)); await page.waitForSelector('#rhythm');
  t = await text('#rhythm');
  check('Settings explains a break plainly', /nothing is due, no reminders go out and your streak is held/.test(t) && (await page.locator('[data-break-state="off"]').count()) === 1, t.slice(0, 200));
  await page.selectOption('#break-days', '14'); await page.click('[data-break="start"]');
  await page.waitForSelector('[data-break-state="on"]');
  check('the break is stored with its end date', psql(`select kind || '|' || started_on || '|' || until_on || '|' || (ended_on is null) from breaks where user_id='${U}'`) === `break|${day(0)}|${day(14)}|true`);
  r = await rpc(tok, 'start_break', { p_days: 7 });
  check('a second break cannot start while one is running', r.status >= 400 && /already on a break/.test(r.text), r.text);
  r = await rpc(tok2, 'start_break', { p_days: 61 });
  check('a break is at most 60 days', r.status >= 400 && /between 1 and 60/.test(r.text), r.text);
  await open();
  t = await text('[data-today]');
  check('Today rests during a break', (await text('[data-today-headline]')) === 'You are on a break.' && (await page.locator('[data-today-break]').count()) === 1 && (await page.locator('[data-today-next]').count()) === 0 && (await page.locator('[data-today-list]').count()) === 0, t.slice(0, 200));
  check('the break card says what is held', /Nothing is due and no reminders go out/.test(t) && /streak is held/.test(t));
  check('no shame or pressure words while resting', !/overdue|urgent|hurry|behind|missed|failed|last chance/i.test(t), t.replace(/\n+/g, ' / ').slice(0, 300));
  await page.screenshot({ path: OUT + '14-break.png' });
  psql(`delete from notifications where user_id='${U}'; select generate_due_notifications('${U}')`);
  check('no deadline or streak reminders during a break', psql(`select count(*) from notifications where user_id='${U}' and type in ('deadline','streak_risk')`) === '0');
  // four days in, the person ends it early
  psql(`update breaks set started_on = started_on - 4 where user_id='${U}' and ended_on is null`);
  const d0 = [deadline(walk), deadline(read)];
  await page.click('[data-break="end"]');
  await page.waitForFunction(() => document.querySelector('[data-today-headline]')?.textContent !== 'You are on a break.');
  check('ending early moves every running date by the days taken', deadline(walk) === day(10) && deadline(read) === day(5) && d0.join() === [day(6), day(1)].join(), deadline(walk) + ' ' + deadline(read));
  check('the break is closed with the days it moved', psql(`select days_moved || '|' || ended_on from breaks where user_id='${U}' and kind='break'`) === `4|${day(0)}`);
  // a break that runs its course ends by itself
  psql(`delete from breaks where user_id='${U}'`);
  await rpc(tok, 'start_break', { p_days: 7 });
  psql(`update breaks set started_on = started_on - 10, until_on = until_on - 10 where user_id='${U}'`);
  await open();
  check('a finished break settles itself and moves dates by its full length', psql(`select days_moved || '|' || ended_on from breaks where user_id='${U}'`) === `7|${day(-3)}` && deadline(read) === day(12) && (await text('[data-today-headline]')) !== 'You are on a break.', deadline(read));

  // ───────────── a planned break holds the streak
  const done = await challenge('One long run', { target: 1, unit: 'runs' });
  psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${done}', '${U}', 1, '${day(0)}')`);
  r = await rpc(tok, 'complete_challenge', { p_user_challenge_id: done });
  check('a challenge completes as before', r.status < 300, r.text);
  psql(`update verifications set verified_at = now() - interval '14 days' where user_challenge_id='${done}'; update user_challenges set completed_at = now() - interval '14 days' where id='${done}'; delete from breaks where user_id='${U}';`);
  check('two weeks without verifying ends a streak, as before', psql(`select weekly_streak('${U}')`) === '0');
  psql(`insert into breaks (user_id, kind, started_on, until_on, ended_on, days_moved) values ('${U}', 'break', '${day(-9)}', '${day(-5)}', '${day(-5)}', 4)`);
  check('a planned break over the empty week holds the streak', psql(`select weekly_streak('${U}')`) === '1');
  psql(`update breaks set kind = 'return' where user_id='${U}'`);
  check('time away without a planned break does not', psql(`select weekly_streak('${U}')`) === '0');
  psql(`update breaks set kind = 'break' where user_id='${U}'`);
  await open();
  check('Mission Control shows the same held streak', (await text('[data-streak]')).replace(/\s+/g, '') === '1week', await text('[data-streak]'));

  // ───────────── kinder streaks: a missed week lowers the bonus one step, it does not reset it
  psql(`delete from breaks where user_id='${U}'`);
  await open();
  check('with no bonus running, Mission Control carries no note about streak rules', (await page.locator('[data-streak-note]').count()) === 0 && !/up to \+50%/.test(await page.locator('main').innerText()));
  const bonus = (at = 'now()') => psql(`select streak_bonus_pct('${U}', ${at})`);
  check('one verified week two weeks ago, then a missed week: the single step is gone', bonus() === '0' && bonus(`now() - interval '14 days'`) === '10' && bonus(`now() - interval '7 days'`) === '10');
  // six more verified weeks before it: weeks -8 to -2 verified, week -1 missed, nothing yet this week
  psql(`set session_replication_role = replica; insert into verifications (user_challenge_id, user_id, level, base_xp, streak_weeks, streak_bonus_pct, xp_awarded, pillar_points, verified_at) select gen_random_uuid(), user_id, level, base_xp, 0, 0, xp_awarded, pillar_points, verified_at - (n || ' weeks')::interval from verifications, generate_series(1, 6) n where user_challenge_id='${done}';`);
  check('the streak itself still counts weeks in a row', psql(`select weekly_streak('${U}')`) === '0' && psql(`select weekly_streak('${U}', now() - interval '14 days')`) === '7');
  check('after seven verified weeks, one missed week leaves +40%, not zero', bonus() === '40', bonus());
  check('never missing a week gives the same bonus as before', bonus(`now() - interval '14 days'`) === '50' && bonus(`now() - interval '42 days'`) === '30');
  check('each further missed week takes one more step, down to zero', bonus(`now() + interval '14 days'`) === '20' && bonus(`now() + interval '70 days'`) === '0');
  psql(`insert into breaks (user_id, kind, started_on, until_on, ended_on, days_moved) values ('${U}', 'break', '${day(-9)}', '${day(-5)}', '${day(-5)}', 0)`);
  check('a planned break over the missed week keeps the full bonus', bonus() === '50', bonus());
  psql(`delete from breaks where user_id='${U}'`);
  const again = await challenge('One easy walk', { target: 1, unit: 'walks' });
  psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${again}', '${U}', 1, '${day(0)}')`);
  r = await rpc(tok, 'complete_challenge', { p_user_challenge_id: again });
  check('the next verified challenge really earns the stepped-down bonus', r.status < 300 && psql(`select streak_bonus_pct || '|' || streak_weeks from verifications where user_challenge_id='${again}'`) === '40|0', r.text.slice(0, 200));
  check('and that week raises the bonus back to +50%', bonus() === '50');
  r = await rpc(tok, 'streak_bonus_pct', { p_user_id: U }); check('the bonus function is not callable from the browser', r.status >= 400);
  psql(`delete from verifications where user_id='${U}' and user_challenge_id not in ('${done}', '${again}'); update verifications set verified_at = now() - interval '14 days' where user_challenge_id='${again}'; update user_challenges set completed_at = now() - interval '14 days' where id='${again}';`);
  psql(`insert into breaks (user_id, kind, started_on, until_on, ended_on, days_moved) values ('${U}', 'break', '${day(-9)}', '${day(-5)}', '${day(-5)}', 4)`);

  // ───────────── coming back after time away
  psql(`delete from breaks where user_id='${U}'; update progress_logs set logged_on = logged_on - 12 where user_id='${U}'; update user_challenges set created_at = created_at - interval '12 days' where user_id='${U}'; update verifications set verified_at = verified_at - interval '12 days' where user_id='${U}';`);
  shift(`update user_challenges set start_date = '${day(-20)}', deadline = '${day(-3)}' where id='${read}'; update user_challenges set deadline = '${day(4)}' where id='${walk}'`);
  const xp = psql(`select xp from profiles where id='${U}'`);
  await open();
  t = await text('[data-today]');
  check('after twelve days away, Today welcomes the person back', (await text('[data-today-headline]')) === 'Welcome back.' && /It has been 12 days/.test(await text('[data-today-welcome]')), t.slice(0, 200));
  check('it says nothing was lost', /Everything you earned is exactly where you left it/.test(t));
  check('no shame or pressure words on return', !/overdue|urgent|hurry|missed|failed|last chance|you lost|broke your/i.test(await text('[data-today-welcome]')));
  await page.screenshot({ path: OUT + '14-welcome-back.png' });
  await page.click('[data-welcome="move"]');
  await page.waitForFunction(() => !document.querySelector('[data-today-welcome]'));
  check('one click moves every running date by the days away', deadline(read) === day(9) && deadline(walk) === day(16), deadline(read) + ' ' + deadline(walk));
  check('XP is untouched by coming back', psql(`select xp from profiles where id='${U}'`) === xp);
  check('the past-date decision is gone with it', (await page.locator('[data-today-attention]').count()) === 0 || !/Read twelve chapters/.test(await text('[data-today-attention]')));
  r = await rpc(tok, 'welcome_back', { p_move: true });
  check('the same gap cannot be moved twice', r.status >= 400 && /nothing to move/.test(r.text) && deadline(read) === day(9), r.text);
  // the other choice: keep the dates
  psql(`update breaks set started_on = started_on - 9, until_on = until_on - 9, ended_on = ended_on - 9 where user_id='${U}'`);
  await open();
  check('nine days later the welcome is offered again', /It has been 9 days/.test(await text('[data-today-welcome]')));
  await page.click('[data-welcome="keep"]');
  await page.waitForFunction(() => !document.querySelector('[data-today-welcome]'));
  check('keeping the dates closes the gap without moving anything', deadline(read) === day(9) && psql(`select count(*) from breaks where user_id='${U}' and kind='return' and days_moved = 0`) === '1');

  // ───────────── quiet hours
  await page.goto(B + '/profile'); await page.locator('#rhythm').evaluate((d) => (d.open = true)); await page.waitForSelector('[data-quiet]');
  await page.check('#quiet-on');
  check('the device time zone is picked up', (await text('[data-quiet-zone]')) === 'Europe/Lisbon');
  const hour = new Date().getUTCHours(); // Lisbon is on UTC in December
  await page.selectOption('#quiet-from', String(hour)); await page.selectOption('#quiet-to', String((hour + 1) % 24));
  await page.click('[data-quiet-save]'); await page.waitForSelector('[data-quiet] [role=status]');
  check('quiet hours are stored', psql(`select quiet_start || '|' || quiet_end || '|' || timezone from profiles where id='${U}'`) === `${hour}|${(hour + 1) % 24}|Europe/Lisbon`);
  psql(`delete from notifications where user_id='${U}';
    insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${U}', 'https://push.example.com/quiet-${stamp}', repeat('a', 87), repeat('b', 22));
    insert into notifications (user_id, type, title, dedupe_key, push_status, email_status) values ('${U}', 'squad_activity', 'Held while quiet', 'quiet-${stamp}', 'pending', 'pending');`);
  check('a push waits during quiet hours', psql(`select count(*) from claim_pending_pushes(50) where endpoint like '%quiet-${stamp}'`) === '0' && psql(`select push_status from notifications where dedupe_key='quiet-${stamp}'`) === 'pending');
  check('an email waits during quiet hours', psql(`select count(*) from pending_notification_emails(50) where title = 'Held while quiet'`) === '0');
  await page.reload(); await page.locator('#rhythm').evaluate((d) => (d.open = true)); await page.waitForSelector('[data-quiet]');
  check('the saved hours are shown again', (await page.isChecked('#quiet-on')) && (await page.inputValue('#quiet-from')) === String(hour));
  await page.screenshot({ path: OUT + '14-settings.png', fullPage: true });
  await page.uncheck('#quiet-on'); await page.click('[data-quiet-save]'); await page.waitForSelector('[data-quiet] [role=status]:has-text("off")');
  check('with quiet hours off the email and the push go out', psql(`select count(*) from pending_notification_emails(50) where title = 'Held while quiet'`) === '1' && psql(`select count(*) from claim_pending_pushes(50); select push_status from notifications where dedupe_key='quiet-${stamp}'`).endsWith('sent'));
  r = await rpc(tok, 'set_quiet_hours', { p_start: 22, p_end: 7, p_timezone: 'Europe/Paris' });
  check('overnight quiet hours follow the person’s own clock', r.status < 300 && psql(`select in_quiet_hours('${U}', '2026-07-01 21:30+00') || '|' || in_quiet_hours('${U}', '2026-07-01 04:59+00') || '|' || in_quiet_hours('${U}', '2026-07-01 05:00+00') || '|' || in_quiet_hours('${U}', '2026-07-01 12:00+00')`) === 'true|true|false|false', psql(`select in_quiet_hours('${U}', '2026-07-01 21:30+00')`));
  r = await rpc(tok, 'set_quiet_hours', { p_start: 22, p_end: 7, p_timezone: 'Mars/Olympus' });
  check('an unknown time zone is refused', r.status >= 400 && /not recognised/.test(r.text), r.text);
  r = await rpc(tok, 'set_quiet_hours', { p_start: 5, p_end: 5, p_timezone: 'UTC' });
  check('start and end must differ', r.status >= 400, r.text);
  r = await rest(tok, 'PATCH', `profiles?id=eq.${U}`, { timezone: 'Nowhere/Land' });
  check('the time zone cannot be written around the check', r.status >= 400, r.status);

  // ───────────── phone
  await rpc(tok, 'pause_challenge', { p_user_challenge_id: walk });
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState() }); const mp = await mctx.newPage();
  await mp.goto(B + '/dashboard'); await mp.waitForSelector('[data-today-paused]');
  check('the paused list fits a phone', (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  await mp.locator('[data-today]').screenshot({ path: OUT + '14-today-phone.png' });
  await mp.goto(B + '/profile'); await mp.locator('#rhythm').evaluate((d) => (d.open = true)); await mp.waitForSelector('#rhythm');
  check('the rhythm settings fit a phone', (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
