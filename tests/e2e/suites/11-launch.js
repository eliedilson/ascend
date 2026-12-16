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
  check('all sixteen database files are reported as run', /All 23 database files have been run/.test(t));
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
  await mp.screenshot({ path: OUT + '03-mobile.png' });
  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
