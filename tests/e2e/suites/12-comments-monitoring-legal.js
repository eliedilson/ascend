// Comments on public posts, error monitoring, the legal pages, and deleting an account.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, SERVICE = process.env.E2E_SERVICE_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 300) : '')); if (!c) fails++; };
const stamp = Date.now();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, text, json }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 250)); } return v; };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let r, t;
  async function person(tag, display) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    const email = `p12${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup');
    if (tag === 'a') {
      t = await page.locator('[data-legal="consent"]').innerText();
      check('sign-up says what you agree to, with links to both pages', /Terms of use/.test(t) && /Privacy policy/.test(t) && /16 or older/.test(t) && (await page.locator('[data-legal="consent"] a[href="/terms"]').count()) === 1 && (await page.locator('[data-legal="consent"] a[href="/privacy"]').count()) === 1, t);
    }
    await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}' where id='${id}'`);
    const username = psql(`select username from profiles where id='${id}'`);
    return { ctx, page, email, id, display, username, tok: await token(email) };
  }
  const a = await person('a', 'Ada'), b = await person('b', 'Ben'), c = await person('c', 'Cleo'), d = await person('d', 'Dov');
  psql(`insert into platform_admins (user_id) values ('${d.id}')`);

  // ───────────── comments: the rules, straight at the database
  await rpc(a.tok, 'join_community', { p_join: true }); await rpc(b.tok, 'join_community', { p_join: true });
  r = await rpc(a.tok, 'community_post', { p_body: 'Ran my first ten kilometres today.' });
  check('a member can post an update', r.status === 200, r.text);
  const post = psql(`select id from community_posts where author_id='${a.id}' order by created_at desc limit 1`);
  r = await rpc(c.tok, 'community_comment', { p_post: post, p_body: 'Nice' });
  check('someone outside the community cannot comment', r.status === 400 && /join the community/.test(r.text), r.text);
  r = await rpc(c.tok, 'community_comments_of', { p_post: post });
  check('someone outside the community cannot read comments', r.status === 400 || (Array.isArray(r.json) && r.json.length === 0), r.text);
  r = await rpc(null, 'community_comments_of', { p_post: post });
  check('signed-out visitors cannot read comments', r.status === 401 || r.status === 403, r.status);
  r = await rest(b.tok, 'GET', 'community_comments?select=*');
  check('the comments table cannot be read directly', r.status === 401 || r.status === 403 || (Array.isArray(r.json) && r.json.length === 0), r.status + ' ' + r.text);
  r = await rest(b.tok, 'POST', 'community_comments', { post_id: post, author_id: a.id, body: 'forged' });
  check('a comment cannot be forged in someone else’s name', r.status >= 400 && psql(`select count(*) from community_comments`) === '0', r.status);
  r = await rpc(b.tok, 'community_comment', { p_post: post, p_body: '   ' });
  check('an empty comment is refused', r.status === 400, r.text);
  r = await rpc(b.tok, 'community_comment', { p_post: post, p_body: 'x'.repeat(501) });
  check('a comment over 500 characters is refused', r.status === 400, r.text);
  r = await rpc(b.tok, 'community_comment', { p_post: '00000000-0000-4000-8000-000000000000', p_body: 'hello' });
  check('commenting on a post that does not exist is refused', r.status === 400 && /not found/.test(r.text), r.text);

  // ───────────── comments: in the browser
  await b.page.goto(B + '/community'); await b.page.waitForSelector('text=Ran my first ten kilometres');
  const card = b.page.locator('li, article, div').filter({ hasText: 'Ran my first ten kilometres' }).filter({ has: b.page.locator('button:has-text("Comments")') }).last();
  await card.locator('button:has-text("Comments")').click();
  await b.page.waitForSelector('text=No comments yet');
  check('opening comments on a new post shows the empty state', true);
  await b.page.fill(`#comment-${post}`, 'Well done, Ada. What was your time?');
  await b.page.click(`#comments-${post} button[type=submit]`);
  await b.page.waitForSelector('[data-comment]');
  t = await b.page.locator(`#comments-${post}`).innerText();
  check('a posted comment appears with the author’s name', /Ben/.test(t) && /What was your time\?/.test(t), t);
  check('the comment box is cleared after posting', (await b.page.inputValue(`#comment-${post}`)) === '');
  check('the comment is stored under the right author', psql(`select author_id from community_comments where post_id='${post}'`) === b.id);
  check('the post’s author is told about the comment', psql(`select count(*) from notifications where user_id='${a.id}' and title='New comment on your post'`) === '1');
  r = await rpc(a.tok, 'community_feed', {});
  check('the feed carries the comment count', r.json.find(p => p.id === post)?.comments === 1, JSON.stringify(r.json.find(p => p.id === post)));
  await b.page.screenshot({ path: OUT + '12-comments.png' });

  await a.page.goto(B + '/community'); await a.page.waitForSelector('text=Ran my first ten kilometres');
  check('the count shows on the Comments button', /Comments\s*1/.test(await a.page.locator('button:has-text("Comments")').first().innerText()));
  await a.page.locator('button:has-text("Comments")').first().click(); await a.page.waitForSelector('[data-comment]');
  check('the post’s author sees delete and report on someone else’s comment', (await a.page.locator('[data-comment] button[aria-label="Delete this comment"]').count()) === 1 && (await a.page.locator('[data-comment] button[aria-label="Report this comment"]').count()) === 1);
  check('a commenter sees delete but not report on their own comment', (await b.page.locator('[data-comment] button[aria-label="Delete this comment"]').count()) === 1 && (await b.page.locator('[data-comment] button[aria-label="Report this comment"]').count()) === 0);
  await a.page.fill(`#comment-${post}`, '58 minutes. Thank you!'); await a.page.click(`#comments-${post} button[type=submit]`);
  await a.page.waitForFunction(() => document.querySelectorAll('[data-comment]').length === 2);
  check('replies are listed oldest first', /What was your time[\s\S]*58 minutes/.test(await a.page.locator(`#comments-${post}`).innerText()));
  const mine = psql(`select id from community_comments where author_id='${a.id}'`), bens = psql(`select id from community_comments where author_id='${b.id}'`);
  r = await rpc(b.tok, 'delete_community_comment', { p_comment: mine });
  check('a member cannot delete someone else’s comment on someone else’s post', r.status === 400 && psql(`select count(*) from community_comments`) === '2', r.text);

  // report → admin removes
  await a.page.locator('[data-comment]').first().locator('button[aria-label="Report this comment"]').click();
  await a.page.fill(`#report-${bens}`, 'Testing the report flow'); await a.page.click('button:has-text("Send report")');
  await a.page.waitForSelector('text=Reported to the ASCEND admins');
  check('a comment can be reported', psql(`select count(*) from reports_moderation where target_type='community_comment' and target_id='${bens}' and status='open'`) === '1');
  await d.page.goto(B + '/admin/reports'); await d.page.waitForSelector('h1');
  t = await d.page.locator('main').innerText();
  check('the admin sees the reported comment, labelled as one', /Community comment/.test(t) && /Testing the report flow/.test(t), t.slice(0, 300));
  await d.page.click('button:has-text("Remove content")'); await d.page.click('button:has-text("Yes, remove it")');
  await until(() => psql(`select count(*) from community_comments where id='${bens}'`) === '0');
  check('removing it from the report deletes the comment', psql(`select count(*) from community_comments where id='${bens}'`) === '0' && psql(`select status from reports_moderation where target_id='${bens}'`) !== 'open');
  r = await rpc(a.tok, 'delete_community_comment', { p_comment: mine });
  check('an author can delete their own comment', r.status < 300 && psql(`select count(*) from community_comments`) === '0', r.text);
  // the limit
  psql(`insert into community_comments (post_id, author_id, body, created_at) select '${post}', '${b.id}', 'filler ' || g, now() - interval '5 minutes' from generate_series(1, 30) g`);
  r = await rpc(b.tok, 'community_comment', { p_post: post, p_body: 'one too many' });
  check('more than 30 comments in an hour is refused', r.status === 400 && /commenting very fast/.test(r.text), r.text);
  psql(`delete from community_comments where body like 'filler %'`);
  // phone
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await b.ctx.storageState() }); const mp = await mctx.newPage();
  await rpc(b.tok, 'community_comment', { p_post: post, p_body: 'A comment long enough to wrap on a narrow phone screen without pushing the page sideways at all.' });
  await mp.goto(B + '/community'); await mp.waitForSelector('button:has-text("Comments")'); await mp.locator('button:has-text("Comments")').first().click(); await mp.waitForSelector('[data-comment]');
  const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('comments fit a phone with no sideways scroll', over <= 0, over);
  await mp.screenshot({ path: OUT + '12-comments-phone.png' }); await mctx.close();

  // The server and the browser render a moment apart, so "just now" and "2m ago" can disagree.
  // Force that: this browser's clock runs 90 seconds ahead of the server's.
  psql(`update community_posts set created_at = now() where id='${post}'`);
  const tctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: await a.ctx.storageState() }); const tp = await tctx.newPage();
  const timeErrors = []; tp.on('pageerror', e => timeErrors.push(e.message));
  await tp.clock.setFixedTime(new Date(Date.now() + 90_000));
  const html = await (await tp.goto(B + '/community')).text();
  await tp.waitForSelector('text=Ran my first ten kilometres'); await tp.waitForTimeout(1200);
  check('the server worded the post’s age for its own clock', /<time[^>]*>just now<\/time>/.test(html));
  check('a time label that differs between server and browser is not an error', timeErrors.length === 0, timeErrors.join(' | '));
  const label = await tp.locator('time').first().innerText();
  check('the label then shows the browser’s current time', /^[12]m ago$/.test(label), label);
  await tctx.close();

  // ───────────── error monitoring
  const origin = { Origin: B, 'Content-Type': 'application/json' };
  r = await fetch(B + '/api/errors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'no origin' }) });
  check('error reports without a same-site origin are refused', r.status === 403, r.status);
  r = await fetch(B + '/api/errors', { method: 'POST', headers: { ...origin, Origin: 'https://evil.example' }, body: JSON.stringify({ message: 'cross site' }) });
  check('error reports from another site are refused', r.status === 403, r.status);
  r = await fetch(B + '/api/errors', { method: 'POST', headers: origin, body: JSON.stringify({ message: 'x'.repeat(9000) }) });
  check('oversized error reports are refused', r.status === 413 || r.status === 400, r.status);
  r = await fetch(B + '/api/errors', { method: 'POST', headers: origin, body: '{not json' });
  check('malformed error reports are refused', r.status === 400, r.status);
  check('none of the refused reports was stored', psql(`select count(*) from error_events`) === '0', psql(`select message from error_events`));
  r = await fetch(B + '/api/errors', { method: 'POST', headers: origin, body: JSON.stringify({ message: 'Visitor problem', stack: 'Error: Visitor problem\n    at thing (app.js:1:1)', path: '/?code=secret-code#x' }) });
  check('a signed-out visitor’s browser can report a problem', r.status === 204 && psql(`select source || '|' || count from error_events where message='Visitor problem'`) === 'client|1', r.status);
  check('only the path is kept, never the query string', psql(`select path from error_events where message='Visitor problem'`) === '/', psql(`select path from error_events where message='Visitor problem'`));
  await fetch(B + '/api/errors', { method: 'POST', headers: origin, body: JSON.stringify({ message: 'Visitor problem', stack: 'Error: Visitor problem\n    at thing (app.js:1:1)', path: '/' }) });
  check('the same problem again is counted, not duplicated', psql(`select count(*) || '|' || max(count) from error_events where message='Visitor problem'`) === '1|2');

  // a real uncaught error in a signed-in person's browser
  await b.page.goto(B + '/dashboard'); await b.page.waitForSelector('h1');
  const before = errors.length;
  await b.page.evaluate(() => setTimeout(() => { throw new Error('Boom from the dashboard'); }, 0));
  const got = await until(() => psql(`select source || '|' || path || '|' || coalesce(last_user_id::text, '') from error_events where message='Boom from the dashboard'`));
  errors.splice(before); // that page error was the test's own
  check('an uncaught browser error is recorded with the page and the person', got === `client|/dashboard|${b.id}`, got);

  // tables and functions are closed to members
  r = await rest(b.tok, 'GET', 'error_events?select=*');
  check('members cannot read the error table', r.status === 401 || r.status === 403 || (Array.isArray(r.json) && r.json.length === 0), r.status);
  r = await rpc(b.tok, 'admin_errors', {}); check('members cannot list errors', r.status >= 400, r.status);
  r = await rpc(b.tok, 'record_error', { p_source: 'server', p_message: 'forged', p_stack: '', p_path: '/', p_digest: null, p_user: null, p_agent: null });
  check('members cannot write errors directly', r.status >= 400 && psql(`select count(*) from error_events where message='forged'`) === '0', r.status);
  r = await rpc(b.tok, 'admin_alert_emails', {}); check('members cannot read the admins’ email addresses', r.status >= 400, r.status + ' ' + r.text);
  await b.page.goto(B + '/admin/errors'); await b.page.waitForLoadState('networkidle');
  check('a member gets “not found” for the error list', !(await b.page.locator('[data-error]').count()) && /404|isn’t on the map/i.test(await b.page.locator('body').innerText()));
  r = await b.ctx.request.post(B + '/api/errors/test');
  check('a member cannot send a test error', r.status() === 404 && psql(`select count(*) from error_events where message like 'Test error sent by an admin%'`) === '0', r.status());

  // the admin's view, and a real server-side failure
  await d.page.goto(B + '/admin/errors'); await d.page.waitForSelector('[data-error]');
  t = await d.page.locator('main').innerText();
  check('the admin sees both problems, grouped and counted', /Visitor problem/.test(t) && /seen 2 times/.test(t) && /Boom from the dashboard/.test(t) && /last seen by Ben/.test(t), t.slice(0, 500));
  check('the page says nobody is emailed when email is not set up', /nobody is emailed/.test(t));
  await d.page.click('button:has-text("Send a test error")');
  await d.page.waitForSelector('text=Test error sent by an admin', { timeout: 15000 });
  t = psql(`select source || '|' || path from error_events where message like 'Test error sent by an admin%'`);
  check('a failure on the server is recorded through the real error hook', /^server\|.*errors\/test.*\(route\)$/.test(t), t);
  check('the server error keeps its technical detail', Number(psql(`select char_length(stack) from error_events where message like 'Test error sent by an admin%'`)) > 20);
  await d.page.screenshot({ path: OUT + '12-errors.png', fullPage: true });
  const row = d.page.locator('[data-error]').filter({ hasText: 'Visitor problem' });
  await row.locator('button:has-text("Mark resolved")').click();
  await until(() => psql(`select resolved_at is not null from error_events where message='Visitor problem'`) === 't');
  await d.page.waitForFunction(() => !document.body.innerText.includes('Visitor problem'));
  check('marking one resolved removes it from the open list', psql(`select resolved_at is not null from error_events where message='Visitor problem'`) === 't');
  await d.page.goto(B + '/admin/errors?status=resolved'); await d.page.waitForSelector('[data-error]');
  check('it is listed under Resolved', /Visitor problem/.test(await d.page.locator('main').innerText()));
  await fetch(B + '/api/errors', { method: 'POST', headers: origin, body: JSON.stringify({ message: 'Visitor problem', stack: 'Error: Visitor problem\n    at thing (app.js:1:1)', path: '/' }) });
  check('a resolved problem that comes back is reopened', psql(`select resolved_at is null from error_events where message='Visitor problem'`) === 't');
  // flood protection
  for (let i = 0; i < 60; i++) await fetch(B + '/api/errors', { method: 'POST', headers: origin, body: JSON.stringify({ message: 'Flood ' + i, path: '/' }) });
  const kept = Number(psql(`select count(*) from error_events where source='client' and message like 'Flood %'`));
  check('a flood of new browser errors is capped', kept > 0 && kept <= 50, kept);
  psql(`delete from error_events where message like 'Flood %'`);

  // launch check
  await d.page.goto(B + '/admin/launch'); await d.page.waitForSelector('[data-verdict]');
  t = await d.page.locator('#errors').innerText();
  check('the launch check counts open errors', /\d+ open errors?/.test(t), t);
  t = await d.page.locator('#backup').innerText();
  check('the launch check says no backup has been taken, with the steps', /No backup has been taken yet/.test(t) && /SUPABASE_DB_URL/.test(t) && /BACKUP_PASSPHRASE/.test(t), t.slice(0, 200));
  t = await d.page.locator('#legal').innerText();
  check('the launch check flags the missing operator details', /do not yet say who runs ASCEND/.test(t) && /LEGAL_OPERATOR_NAME/.test(t) && /LEGAL_CONTACT_EMAIL/.test(t) && /LEGAL_COUNTRY/.test(t), t.slice(0, 200));
  check('the launch check asks for a lawyer’s review', /lawyer/.test(t));
  check('all 16 database files are reported as run', /All 30 database files have been run/.test(await d.page.locator('#database').innerText()), (await d.page.locator('#database').innerText()).slice(0, 120));
  // a backup, recorded the way the workflow records it
  r = await rpc(b.tok, 'record_job_run', { p_job: 'backup', p_trigger: 'schedule', p_ok: true, p_summary: {} });
  check('members cannot record a backup', r.status >= 400, r.status);
  psql(`select public.record_job_run('backup', 'schedule', true, jsonb_build_object('bytes', 12345))`);
  await d.page.reload(); await d.page.waitForSelector('[data-verdict]');
  t = await d.page.locator('#backup').innerText();
  check('a recorded backup shows as the last backup', /Last backup less than an hour ago/.test(t), t.slice(0, 120));
  check('the daily job’s status is not confused by backup runs', /has not run yet/.test(await d.page.locator('#job').innerText()), (await d.page.locator('#job').innerText()).slice(0, 160));
  psql(`update job_runs set ran_at = now() - interval '4 days' where job='backup'`);
  await d.page.reload(); await d.page.waitForSelector('[data-verdict]');
  check('a stale backup is a failure', /last good backup was 4 days ago/.test(await d.page.locator('#backup').innerText()), (await d.page.locator('#backup').innerText()).slice(0, 120));

  // ───────────── legal pages
  const vctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const v = await vctx.newPage();
  v.on('pageerror', e => errors.push('visitor PAGEERROR ' + e.message));
  for (const [path, title, must] of [['/privacy', 'Privacy policy', ['Supabase', 'Vercel', 'Anthropic, OpenAI or Google', 'Resend', 'Strava', 'Fitbit', 'Open Library', 'private by default', 'Delete account', '90 days', '16 and over', 'not sold']], ['/terms', 'Terms of use', ['at least 16 years old', 'not professional advice', 'financial', 'crisis', 'fake proof', 'nothing is charged', 'Delete account']]]) {
    const resp = await v.goto(B + path);
    t = await v.locator('main').innerText();
    check(`${path} opens for a signed-out visitor`, resp.status() === 200 && (await v.locator('h1').innerText()) === title && new URL(v.url()).pathname === path, v.url());
    const missing = must.filter(m => !t.toLowerCase().includes(m.toLowerCase()));
    check(`${path} covers what it has to`, missing.length === 0, 'missing: ' + missing.join(', '));
    check(`${path} has a page title`, (await v.title()).startsWith(title), await v.title());
  }
  check('without operator details the pages do not invent any', (await v.locator('[data-legal="operator"]').first().innerText()) === 'the operator of this site');
  await v.goto(B + '/'); await v.waitForSelector('footer');
  check('the landing page footer links to both', (await v.locator('footer a[href="/privacy"]').count()) === 1 && (await v.locator('footer a[href="/terms"]').count()) === 1);
  const ph = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage(); await ph.goto(B + '/privacy');
  check('the privacy policy fits a phone', (await ph.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  await ph.screenshot({ path: OUT + '12-privacy-phone.png' }); await v.goto(B + '/privacy'); await v.screenshot({ path: OUT + '12-privacy.png' });
  await b.page.goto(B + '/terms');
  check('a signed-in member can read the terms too', (await b.page.locator('h1').innerText()) === 'Terms of use');

  // ───────────── deleting an account
  // Cleo leads a squad with Ben in it, has a challenge, a squad post and a community comment.
  r = await rpc(c.tok, 'create_squad', { p_name: 'Deleters ' + stamp, p_description: 'x' });
  const code = psql(`select invite_code from squads where name='Deleters ${stamp}'`);
  r = await rpc(b.tok, 'join_squad', { p_code: code });
  check('test setup: two people share a squad', psql(`select count(*) from squad_members where squad_id=(select id from squads where name='Deleters ${stamp}')`) === '2', r.text);
  await rpc(c.tok, 'join_community', { p_join: true });
  await rpc(c.tok, 'community_post', { p_body: 'Cleo was here, for now.' });
  await rpc(c.tok, 'community_comment', { p_post: post, p_body: 'Cleo commenting before leaving' });
  psql(`insert into posts (squad_id, author_id, kind, body) select squad_id, user_id, 'update', 'Cleo squad post' from squad_members where user_id='${c.id}'`);
  await rest(c.tok, 'POST', 'challenges', { creator_id: c.id, title: 'Cleo private challenge', pillars: ['mind'], difficulty: 1, target_value: 1, unit: 'session', duration_days: 7, proof_type: 'reflection', verification_level: 'self' });

  const peopleBefore = Number(psql(`select count(*) from profiles`));
  r = await rpc(null, 'prepare_account_deletion', {});
  check('signed-out visitors cannot call the deletion step', r.status === 401 || r.status === 403, r.status);
  await c.page.goto(B + '/profile#delete'); await c.page.waitForSelector('#delete');
  check('the profile links to the privacy policy and terms', (await c.page.locator('main a[href="/privacy"]').count()) >= 1 && (await c.page.locator('main a[href="/terms"]').count()) >= 1);
  await c.page.click('button:has-text("Delete my account")');
  check('deleting needs the word DELETE typed', await c.page.locator('button:has-text("Delete everything")').isDisabled());
  await c.page.fill('#delete-confirm', 'delete me'); check('the wrong words keep the button off', await c.page.locator('button:has-text("Delete everything")').isDisabled());
  await c.page.click('button:has-text("Cancel")');
  check('cancelling leaves the account alone', psql(`select count(*) from profiles where id='${c.id}'`) === '1' && (await c.page.locator('#delete-confirm').count()) === 0);
  await c.page.screenshot({ path: OUT + '12-delete.png' });
  await c.page.click('button:has-text("Delete my account")'); await c.page.fill('#delete-confirm', 'DELETE');
  await c.page.click('button:has-text("Delete everything")');
  await c.page.waitForURL(u => new URL(u).pathname === '/', { timeout: 20000 });
  await c.page.waitForSelector('text=Your account and everything in it has been deleted');
  check('after deleting, the landing page confirms it', true);
  const gone = psql(`select (select count(*) from auth.users where id='${c.id}') || '|' || (select count(*) from profiles where id='${c.id}') || '|' || (select count(*) from challenges where creator_id='${c.id}') || '|' || (select count(*) from community_posts where author_id='${c.id}') || '|' || (select count(*) from community_comments where author_id='${c.id}') || '|' || (select count(*) from posts where body='Cleo squad post') || '|' || (select count(*) from squad_members where user_id='${c.id}')`);
  check('the sign-in, profile, challenges, posts and comments are all gone', gone === '0|0|0|0|0|0|0', gone);
  check('the squad survives and passes to the remaining member', psql(`select role from squad_members where user_id='${b.id}'`) === 'admin' && psql(`select count(*) from squads where name='Deleters ${stamp}'`) === '1');
  await c.page.goto(B + '/dashboard'); await c.page.waitForURL('**/login**');
  check('the deleted person is signed out', true);
  r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: c.email, password: 'correct-horse-9' }) });
  check('the old email and password no longer sign in', r.status === 400, r.status);
  check('other people’s content is untouched', psql(`select count(*) from community_posts where author_id='${a.id}'`) === '1' && Number(psql(`select count(*) from profiles`)) === peopleBefore - 1);
  // the only admin cannot delete themselves
  psql(`delete from platform_admins where user_id <> '${d.id}'`); // admins left behind by other suites in this stage
  await d.page.goto(B + '/profile#delete'); await d.page.click('button:has-text("Delete my account")'); await d.page.fill('#delete-confirm', 'DELETE'); await d.page.click('button:has-text("Delete everything")');
  await d.page.waitForSelector('text=only ASCEND admin');
  check('the only admin is told to hand over first, and keeps their account', psql(`select count(*) from profiles where id='${d.id}'`) === '1');

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
