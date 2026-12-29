const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY;
const OUT = (process.env.E2E_OUT + '/');
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + String(x).slice(0, 260) : '')); if (!c) fails++; };
const stamp = Date.now();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, text, json }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const dismiss = async (pg) => { const k = pg.locator('dialog[open] button:has-text("Keep climbing")'); try { await k.waitFor({ timeout: 1500 }); await k.click(); await pg.waitForTimeout(400); } catch {} };
const go = async (pg, url) => { await pg.goto(url); await dismiss(pg); };
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  async function person(tag, display, mission) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    const email = `p9${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}', mission_statement='${mission}' where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    const username = psql(`select username from profiles where id='${id}'`);
    return { ctx, page, email, id, display, username, tok: await token(email) };
  }
  const a = await person('a', 'Ada', 'Build a calm, strong life and help others do the same.');
  const b = await person('b', 'Ben', 'Run a marathon and read fifty books.');
  const c = await person('c', 'Cleo', 'Start my own studio.');
  const d = await person('d', 'Dov', 'Admin of this place.');
  psql(`insert into platform_admins (user_id) values ('${d.id}')`);
  let r;

  // completes a real self-verified challenge through the app's own rules
  async function complete(u, title, visibility) {
    r = await rest(u.tok, 'POST', 'challenges', { creator_id: u.id, title, pillars: ['body'], difficulty: 1, target_value: 1, unit: 'session', duration_days: 7, proof_type: 'reflection', verification_level: 'self' });
    if (r.status !== 201) throw new Error('challenge ' + r.text);
    const ch = r.json[0].id; const today = new Date().toISOString().slice(0, 10); const end = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    r = await rest(u.tok, 'POST', 'user_challenges', { user_id: u.id, challenge_id: ch, status: 'active', visibility, start_date: today, deadline: end });
    if (r.status !== 201) throw new Error('uc ' + r.text);
    const uc = r.json[0].id;
    r = await rest(u.tok, 'POST', 'progress_logs', { user_challenge_id: uc, user_id: u.id, amount: 1, logged_on: today });
    if (r.status !== 201) throw new Error('log ' + r.text);
    r = await rpc(u.tok, 'complete_challenge', { p_user_challenge_id: uc });
    if (r.status !== 200) throw new Error('complete ' + r.text);
    return uc;
  }

  // ── nobody has joined
  const page = a.page;
  await go(page, B + '/dashboard'); await page.waitForSelector('nav[aria-label=Main]');
  check('Community is in the sidebar', (await page.locator('nav[aria-label=Main] a[href="/community"]').count()) >= 1);
  await page.waitForLoadState('networkidle'); await page.click('[data-nav-more]');
  await page.click('nav[aria-label=Main] a[href="/community"] >> nth=0'); await page.waitForSelector('h1:has-text("Everyone on the climb")');
  let t = await page.locator('main').innerText();
  check('a member who has not joined sees the join card and an empty feed', /reading as a guest/.test(t) && /community is quiet/i.test(t) && !(await page.locator('#community-post').count()));
  r = await rpc(a.tok, 'community_post', { p_body: 'Hello from outside' }); check('posting without joining is refused', r.status === 400 && /join the community/.test(r.text), r.text);
  r = await rpc(b.tok, 'public_profile', { p_username: a.username }); check('a private member has no public profile', r.status === 200 && r.json === null, r.text);
  r = await rpc(b.tok, 'community_members', {}); check('member list is empty before anyone joins', r.json.total === 0, r.text);
  r = await rpc(b.tok, 'set_follow', { p_user: a.id, p_follow: true }); check('cannot follow a private member', r.status === 400 && /not found/.test(r.text), r.text);
  await page.screenshot({ path: OUT + '01-guest.png', fullPage: true });

  // activity before joining stays out of the feed
  await complete(a, 'Private win before joining', 'public');
  check('nothing reaches the community before the person joins', psql('select count(*) from community_posts') === '0');

  // ── Ada joins from the card
  await page.click('button:has-text("Join the community")'); await page.waitForSelector('#community-post');
  check('joining shows the composer', psql(`select profile_visibility from profiles where id='${a.id}'`) === 'public');
  await dismiss(page); await page.locator('#community-post').click(); await page.locator('#community-post').pressSequentially('First week done. Slept eight hours every night.'); await page.click('button:has-text("Post")');
  await page.waitForSelector('main li:has-text("Slept eight hours")');
  check('an update appears in the feed', true);
  await rpc(b.tok, 'join_community', { p_join: true }); await rpc(c.tok, 'join_community', { p_join: true });
  a.tok = await token(a.email);

  // ── what reaches the feed
  await complete(a, 'Morning run streak', 'public');
  await complete(a, 'Squad only stretch', 'squad');
  await complete(a, 'Secret savings sprint', 'private');
  await complete(b, 'Read one chapter', 'public');
  const feedAll = (await rpc(c.tok, 'community_feed', {})).json;
  const titles = feedAll.map(p => p.meta.title || p.body || p.meta.name).join(' | ');
  check('public completions are in the feed', /Morning run streak/.test(titles) && /Read one chapter/.test(titles), titles);
  check('squad-only and private completions are not', !/Squad only|Secret savings|Private win/.test(titles));
  check('badges earned are shared', feedAll.some(p => p.kind === 'badge'), feedAll.map(p => p.kind).join(','));
  check('feed rows carry no email, money or target fields', !/email|target|amount|money|saved|cost/i.test(JSON.stringify(feedAll)), Object.keys(feedAll[0]).join(','));
  psql(`update profiles set level = 2 where id='${b.id}'`);
  check('a level-up is shared', (await rpc(c.tok, 'community_feed', {})).json.some(p => p.kind === 'level_up' && p.username === b.username));

  // ── respect, follow, following feed
  const benPost = feedAll.find(p => p.username === b.username && p.kind === 'challenge_completed');
  await go(page, B + '/community'); await page.waitForSelector('main li:has-text("Read one chapter")');
  await page.locator('main li:has-text("Read one chapter") button:has-text("Respect")').click();
  await page.waitForSelector('main li:has-text("Read one chapter") button[aria-pressed=true]');
  check('respect is recorded once', psql(`select count(*) from community_respects where post_id='${benPost.id}'`) === '1');
  await page.screenshot({ path: OUT + '02-feed.png', fullPage: true });
  await go(page, B + '/community?scope=following'); await page.waitForSelector('text=Nothing from the people you follow yet');
  check('following feed starts empty', true);
  await go(page, B + '/community?tab=people'); await page.waitForSelector(`main li:has-text("Ben")`);
  t = await page.locator('main').innerText();
  check('people lists the three who joined, not the admin who did not', /3 members/.test(t) && /Ada/.test(t) && /Cleo/.test(t) && !/Dov/.test(t), t.replace(/\n+/g, ' / ').slice(0, 300));
  await page.screenshot({ path: OUT + '03-people.png', fullPage: true });
  await page.locator('main li:has-text("Ben") button:has-text("Follow")').click();
  await page.waitForSelector('main li:has-text("Ben") button:has-text("Following")');
  check('Ben is told he has a follower', psql(`select count(*) from notifications where user_id='${b.id}' and title like '%follows you'`) === '1');
  await go(page, B + '/community?scope=following'); await page.waitForSelector('main li:has-text("Read one chapter")');
  t = await page.locator('main ul').first().innerText();
  check('following feed shows only Ben', /Ben/.test(t) && !/Slept eight hours/.test(t));
  await go(page, B + '/community?tab=people&q=cle'); await page.waitForSelector('text=1 member');
  check('search by name', /Cleo/.test(await page.locator('main ul').first().innerText()));
  r = await rpc(a.tok, 'community_members', { p_query: "%' or 1=1 --" }); check('odd search text is just text', r.json.total === 0, r.text);

  // ── leaderboard
  await go(page, B + '/community?tab=leaderboard'); await page.waitForSelector('main ol li');
  t = await page.locator('main').innerText();
  const xpA = psql(`select coalesce(sum(amount),0) from xp_events where user_id='${a.id}'`);
  check('leaderboard ranks by XP and shows my place', /You are #1/.test(t) && t.includes(Number(xpA).toLocaleString('en-US') + ' XP') && /effort, never money/.test(t), t.replace(/\n+/g, ' / ').slice(0, 300));
  check('leaderboard has no money on it', !/[$€£]/.test(t));
  await page.screenshot({ path: OUT + '04-leaderboard.png', fullPage: true });
  r = await rpc(d.tok, 'community_leaderboard', { p_period: 'all' }); check('someone outside the community has no rank', r.json.me === null && r.json.rows.length >= 2, JSON.stringify(r.json.me));

  // ── public profile
  psql(`insert into dreams (user_id, title, category, visibility, estimated_cost, saved_amount, progress) values ('${b.id}','Cabin by the lake','home','public', 48000, 12345, 25), ('${b.id}','Hidden dream','car','private', 9000, 100, 10)`);
  psql(`update profiles set money_visibility='public' where id='${b.id}'`);
  await go(page, B + '/community/u/' + b.username); await page.waitForSelector('h1:has-text("Ben")');
  t = await page.locator('main').innerText();
  check('profile shows mission, level, badges, public challenge and public dream', /Run a marathon/.test(t) && /Level 2/.test(t) && /Read one chapter/.test(t) && /Cabin by the lake/.test(t) && /1 follower/.test(t), t.replace(/\n+/g, ' / ').slice(0, 400));
  check('private dream and every money figure stay out, even with money set to Public', !/Hidden dream/.test(t) && !/48,?000|12,?345|[$€£]/.test(t));
  r = await rpc(a.tok, 'public_profile', { p_username: b.username });
  check('profile data has no email, money or private fields', !/email|cost|saved|monthly|currency|goals|proof|target/i.test(JSON.stringify(r.json)), Object.keys(r.json).join(','));
  await page.screenshot({ path: OUT + '05-profile.png', fullPage: true });
  r = await rest(a.tok, 'GET', `profiles?id=eq.${b.id}&select=*`); check('the profiles table itself is still closed to others', r.json.length === 0, r.text);
  for (const tbl of ['community_posts', 'community_respects', 'follows']) { r = await rest(a.tok, 'GET', tbl + '?select=*'); check('table ' + tbl + ' cannot be read directly', r.status >= 400, r.status); r = await rest(a.tok, 'POST', tbl, tbl === 'follows' ? { follower_id: c.id, followed_id: b.id } : tbl === 'community_posts' ? { author_id: b.id, kind: 'update', body: 'forged post' } : { post_id: benPost.id, user_id: c.id }); check('table ' + tbl + ' cannot be written directly', r.status >= 400, r.status); }
  r = await rpc(null, 'community_feed', {}); check('signed-out visitors get nothing', r.status === 401 || r.status === 403, r.status);
  r = await rpc(null, 'public_profile', { p_username: b.username }); check('signed-out visitors cannot read a profile', r.status === 401 || r.status === 403, r.status);

  // ── limits and ownership
  r = await rpc(a.tok, 'community_post', { p_body: 'x' }); check('too-short post refused', r.status === 400, r.text);
  await rpc(a.tok, 'community_post', { p_body: 'Second update today' }); await rpc(a.tok, 'community_post', { p_body: 'Third update today' });
  r = await rpc(a.tok, 'community_post', { p_body: 'Fourth update today' }); check('fourth update in a day refused', r.status === 400 && /three updates a day/.test(r.text), r.text);
  r = await rpc(c.tok, 'delete_community_post', { p_post: benPost.id }); check('cannot delete someone else’s post', r.status === 400, r.text);
  r = await rpc(a.tok, 'set_follow', { p_user: a.id, p_follow: true }); check('cannot follow yourself', r.status === 400, r.text);

  // ── public templates
  const ucB = psql(`select uc.id from user_challenges uc join challenges c on c.id=uc.challenge_id where uc.user_id='${b.id}' and c.title='Read one chapter'`);
  // Ben needs a squad to publish
  r = await rpc(b.tok, 'create_squad', { p_name: 'Readers ' + stamp, p_description: '' });
  r = await rpc(b.tok, 'publish_template', { p_user_challenge_id: ucB }); check('fixture: Ben publishes a template to his squad', r.status === 200 || r.status === 204, r.text);
  const tpl = psql(`select id from challenges where is_template and author_id='${b.id}'`);
  r = await rest(a.tok, 'GET', `challenges?id=eq.${tpl}&select=id`); check('a squad template is invisible outside the squad', r.json.length === 0);
  r = await rpc(a.tok, 'use_template', { p_template: tpl }); check('…and cannot be used', r.status === 400, r.text);
  await go(b.page, B + '/challenges/' + ucB); await b.page.waitForSelector('button:has-text("Share with everyone")');
  await b.page.click('button:has-text("Share with everyone")'); await b.page.waitForSelector('text=Shared with every ASCEND member');
  check('Ben shares it with everyone from the challenge page', psql(`select share_scope from challenges where id='${tpl}'`) === 'public');
  await go(page, B + '/challenges?tab=library'); await page.waitForSelector('#library-community');
  t = await page.locator('section[aria-labelledby=library-community]').innerText();
  check('it shows under “From the community” for Ada', /Read one chapter/.test(t) && /By Ben/.test(t), t.replace(/\n+/g, ' / '));
  await page.screenshot({ path: OUT + '06-library.png', fullPage: false });
  await page.locator('section[aria-labelledby=library-community] button:has-text("Save as a draft")').click(); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}/);
  check('Ada starts a draft from it', psql(`select count(*) from template_uses where template_id='${tpl}' and user_id='${a.id}'`) === '1');
  r = await rpc(d.tok, 'set_template_scope', { p_template: tpl, p_scope: 'squad' }); check('only the author changes the scope', r.status === 400, r.text);
  r = await rest(b.tok, 'PATCH', `challenges?id=eq.${tpl}`, { share_scope: 'squad', title: 'hacked' }); check('templates cannot be edited directly', (r.json || []).length === 0 || r.status >= 400, r.status);
  r = await rpc(d.tok, 'join_community', { p_join: false });

  // ── report → admin queue
  await go(c.page, B + '/community'); await c.page.waitForSelector('main li:has-text("Slept eight hours")');
  await c.page.locator('main li:has-text("Slept eight hours") button[aria-label="Report this post"]').click();
  await c.page.fill('main li:has-text("Slept eight hours") input', 'This looks like spam to me.'); await c.page.click('button:has-text("Send report")');
  await c.page.waitForSelector('text=Reported to the ASCEND admins');
  check('a report on a public post is filed with no squad', psql(`select count(*) from reports_moderation where squad_id is null and target_type='community_post'`) === '1');
  r = await rpc(c.tok, 'report_public', { p_type: 'profile', p_id: a.id, p_reason: 'Offensive mission statement.' }); check('a profile can be reported', r.status === 200, r.text);
  r = await rpc(c.tok, 'report_public', { p_type: 'profile', p_id: a.id, p_reason: 'Again the same.' }); check('same report twice refused', r.status === 400 && /already reported/.test(r.text), r.text);
  r = await rpc(c.tok, 'report_public', { p_type: 'profile', p_id: c.id, p_reason: 'Reporting myself' }); check('cannot report yourself', r.status === 400, r.text);
  r = await rpc(c.tok, 'report_public', { p_type: 'template', p_id: tpl, p_reason: 'Misleading template.' }); check('a public template can be reported', r.status === 200, r.text);
  await go(d.page, B + '/admin/reports'); await d.page.waitForSelector('main li:has-text("Slept eight hours")');
  t = await d.page.locator('main').innerText();
  check('admin queue shows the three community reports', /Community post/.test(t) && /Public profile/.test(t) && /Needs you: public content/.test(t), t.replace(/\n+/g, ' / ').slice(0, 300));
  await d.page.screenshot({ path: OUT + '07-admin-reports.png', fullPage: true });
  const li = d.page.locator('main li:has-text("Slept eight hours")');
  await li.locator('button:has-text("Remove content")').click(); await li.locator('button:has-text("Yes, remove it")').click();
  await d.page.waitForFunction(() => !document.querySelector('main')?.innerText.includes('Slept eight hours'));
  check('admin removes the post', psql(`select count(*) from community_posts where body like 'First week done%'`) === '0');
  check('the reporter is told', psql(`select count(*) from notifications where user_id='${c.id}' and title='Your report was reviewed'`) === '1');
  r = await rpc(a.tok, 'admin_set_community_hidden', { p_user: b.id, p_hide: true, p_reason: 'not an admin' }); check('members cannot hide others', r.status === 403, r.text);
  r = await rpc(a.tok, 'admin_community_state', { p_user: b.id }); check('members cannot read admin community state', r.status === 403, r.text);

  // ── admin hides Ada from the community
  await go(d.page, B + '/admin/users/' + a.id); await d.page.waitForSelector('button:has-text("Remove from community…")');
  await d.page.click('button:has-text("Remove from community…")'); await d.page.fill('#hide-reason', 'Repeated advertising in the feed.'); await d.page.click('button:has-text("Remove from community"):not(:has-text("…"))');
  await d.page.waitForSelector('text=Removed from the community. Reason given');
  await d.page.screenshot({ path: OUT + '08-admin-user.png', fullPage: true });
  r = await rpc(c.tok, 'community_feed', {}); check('her posts leave the feed', !r.json.some(p => p.username === a.username));
  r = await rpc(c.tok, 'public_profile', { p_username: a.username }); check('her public profile is gone', r.json === null);
  r = await rpc(c.tok, 'community_leaderboard', { p_period: 'all' }); check('she is off the leaderboard', !r.json.rows.some(x => x.username === a.username));
  r = await rpc(a.tok, 'community_post', { p_body: 'Still here?' }); check('she cannot post', r.status === 400, r.text);
  r = await rpc(a.tok, 'join_community', { p_join: true }); check('she cannot rejoin by herself', r.status === 400 && /admin has removed/.test(r.text), r.text);
  r = await rest(a.tok, 'PATCH', `profiles?id=eq.${a.id}`, { community_hidden_at: null }); check('she cannot clear the flag herself', r.status >= 400 || psql(`select community_hidden_at is not null from profiles where id='${a.id}'`) === 't', r.status);
  await go(page, B + '/community'); await page.waitForSelector('text=Your profile is not shown in the community');
  check('she is told on the community page, and can still read it', /Ben/.test(await page.locator('main').innerText()));
  r = await rpc(a.tok, 'community_feed', {}); 
  await d.page.click('button:has-text("Allow back into the community")'); await d.page.waitForSelector('button:has-text("Remove from community…")');
  r = await rpc(c.tok, 'public_profile', { p_username: a.username }); check('admin restores her', r.json && r.json.username === a.username);
  check('both admin actions are in the audit log', psql(`select count(*) from admin_actions where action in ('community_hide','community_unhide')`) === '2');

  // ── blocking
  await go(c.page, B + '/community/u/' + b.username); await c.page.waitForSelector('h1:has-text("Ben")');
  await rpc(c.tok, 'set_follow', { p_user: b.id, p_follow: true }); await rpc(b.tok, 'set_follow', { p_user: c.id, p_follow: true });
  await c.page.click('button:has-text("Block")'); await c.page.click('button:has-text("Yes, block")'); await c.page.waitForURL('**/community?tab=people');
  await c.page.waitForSelector('#blocked-heading');
  check('blocking ends following both ways', psql(`select count(*) from follows where (follower_id='${c.id}' and followed_id='${b.id}') or (follower_id='${b.id}' and followed_id='${c.id}')`) === '0');
  r = await rpc(c.tok, 'community_feed', {}); check('Cleo no longer sees Ben in the feed', !r.json.some(p => p.username === b.username));
  r = await rpc(b.tok, 'community_feed', {}); check('…and Ben no longer sees Cleo', !r.json.some(p => p.username === c.username));
  r = await rpc(b.tok, 'public_profile', { p_username: c.username }); check('Ben cannot open Cleo’s profile', r.json === null);
  r = await rpc(b.tok, 'community_members', {}); check('Ben does not find Cleo in People', !r.json.rows.some(x => x.username === c.username));
  r = await rpc(b.tok, 'set_follow', { p_user: c.id, p_follow: true }); check('Ben cannot follow Cleo', r.status === 400, r.text);
  r = await rpc(b.tok, 'toggle_community_respect', { p_post: (await rpc(c.tok, 'community_post', { p_body: 'Cleo says hello to everyone' })).json }); check('Ben cannot react to Cleo’s post', r.status === 400, r.text);
  r = await rest(c.tok, 'GET', `challenges?id=eq.${tpl}&select=id`); check('Cleo no longer sees Ben’s public template', r.json.length === 0);
  await c.page.click('button[aria-label="Unblock Ben"]'); await c.page.waitForSelector('main li:has-text("Ben") button:has-text("Follow")');
  check('unblock from the People tab brings Ben back', true);

  // ── leaving
  await go(b.page, B + '/community'); await b.page.waitForSelector('button:has-text("Leave the community")');
  await b.page.click('button:has-text("Leave the community")'); await b.page.click('button:has-text("Yes, leave")'); await b.page.waitForSelector('text=reading as a guest');
  r = await rpc(a.tok, 'community_feed', {}); check('after leaving, Ben’s posts are hidden', !r.json.some(p => p.username === b.username));
  r = await rpc(a.tok, 'public_profile', { p_username: b.username }); check('…his profile is closed', r.json === null);
  r = await rest(a.tok, 'GET', `challenges?id=eq.${tpl}&select=id`); check('…and his public template leaves the library', r.json.length === 0);
  r = await rpc(b.tok, 'public_profile', { p_username: b.username }); check('he still sees his own page', r.json && r.json.is_self && !r.json.is_public);
  r = await rpc(b.tok, 'set_template_scope', { p_template: tpl, p_scope: 'public' }); check('cannot share with everyone while outside', r.status === 400 && /join the community/.test(r.text), r.text);

  // ── suspended account
  psql(`update profiles set suspended_at = now(), suspended_reason='test' where id='${c.id}'`);
  r = await rpc(c.tok, 'community_feed', {}); check('a suspended account cannot read the community', r.status === 403, r.status);
  r = await rpc(a.tok, 'community_members', {}); check('…and disappears from it', !r.json.rows.some(x => x.username === c.username));
  psql(`update profiles set suspended_at = null, suspended_reason = null where id='${c.id}'`);

  // ── mobile
  const m = await browser.newContext({ ...devices['iPhone 13'] }); await m.addCookies(await a.ctx.cookies());
  const mp = await m.newPage();
  for (const path of ['/community', '/community?tab=people', '/community?tab=leaderboard', '/community/u/' + a.username]) {
    await mp.goto(B + path); await mp.waitForLoadState('networkidle');
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); check('mobile ' + path.replace(a.username, '…') + ' has no sideways scroll', over <= 0, over);
  }
  await mp.waitForLoadState('networkidle'); await mp.click('[data-mobile-more]');
  check('on a phone, Community is under “More” in the top bar', (await mp.locator('#mobile-more a[href="/community"]').count()) === 1);
  await mp.goto(B + '/community'); await mp.waitForLoadState('networkidle'); await mp.screenshot({ path: OUT + '09-mobile.png' });
  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
