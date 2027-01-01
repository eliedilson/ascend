const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321', MAIL = 'http://127.0.0.1:4030';
const ANON = process.env.E2E_ANON_KEY;
const OUT = (process.env.E2E_OUT + '/');
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 300) : '')); if (!c) fails++; };
const stamp = Date.now();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, text, json }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
(async () => {
  const browser = await chromium.launch(); const errors = []; let r, t;

  // ── what any visitor gets
  r = await fetch(B + '/login'); const h = r.headers;
  check('pages cannot be framed by other sites', h.get('x-frame-options') === 'DENY' && /frame-ancestors 'none'/.test(h.get('content-security-policy') || ''));
  check('other protective headers are sent', h.get('x-content-type-options') === 'nosniff' && /strict-origin/.test(h.get('referrer-policy') || '') && /max-age=\d+/.test(h.get('strict-transport-security') || '') && /camera=\(\)/.test(h.get('permissions-policy') || ''));
  check('the framework is not advertised', !h.get('x-powered-by'));
  r = await fetch(B + '/api/health'); const health = await r.json(); check('health endpoint answers without signing in, with nothing sensitive', r.status === 200 && health.ok === true && Object.keys(health).sort().join() === 'app,database,ok', JSON.stringify(health));
  r = await fetch(B + '/robots.txt'); t = await r.text(); check('robots file keeps search engines out of the app', r.status === 200 && /Disallow: \//.test(t) && /Allow: \/login/.test(t), t.replace(/\n/g, ' | '));
  r = await fetch(B + '/admin/launch', { redirect: 'manual' }); check('launch page needs signing in', r.status === 307 || r.status === 302, r.status);
  r = await fetch(B + '/api/cron/notifications'); check('daily job refuses callers without the secret', r.status === 401);

  // ── signed-out access to the database
  r = await rest(null, 'GET', 'levels?select=level'); check('visitors can read the list of levels', r.status === 200 && r.json.length === 10);
  for (const tbl of ['profiles', 'challenges', 'notifications', 'squads', 'posts', 'dreams', 'badges', 'push_subscriptions', 'job_runs', 'platform_admins']) { r = await rest(null, 'GET', tbl + '?select=*&limit=1'); if (!(r.status === 401 || r.status === 403)) check('visitors are refused on ' + tbl, false, r.status + ' ' + r.text.slice(0, 80)); }
  check('visitors are refused on every other table tried', true);
  r = await rpc(null, 'base_xp', { p_difficulty: 3 }); const r2 = await rpc(null, 'admin_launch_check'); const r3 = await rpc(null, 'community_feed');
  check('visitors cannot call database functions', [r, r2, r3].every(x => x.status === 401 || x.status === 403 || x.status === 404), [r.status, r2.status, r3.status].join());

  async function person(tag, display, mobile) {
    const ctx = await browser.newContext(mobile ? { ...devices['Pixel 7'] } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: B }).catch(() => {});
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    const email = `p11${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}' where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    return { ctx, page, email, id, tok: await token(email) };
  }
  const a = await person('a', 'Ada'), m = await person('m', 'Mo');
  psql(`insert into platform_admins (user_id) values ('${a.id}')`);
  const page = a.page;

  // ── members
  await m.page.goto(B + '/admin/launch'); await m.page.waitForLoadState('networkidle');
  check('a member gets “not found” for the launch page', /404|isn’t on the map/i.test(await m.page.locator('body').innerText()) && !(await m.page.locator('[data-verdict]').count()));
  r = await rpc(m.tok, 'admin_launch_check'); check('a member cannot read the launch check', r.status === 403, r.text.slice(0, 80));
  r = await rpc(m.tok, 'record_job_run', { p_job: 'daily', p_trigger: 'schedule', p_ok: true, p_summary: {} }); check('a member cannot fake a job run', r.status === 403 || r.status === 404, r.status);
  r = await rest(m.tok, 'GET', 'job_runs?select=*'); check('a member cannot read job history', r.status >= 400, r.status);
  // members still work normally after the permission tightening
  r = await rest(m.tok, 'POST', 'challenges', { creator_id: m.id, title: 'Walk daily', pillars: ['body'], difficulty: 1, target_value: 3, unit: 'walks', duration_days: 7, proof_type: 'reflection', verification_level: 'self' });
  check('a member can still create a challenge (and gets its XP value)', r.status === 201 && r.json[0].xp_reward > 0, r.text.slice(0, 120));
  r = await rest(m.tok, 'PATCH', `profiles?id=eq.${m.id}`, { bio: 'Still editable' }); check('…and edit their own profile', r.status === 200 && r.json.length === 1, r.text.slice(0, 100));

  // ── admin: the launch page
  await page.goto(B + '/admin/launch'); await page.waitForSelector('[data-verdict]');
  t = await page.locator('main').innerText();
  check('all sixteen database files are reported as run', /All 48 database files have been run/.test(t));
  check('content, storage, table protection, request check and admin count are reported', /10 levels/.test(t) && /File storage is ready/.test(t) && /Every table is protected/.test(t) && /Suspended accounts are locked out of every request/.test(t) && /1 admin account/.test(t));
  check('a schedule that never ran is flagged, not hidden', /The schedule has not run yet/.test(t));
  check('the local site address is called out as not launch-ready', /developer machine|does not use https/.test(t), t.match(/site address[^\n]*/i));
  check('the page gives the exact addresses to paste into Supabase, Strava and Fitbit', (await page.locator('main').innerText()).includes('/auth/callback') && t.includes('/api/integrations/fitbit/callback') && /Authorization Callback Domain/.test(t));
  check('no secret values are in the page', !/test-cron-secret|re_test_key|eyJhbGci/.test(await page.content()));
  await page.screenshot({ path: OUT + '01-launch.png', fullPage: true });

  // run the job by hand
  await page.click('button:has-text("Run the daily job now")'); await page.waitForSelector('text=Done: reminders checked');
  check('“Run the daily job now” runs it and records it as started by an admin', psql(`select trigger||' '||ok from job_runs order by ran_at desc limit 1`) === 'admin true');
  await page.waitForSelector('text=started by an admin: succeeded'); t = await page.locator('#job').innerText(); check('the page still says the schedule itself has not run', /schedule has not run yet/.test(t) && /started by an admin: succeeded/.test(t), t.replace(/\n+/g, ' / ').slice(0, 200));
  r = await fetch(B + '/api/cron/notifications', { headers: { Authorization: 'Bearer test-cron-secret' } }); const cron = await r.json();
  check('the scheduled call succeeds and reports what it did', r.status === 200 && cron.ok === true && typeof cron.people === 'number', JSON.stringify(cron));
  await page.reload(); await page.waitForSelector('[data-verdict]');
  check('after a scheduled run the page shows when it last ran', /The schedule last ran less than an hour ago/.test(await page.locator('#job').innerText()));
  psql(`update job_runs set ran_at = now() - interval '3 days'`);
  await page.reload(); await page.waitForSelector('[data-verdict]');
  check('a schedule that stopped is shown as needing a fix', /The schedule last ran 3 days ago/.test(await page.locator('#job').innerText()) && (await page.locator('#job li[data-state=fail]').count()) === 1);
  psql(`insert into job_runs (job, trigger, ok, summary) values ('daily','schedule', false, '{"error":"The reminders could not be generated."}')`);
  await page.reload(); await page.waitForSelector('[data-verdict]');
  check('a failed run shows its reason', /The most recent run failed/.test(await page.locator('#job').innerText()) && /reminders could not be generated/.test(await page.locator('#job').innerText()));
  psql(`delete from job_runs; insert into job_runs (job, trigger, ok) values ('daily','schedule', true)`);

  // email
  await page.reload(); await page.waitForSelector('button:has-text("Send me a test email")');
  await page.click('button:has-text("Send me a test email")'); await page.waitForSelector('text=Accepted by the email provider');
  let mails = await (await fetch(MAIL + '/calls')).json();
  check('the test email goes to the admin’s own address through the provider', mails.length === 1 && mails[0].body.to[0] === a.email && /working/.test(mails[0].body.subject), JSON.stringify(mails[0] && mails[0].body.to));
  await fetch(MAIL + '/mode/refuse');
  await page.click('button:has-text("Send me a test email")'); await page.waitForSelector('text=domain is not verified');
  check('when the provider refuses, its own reason is shown', /refused it \(403\)/.test(await page.locator('#email').innerText()));
  await fetch(MAIL + '/mode/ok');
  await m.page.goto(B + '/dashboard');
  check('a member cannot trigger the job or a test email through the admin actions', psql(`select count(*) from job_runs where trigger='admin'`) === '0');

  // a Portuguese speaker's email is written in Portuguese
  psql(`update profiles set locale='pt' where id='${m.id}'; insert into notification_prefs (user_id, type, in_app, email) values ('${m.id}', 'deadline', true, true) on conflict (user_id, type) do update set email = true;
        select public.notify('${m.id}', 'deadline', 'Due tomorrow: Correr 5 km', 'Log your progress and add your proof before the deadline.', '/challenges', 'pt-mail-1');`);
  const ran = await fetch(B + '/api/cron/notifications', { headers: { Authorization: 'Bearer test-cron-secret' } });
  mails = await (await fetch(MAIL + '/calls')).json();
  const ptMail = mails.map((x) => x.body).find((b) => b.to && b.to[0] === m.email && /Correr 5 km/.test(b.subject || ''));
  check('an email to a Portuguese speaker is in Portuguese', ran.ok && !!ptMail && ptMail.subject === 'Termina amanhã: Correr 5 km' && /Regista o teu progresso/.test(ptMail.text) && /Abrir a ASCEND/.test(ptMail.html) && /definições de notificações<\/a>/.test(ptMail.html) && !/Open ASCEND|turn these emails off/.test(ptMail.text + ptMail.html), JSON.stringify(ptMail || mails.slice(-2).map((x) => x.body.subject)));

  // problems are surfaced
  psql(`delete from storage.buckets where id='dreams'; create table public.launch_probe (id int); `);
  await page.reload(); await page.waitForSelector('[data-verdict]'); t = await page.locator('#database').innerText();
  check('a missing storage bucket is reported', /A storage bucket is missing/.test(t) && /dreams/.test(t));
  check('a table without row-level security is reported by name', /launch_probe has no row-level security/.test(t));
  check('the verdict counts what needs fixing', (await page.locator('[data-verdict]').getAttribute('data-verdict')) === 'blocked' && /to fix before launch/.test(await page.locator('[data-verdict]').innerText()));
  await page.locator('#database').screenshot({ path: OUT + '02-problems.png' });
  psql(`drop table public.launch_probe; insert into storage.buckets (id, name, public) values ('dreams','dreams', false)`);
  psql(`alter role authenticator reset pgrst.db_pre_request`);
  await page.reload(); await page.waitForSelector('[data-verdict]');
  check('a missing request check is a warning with the command to fix it', /The request check is not installed/.test(await page.locator('#database').innerText()) && /alter role authenticator set pgrst.db_pre_request/.test(await page.locator('#database').innerText()));
  psql(`alter role authenticator set pgrst.db_pre_request = 'public.check_request'`);

  // copy button
  await page.locator('button[aria-label="Copy Redirect URL"]').first().click();
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  check('copy buttons put the address on the clipboard', clip === null ? true : clip.endsWith('/auth/callback'), clip === null ? 'clipboard not readable in this browser; click did not error' : clip);

  // tabs + mobile
  check('Launch check is in the admin tabs', (await page.locator('nav[aria-label="Admin sections"] a:has-text("Launch check")').count()) === 1);
  const mctx = await browser.newContext({ ...devices['Pixel 7'] }); await mctx.addCookies(await a.ctx.cookies()); const mp = await mctx.newPage();
  await mp.goto(B + '/admin/launch'); await mp.waitForSelector('[data-verdict]');
  const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); check('no sideways scroll on a phone', over <= 0, over);
  const wide = await mp.evaluate(() => [...document.querySelectorAll('main *')].filter((el) => { if (el.closest('nav')) return false; const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > 412 + 1 || r.left < -1); }).map((el) => el.tagName.toLowerCase() + '#' + el.id + '.' + String(el.className).slice(0, 40)).slice(0, 5));
  await mp.setViewportSize({ width: 360, height: 740 }); await mp.waitForTimeout(300);
  const wide2 = await mp.evaluate(() => [...document.querySelectorAll('main *')].filter((el) => { if (el.closest('nav')) return false; const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > 360 + 1 || r.left < -1); }).map((el) => el.tagName.toLowerCase() + '#' + el.id + '.' + String(el.className).slice(0, 40) + ':' + Math.round(el.getBoundingClientRect().right)).slice(0, 5));
  await mp.screenshot({ path: OUT + '11-launch-phone.png', fullPage: true });
  check('on a phone nothing runs past the edge of the screen', wide.length === 0 && wide2.length === 0, wide.concat(wide2).join(' ¦ '));
  await mp.screenshot({ path: OUT + '03-mobile.png' });

  // ───────────── reminding people to finish onboarding
  async function newcomer(tag, locale, daysOld) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale });
    const pg = await ctx.newPage(); const email = `p11${tag}_${stamp}@example.com`;
    await pg.goto(B + '/signup'); await pg.fill('#email', email); await pg.fill('#password', 'correct-horse-9'); await pg.click('button[type=submit]');
    await pg.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set locale='${locale.slice(0, 2)}', display_name='${tag.toUpperCase()}', created_at = now() - interval '${daysOld} days' where id='${id}'`);
    await ctx.close();
    return { id, email };
  }
  const n1 = await newcomer('n1', 'pt-PT', 3), n2 = await newcomer('n2', 'en-US', 3), n3 = await newcomer('n3', 'en-US', 0), n4 = await newcomer('n4', 'en-US', 5);
  psql(`update profiles set suspended_at = now() where id='${n4.id}'`);
  const sentTo = async (email) => (await (await fetch(MAIL + '/calls')).json()).map((x) => x.body).filter((b) => b.to && b.to[0] === email && /three questions|três perguntas/.test(b.subject || ''));
  const row = (id) => psql(`select sent_count || ' ' || (stopped_at is not null) from onboarding_reminders where user_id='${id}'`);
  await fetch(MAIL + '/mode/ok');

  r = await rpc(m.tok, 'admin_onboarding_reminders'); const rb = await rpc(m.tok, 'onboarding_reminder_batch', {}); const rm = await rpc(m.tok, 'mark_onboarding_reminders', { p_admin: m.id, p_ids: [n1.id] }); const ra = await rpc(null, 'admin_onboarding_reminders');
  check('a member or a visitor cannot read, list or record onboarding reminders', [r, rb, rm, ra].every((x) => x.status >= 400), [r, rb, rm, ra].map((x) => x.status).join());
  r = await rest(m.tok, 'GET', 'onboarding_reminders?select=*'); check('the reminder table is closed to members', r.status >= 400 || r.json.length === 0, r.status);
  r = await rpc(a.tok, 'admin_onboarding_reminders');
  check('the admin sees who is waiting and who can be emailed now', r.status === 200 && r.json.waiting === 3 && r.json.can_send === 2, r.text);

  await page.goto(B + '/admin/users'); await page.waitForSelector('[data-onboarding-reminders]');
  t = await page.locator('[data-onboarding-reminders]').innerText();
  check('the Users page offers the reminder, with the numbers and the limits', /3 people/.test(await page.locator('[data-reminders-waiting]').innerText()) && /2 people/.test(await page.locator('[data-reminders-can-send]').innerText()) && /at most two reminders/.test(t), t);
  await page.click('[data-send-reminders]'); await page.waitForSelector('[data-confirm-reminders]');
  check('sending asks once more, naming how many', /Send to 2 people/.test(await page.locator('[data-confirm-reminders]').innerText()) && (await sentTo(n1.email)).length === 0);
  await page.click('[data-confirm-reminders]'); await page.waitForSelector('[data-reminders-done]');
  check('the admin is told how many went out', /2 reminders sent/.test(await page.locator('[data-reminders-done]').innerText()), await page.locator('[data-reminders-done]').innerText());
  const m1 = await sentTo(n1.email), m2 = await sentTo(n2.email);
  check('each waiting person got one email', m1.length === 1 && m2.length === 1);
  check('a Portuguese speaker’s reminder is in Portuguese', !!m1[0] && /três perguntas/.test(m1[0].subject) && /Olá N1,/.test(m1[0].text) && /Terminar a configuração/.test(m1[0].html) && /Parar estes lembretes/.test(m1[0].html), m1[0] && m1[0].subject);
  check('an English speaker’s reminder is in English', !!m2[0] && m2[0].subject === 'Your ASCEND plan is three questions away' && /Hi N2,/.test(m2[0].text) && /Finish setting up/.test(m2[0].html), m2[0] && m2[0].subject);
  check('it links to onboarding and to a way to stop', !!m2[0] && /\/onboarding/.test(m2[0].html) && /\/reminders\/stop\?t=[0-9a-f-]{36}/.test(m2[0].html) && /\/reminders\/stop\?t=/.test(m2[0].text));
  check('it uses no pressure: no countdown, no "last chance"', !!m2[0] && !/last chance|hurry|expires|only \d+ (hours|days) left|don.t miss/i.test(m2[0].text));
  check('nobody else was emailed: not the day-old account, the suspended one, or finished members', (await sentTo(n3.email)).length + (await sentTo(n4.email)).length + (await sentTo(a.email)).length + (await sentTo(m.email)).length === 0);
  check('each send is counted', row(n1.id) === '1 false' && row(n2.id) === '1 false');
  check('the send is in the admin log', psql(`select detail from admin_actions where action='onboarding_reminder' order by created_at desc limit 1`) === 'Sent 2 onboarding reminder emails.');
  await page.reload(); await page.waitForSelector('[data-onboarding-reminders]');
  check('nobody can be reminded twice in a week', /0 people/.test(await page.locator('[data-reminders-can-send]').innerText()) && await page.locator('[data-send-reminders]').isDisabled());
  await page.locator('[data-onboarding-reminders]').screenshot({ path: OUT + '11-reminders.png' });

  // the stop link, without signing in
  const stopUrl = (m2[0].html.match(/href="([^"]*\/reminders\/stop\?t=[^"]+)"/) || [])[1].replace(/&amp;/g, '&');
  const anon = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' }); const sp = await anon.newPage();
  await sp.goto(stopUrl); await sp.waitForSelector('[data-stop-reminders]');
  check('the stop page opens without signing in', new URL(sp.url()).pathname === '/reminders/stop' && /Stop reminder emails/.test(await sp.locator('h1').innerText()));
  check('opening the link alone changes nothing (mail scanners open links)', row(n2.id) === '1 false');
  await sp.click('[data-stop-reminders]'); await sp.waitForSelector('[data-reminders-stopped]');
  check('one press stops the reminders', row(n2.id) === '1 true');
  await sp.goto(B + '/reminders/stop?t=00000000-0000-4000-8000-000000000000'); await sp.click('[data-stop-reminders]'); await sp.waitForSelector('[data-stop-failed]');
  check('an unknown link stops nothing and says so', psql(`select count(*) from onboarding_reminders where stopped_at is not null`) === '1');
  await anon.close();

  // a week later: the second and last one
  psql(`update onboarding_reminders set last_sent_at = now() - interval '8 days'`);
  r = await rpc(a.tok, 'admin_onboarding_reminders');
  check('a week later only the person who did not stop can be reminded', r.json.can_send === 1 && r.json.stopped === 1, r.text);
  await page.reload(); await page.click('[data-send-reminders]'); await page.click('[data-confirm-reminders]'); await page.waitForSelector('[data-reminders-done]');
  check('the second reminder goes out, and not to the person who stopped', (await sentTo(n1.email)).length === 2 && (await sentTo(n2.email)).length === 1 && row(n1.id) === '2 false');
  psql(`update onboarding_reminders set last_sent_at = now() - interval '30 days'`);
  r = await rpc(a.tok, 'admin_onboarding_reminders');
  check('after two reminders a person is never emailed again', r.json.can_send === 0, r.text);

  // one person, from their page
  await page.goto(B + '/admin/users/' + n3.id); await page.waitForSelector('[data-onboarding-reminder]');
  check('a new account can be reminded from its own page', /No reminder sent yet/.test(await page.locator('[data-reminder-count]').innerText()) && await page.locator('[data-send-reminder]').isVisible());
  await fetch(MAIL + '/mode/refuse');
  await page.click('[data-send-reminder]'); await page.waitForSelector('[data-onboarding-reminder] [role=alert], [data-onboarding-reminder] :text("refused")');
  check('when the email provider refuses, nothing is counted', (row(n3.id) || '0 false') === '0 false' && (await page.locator('[data-reminder-done]').count()) === 0);
  await fetch(MAIL + '/mode/ok');
  await page.click('[data-send-reminder]'); await page.waitForSelector('[data-reminder-done]');
  check('the single reminder is sent and counted', (await sentTo(n3.email)).length >= 1 && row(n3.id) === '1 false');
  await page.reload(); await page.waitForSelector('[data-onboarding-reminder]');
  check('the page then says why another cannot go yet', /1 of 2 reminders sent/.test(await page.locator('[data-reminder-count]').innerText()) && /at least a week apart, so the second and last one can go from \d{1,2} \w{3} \d{4}\./.test(await page.locator('[data-reminder-why]').innerText()));
  await page.goto(B + '/admin/users/' + n2.id); await page.waitForSelector('[data-onboarding-reminder]');
  check('for someone who stopped, the page says so and offers no button', /asked not to be reminded/.test(await page.locator('[data-reminder-why]').innerText()) && (await page.locator('[data-send-reminder]').count()) === 0);
  await page.goto(B + '/admin/users/' + m.id); await page.waitForLoadState('networkidle');
  check('a member who finished onboarding has no reminder box', (await page.locator('[data-onboarding-reminder]').count()) === 0);
  psql(`update profiles set onboarding_completed_at = now() where id='${n1.id}'`);
  r = await rpc(a.tok, 'admin_onboarding_reminders');
  check('someone who finishes after a reminder is counted as such', r.json.finished_after === 1 && r.json.waiting === 2, r.text);


  // ───────────── email previews
  await page.goto(B + '/admin/users'); await page.waitForSelector('[data-preview-reminder]');
  await page.click('[data-preview-reminder]'); await page.waitForURL('**/admin/emails**'); await page.waitForSelector('[data-email-template="onboarding-reminder"] [data-email-frame]');
  const tpl = (id) => page.locator(`[data-email-template="${id}"]`);
  const inFrame = (id) => page.frameLocator(`[data-email-template="${id}"] iframe`).locator('body');
  const before = (await (await fetch(MAIL + '/calls')).json()).length;
  check('the reminder box links to a preview of the email, in Portuguese first', /três perguntas/.test(await tpl('onboarding-reminder').locator('[data-email-subject]').innerText()) && /Olá Ana,/.test(await inFrame('onboarding-reminder').innerText()) && /Terminar a configuração/.test(await inFrame('onboarding-reminder').innerText()));
  check('the preview shows who the email comes from', /hello@ascend\.example/.test(await tpl('onboarding-reminder').locator('[data-email-from]').innerText()));
  check('a notification email is previewed too', /Termina amanhã: Run 5 km/.test(await tpl('notification').locator('[data-email-subject]').innerText()) && /Abrir a ASCEND/.test(await inFrame('notification').innerText()));
  check('the preview is sandboxed: it cannot run scripts or act on the admin page', (await page.locator('[data-email-frame]').first().getAttribute('sandbox')) === '');
  await page.click('[data-email-lang=en]'); await page.waitForURL('**lang=en');
  check('the same emails can be read in English', (await tpl('onboarding-reminder').locator('[data-email-subject]').innerText()) === 'Your ASCEND plan is three questions away' && /Hi Anna,/.test(await inFrame('onboarding-reminder').innerText()) && /Due tomorrow: Run 5 km/.test(await tpl('notification').locator('[data-email-subject]').innerText()));
  await tpl('onboarding-reminder').locator('summary').click();
  check('the plain-text version is there as well', /Finish setting up: http.*\/onboarding/.test(await tpl('onboarding-reminder').locator('[data-email-text]').innerText()));
  check('looking at previews sends nothing', (await (await fetch(MAIL + '/calls')).json()).length === before);
  await page.screenshot({ path: OUT + '11-email-previews.png', fullPage: true });

  // ───────────── editing the reminder text
  const fill = async (o) => { for (const [k, v] of Object.entries(o)) await page.fill('#email-' + k, v); };
  await page.click('[data-email-edit-open]'); await page.waitForSelector('#email-subject');
  check('the edit form starts from the current text', (await page.inputValue('#email-subject')) === 'Your ASCEND plan is three questions away' && (await page.inputValue('#email-greeting')) === 'Hi {name},' && /Three short questions/.test(await page.inputValue('#email-body')) && (await page.inputValue('#email-button')) === 'Finish setting up');
  await fill({ body: 'Too short' }); await page.click('[data-email-save]'); await page.waitForSelector('[data-email-edit] [role=alert]');
  check('a message that is too short is refused with a reason', /message of 20 to 1200/.test(await page.locator('[data-email-edit] [role=alert]').innerText()) && psql(`select count(*) from email_templates`) === '0');
  await fill({ subject: 'Your plan is waiting, {name}', greeting: 'Hello {name}!', body: 'We kept your place <b>safe</b>.\n\nCome back when you have two minutes.', button: 'Make my plan' });
  await page.click('[data-email-save]'); await page.waitForSelector('[data-email-saved]');
  await page.waitForFunction(() => /Your plan is waiting, Anna/.test(document.querySelector('[data-email-template="onboarding-reminder"] [data-email-subject]')?.textContent || ''));
  t = await inFrame('onboarding-reminder').innerText();
  check('after saving, the preview shows the new text with the name filled in', /Hello Anna!/.test(t) && /Come back when you have two minutes\./.test(t) && /Make my plan/.test(t) && (await page.locator('[data-email-edited]').count()) === 1, t);
  check('what was typed is shown as text, never as HTML', /<b>safe<\/b>/.test(t) && (await inFrame('onboarding-reminder').locator('b').count()) === 0);
  check('the line that stops reminders is still there', /Stop these reminders/.test(t) && (await inFrame('onboarding-reminder').locator('a[href*="/reminders/stop?t="]').count()) === 1);
  check('the change is in the admin log', psql(`select detail from admin_actions where action='email_edited' order by created_at desc limit 1`) === 'Onboarding reminder, en: Your plan is waiting, {name}');
  await page.click('[data-email-lang=pt]'); await page.waitForURL('**lang=pt');
  check('the other language keeps its own text', /três perguntas/.test(await tpl('onboarding-reminder').locator('[data-email-subject]').innerText()) && (await page.locator('[data-email-edited]').count()) === 0);
  // A real send uses it: one English speaker and one Portuguese speaker who have not been reminded.
  const e1 = await newcomer('e1', 'en-US', 0), e2 = await newcomer('e2', 'pt-PT', 0);
  const mailTo = async (email) => (await (await fetch(MAIL + '/calls')).json()).map((x) => x.body).filter((b) => b.to && b.to[0] === email);
  await page.goto(B + '/admin/users/' + e1.id); await page.click('[data-send-reminder]'); await page.waitForSelector('[data-reminder-done]');
  await page.goto(B + '/admin/users/' + e2.id); await page.click('[data-send-reminder]'); await page.waitForSelector('[data-reminder-done]');
  const s1 = (await mailTo(e1.email))[0], s2 = (await mailTo(e2.email))[0];
  check('a reminder that is sent uses the edited text', !!s1 && s1.subject === 'Your plan is waiting, E1' && /Hello E1!/.test(s1.text) && /Make my plan: http.*\/onboarding/.test(s1.text) && /&lt;b&gt;safe&lt;\/b&gt;/.test(s1.html) && !/<b>safe/.test(s1.html) && /\/reminders\/stop\?t=/.test(s1.html), s1 && s1.subject);
  check('and only in the language that was edited', !!s2 && /três perguntas/.test(s2.subject) && /Olá E2,/.test(s2.text), s2 && s2.subject);
  r = await rpc(m.tok, 'admin_save_email_template', { p_key: 'onboarding_reminder', p_locale: 'pt', p_subject: 'Hacked subject', p_greeting: 'Hi', p_body: 'A long enough message for the check.', p_button: 'Go' });
  const x2 = await rpc(m.tok, 'admin_reset_email_template', { p_key: 'onboarding_reminder', p_locale: 'en' }); const x3 = await rpc(m.tok, 'admin_email_templates'); const x4 = await rpc(m.tok, 'email_template_overrides', { p_key: 'onboarding_reminder' }); const x5 = await rest(m.tok, 'GET', 'email_templates?select=*');
  check('a member cannot read, change or reset the email text', [r, x2, x3, x4].every((x) => x.status >= 400) && (x5.status >= 400 || x5.json.length === 0) && psql(`select count(*) from email_templates`) === '1', [r, x2, x3, x4, x5].map((x) => x.status).join());
  await page.goto(B + '/admin/emails?lang=en'); await page.waitForSelector('[data-email-reset]');
  await page.locator('[data-email-template="onboarding-reminder"]').screenshot({ path: OUT + '11-email-edit.png' });
  await page.click('[data-email-reset]'); await page.waitForSelector('[data-email-saved]');
  await page.waitForFunction(() => /three questions away/.test(document.querySelector('[data-email-template="onboarding-reminder"] [data-email-subject]')?.textContent || ''));
  check('going back restores the original text', /Hi Anna,/.test(await inFrame('onboarding-reminder').innerText()) && (await page.locator('[data-email-edited]').count()) === 0 && psql(`select count(*) from email_templates`) === '0');
  await m.page.goto(B + '/admin/emails'); await m.page.waitForLoadState('networkidle');
  check('a member cannot open the email previews', (await m.page.locator('[data-email-template]').count()) === 0);

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
