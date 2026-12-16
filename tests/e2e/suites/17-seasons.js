// Seasons (a shared community mission run by an admin) and squad achievements.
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
  const mk = async (name, email) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await ctx.newPage();
    pg.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
    await pg.addLocatorHandler(pg.locator('dialog[open] button:has-text("Keep climbing")'), async (btn) => { await btn.click(); });
    await pg.goto(B + '/signup'); await pg.fill('#email', email); await pg.fill('#password', 'correct-horse-9'); await pg.click('button[type=submit]');
    await pg.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}' where id='${id}'; update pillar_scores set score = 20 where user_id='${id}';`);
    return { ctx, page: pg, id, tok: await token(email), name };
  };
  const rpc = (t, fn, args) => rest(t, 'POST', 'rpc/' + fn, args ?? {});
  const verify = async (u, title, pillars = ['body']) => {
    let r = await rest(u.tok, 'POST', 'challenges', { creator_id: u.id, title, pillars, difficulty: 1, cadence: 'weekly', target_value: 1, unit: 'sessions', duration_days: 30, proof_type: 'reflection', verification_level: 'self' });
    if (r.status !== 201) throw new Error('challenge ' + r.text);
    r = await rest(u.tok, 'POST', 'user_challenges', { user_id: u.id, challenge_id: r.json[0].id, status: 'active', visibility: 'private', start_date: day(0), deadline: day(29) });
    const id = r.json[0].id;
    psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${id}', '${u.id}', 1, '${day(0)}')`);
    r = await rpc(u.tok, 'complete_challenge', { p_user_challenge_id: id });
    if (r.status >= 300) throw new Error('complete ' + r.text);
    return id;
  };
  const admin = await mk('Ada', `p17a_${stamp}@example.com`);
  const ben = await mk('Ben', `p17b_${stamp}@example.com`);
  const cy = await mk('Cy', `p17c_${stamp}@example.com`);
  psql(`insert into platform_admins (user_id) values ('${admin.id}')`);
  const text = (pg, sel) => pg.locator(sel).innerText();

  // ───────────── with no season nothing is shown
  await ben.page.goto(B + '/community'); await ben.page.waitForSelector('main');
  check('with no season the community shows no mission card', (await ben.page.locator('[data-season-card]').count()) === 0);
  let r = await rpc(ben.tok, 'current_season');
  check('and the database returns none', r.status === 200 && r.json === null, r.text);

  // ───────────── only admins create seasons
  r = await rpc(ben.tok, 'admin_create_season', { p_title: 'Mine', p_description: '', p_pillar: null, p_starts_on: day(0), p_ends_on: day(30), p_target: 10 });
  check('a member cannot create a season', r.status >= 400 && psql(`select count(*) from seasons`) === '0', r.status);
  r = await rest(ben.tok, 'POST', 'seasons', { title: 'Sneaky', starts_on: day(0), ends_on: day(30), target: 5 });
  check('or write one directly', r.status >= 400 && psql(`select count(*) from seasons`) === '0', r.status);
  const resp = await ben.page.goto(B + '/admin/seasons');
  check('the admin page is closed to members', !/Create a season/.test(await ben.page.locator('body').innerText()), resp.status());

  await admin.page.goto(B + '/admin/seasons'); await admin.page.waitForSelector('[data-season-form]');
  check('the admin area has a Seasons section', (await admin.page.locator('nav[aria-label="Admin sections"] a:has-text("Seasons")').count()) === 1);
  await admin.page.fill('#season-title-input', 'Five steps together'); await admin.page.fill('#season-description', 'Five verified Physical challenges, from all of us.');
  await admin.page.selectOption('#season-pillar', 'body');
  r = await rpc(admin.tok, 'admin_create_season', { p_title: 'Too small', p_description: '', p_pillar: null, p_starts_on: day(0), p_ends_on: day(30), p_target: 3 });
  check('a target below five is refused', r.status >= 400 && psql(`select count(*) from seasons`) === '0', r.text);
  await admin.page.fill('#season-target', '5'); await admin.page.fill('#season-end', day(3));
  await admin.page.click('[data-season-form] button[type=submit]');
  await admin.page.waitForSelector('[data-season-form] :text("between one week and four months")');
  check('a season shorter than a week is refused', psql(`select count(*) from seasons`) === '0');
  await admin.page.fill('#season-end', day(20));
  await admin.page.click('[data-season-form] button[type=submit]');
  await admin.page.waitForSelector('[data-season-row]');
  const S = psql(`select id from seasons`);
  check('the season is stored with its badge and logged', psql(`select title || '|' || pillar || '|' || target || '|' || (badge_id is not null) from seasons`) === 'Five steps together|body|5|true' && psql(`select count(*) from badges b join seasons s on s.badge_id = b.id`) === '1' && psql(`select action from admin_actions where target_type='season'`) === 'season_created');
  r = await rpc(admin.tok, 'admin_create_season', { p_title: 'Overlap', p_description: '', p_pillar: null, p_starts_on: day(10), p_ends_on: day(40), p_target: 10 });
  check('two seasons cannot overlap', r.status >= 400 && /already covers those dates/.test(r.text), r.text);

  // ───────────── joining is optional; only work after joining counts
  await verify(ben, 'Before joining');
  await ben.page.goto(B + '/community'); await ben.page.waitForSelector('[data-season-card="running"]');
  let t = await text(ben.page, '[data-season-card]');
  check('members see the mission with its shared target', /Five steps together/.test(t) && /0\s+of 5 verified Physical challenges/.test(t.replace(/\n/g, ' ')) && /Joining is optional/.test(t), t.replace(/\n+/g, ' / ').slice(0, 260));
  check('it promises no ranking and no money', /Nobody is ranked, and no money is ever counted/.test(t));
  await ben.page.click('[data-season="join"]'); await ben.page.waitForSelector('[data-season="leave"]');
  check('joining is stored', psql(`select count(*) from season_members where season_id='${S}' and user_id='${ben.id}'`) === '1');
  check('work verified before joining does not count', (await text(ben.page, '[data-season-progress]')) === '0');
  await verify(ben, 'After joining');
  await verify(ben, 'Wrong pillar', ['mind']);
  await verify(cy, 'Not a member');
  r = await rpc(ben.tok, 'current_season');
  check('only members’ verified work in the season’s pillar counts', r.json.progress === 1 && r.json.mine === 1 && r.json.members === 1, JSON.stringify(r.json).slice(0, 200));
  r = await rest(ben.tok, 'POST', 'season_members', { season_id: S, user_id: cy.id });
  check('nobody can enrol someone else', r.status >= 400 && psql(`select count(*) from season_members where user_id='${cy.id}'`) === '0', r.status);
  r = await rest(cy.tok, 'GET', 'season_members?select=user_id');
  check('who joined is not listed to others', r.status === 200 && r.json.length === 0);
  r = await rpc(cy.tok, 'season_contributions', { p_season: S });
  check('the contribution list is not callable from the app', r.status >= 400, r.status);

  // ───────────── a squad adds up its own part
  psql(`insert into squads (id, name, created_by) values ('00000000-0000-4000-8000-0000000000${String(stamp).slice(-2)}', 'Climbers', '${ben.id}'); insert into squad_members (squad_id, user_id, role, joined_at) select id, '${ben.id}', 'admin', now() - interval '1 hour' from squads where name='Climbers'; insert into squad_members (squad_id, user_id, joined_at) select id, '${cy.id}', now() - interval '1 hour' from squads where name='Climbers';`);
  await rpc(cy.tok, 'join_season', { p_season: S });
  await verify(cy, 'Cy joins in');
  await ben.page.goto(B + '/community'); await ben.page.waitForSelector('[data-season-squad]');
  check('the card shows what the squad added', /Your squad added 2 \(2 of you joined\)/.test(await text(ben.page, '[data-season-squad]')) && /You added 1/.test(await text(ben.page, '[data-season-mine]')) && (await text(ben.page, '[data-season-progress]')) === '2');
  await ben.page.screenshot({ path: OUT + '17-season.png' });

  // ───────────── reaching the target together
  await verify(ben, 'Third'); await verify(cy, 'Fourth');
  check('before the target nobody holds the badge', psql(`select count(*) from user_badges ub join seasons s on s.badge_id = ub.badge_id`) === '0');
  const xpBefore = psql(`select xp from profiles where id='${ben.id}'`);
  await verify(cy, 'Fifth');
  await ben.page.goto(B + '/community'); await ben.page.waitForSelector('[data-season-card]');
  t = await text(ben.page, '[data-season-card]');
  check('at the target the season is complete', psql(`select completed_at is not null from seasons where id='${S}'`) === 't' && /Done, together/.test(t) && /you included/.test(t), t.replace(/\n+/g, ' / ').slice(-200));
  check('every contributor gets the badge, and only contributors', psql(`select string_agg(p.display_name, ',' order by p.display_name) from user_badges ub join seasons s on s.badge_id = ub.badge_id join profiles p on p.id = ub.user_id`) === 'Ben,Cy');
  check('a season gives no XP', psql(`select xp from profiles where id='${ben.id}'`) === xpBefore && psql(`select count(*) from xp_events where reason ilike '%season%'`) === '0');
  check('contributors are told', psql(`select count(*) from notifications where type='achievement' and title like 'Badge earned: Five steps together'`) === '2');
  await ben.page.screenshot({ path: OUT + '17-season-done.png' });
  await ben.page.goto(B + '/journey/body'); await ben.page.waitForSelector('[data-pillar-badges]');
  check('the season badge shows on the pillar page', /Five steps together/.test(await text(ben.page, '[data-pillar-badges]')) && (await ben.page.locator('[data-pillar-badges] [data-badge="earned"]:has-text("Five steps together")').count()) === 1);

  // ───────────── leaving, ending, deleting
  await rpc(cy.tok, 'leave_season', { p_season: S });
  check('leaving removes only your own membership', psql(`select count(*) from season_members where season_id='${S}'`) === '1');
  r = await rpc(admin.tok, 'admin_remove_season', { p_season: S });
  check('a season people joined cannot be deleted in its first week', r.status >= 400 && /can be ended once it has run for a week/.test(r.text) && psql(`select count(*) from seasons`) === '1', r.text);
  psql(`update seasons set starts_on = starts_on - 8 where id='${S}'`);
  await admin.page.goto(B + '/admin/seasons'); await admin.page.waitForSelector('[data-season-remove]');
  check('the admin sees joined and progress', /Completed/.test(await text(admin.page, '[data-season-row]')) && /2 \/ 5/.test(await text(admin.page, '[data-season-row]')));
  await admin.page.click('[data-season-remove]');
  await admin.page.waitForFunction(() => !document.querySelector('[data-season-remove]'));
  check('ending keeps the season and its results', psql(`select ends_on from seasons where id='${S}'`) === day(0) && psql(`select count(*) from user_badges ub join seasons s on s.badge_id = ub.badge_id`) === '2');
  r = await rpc(admin.tok, 'admin_create_season', { p_title: 'Next one', p_description: '', p_pillar: null, p_starts_on: day(5), p_ends_on: day(40), p_target: 50 });
  const S2 = r.json;
  r = await rpc(admin.tok, 'admin_remove_season', { p_season: S2 });
  check('a season nobody joined is deleted with its badge', r.json === 'deleted' && psql(`select count(*) from seasons`) === '1' && psql(`select count(*) from badges where id like 'season_%'`) === '1', r.text);

  // ───────────── squad achievements
  await ben.page.goto(B + '/squad?tab=missions'); await ben.page.waitForSelector('[data-squad-achievements]');
  t = await text(ben.page, '[data-squad-achievements]');
  check('the squad sees what it earned together', (await ben.page.locator('[data-achievement]').count()) === 6 && (await ben.page.getAttribute('[data-achievement="first_verified"]', 'data-earned')) === 'true' && (await ben.page.getAttribute('[data-achievement="full_week"]', 'data-earned')) === 'true', t.replace(/\n+/g, ' / ').slice(0, 200));
  check('progress toward ten is counted from real verifications', /8 \/ 10/.test(await text(ben.page, '[data-achievement="ten_verified"]')), await text(ben.page, '[data-achievement="ten_verified"]'));
  psql(`update verifications set verified_at = now() - interval '3 hours' where id = (select id from verifications where user_id='${ben.id}' order by verified_at limit 1)`);
  r = await rpc(ben.tok, 'squad_achievements');
  check('work from before joining the squad is not counted', r.json.find(a => a.key === 'ten_verified').value === 7, JSON.stringify(r.json.find(a => a.key === 'ten_verified')));
  check('unearned ones are stated plainly', (await ben.page.getAttribute('[data-achievement="first_mission"]', 'data-earned')) === 'false' && /Not yet/.test(await text(ben.page, '[data-achievement="first_mission"]')));
  check('nobody is singled out', !/Ben|Cy/.test(t));
  await ben.page.locator('[data-squad-achievements]').screenshot({ path: OUT + '17-squad-achievements.png' });
  r = await rpc(admin.tok, 'squad_achievements');
  check('someone outside a squad gets none', r.status === 200 && r.json.length === 0);
  r = await fetch(`${API}/rest/v1/rpc/current_season`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: '{}' });
  check('signed-out visitors get nothing', r.status >= 400, r.status);

  // ───────────── phone
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await ben.ctx.storageState() }); const mp = await mctx.newPage();
  for (const path of ['/community', '/squad?tab=missions']) {
    await mp.goto(B + path); await mp.waitForSelector('main');
    check(`${path} fits a phone`, (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  }

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
