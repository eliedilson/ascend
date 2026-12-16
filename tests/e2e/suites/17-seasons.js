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

  // ───────────── squads side by side in a season
  // A fresh season, so nothing above changes: the first one moves into the past.
  psql(`update seasons set starts_on = current_date - 40, ends_on = current_date - 30 where id='${S}'`);
  r = await rpc(admin.tok, 'admin_create_season', { p_title: 'Squads together', p_description: '', p_pillar: null, p_starts_on: day(0), p_ends_on: day(20), p_target: 50 });
  const S3 = r.json;
  check('a new season can be created for the squad board', r.status === 200 && /^[0-9a-f-]{36}$/.test(String(S3)), r.text);
  const dee = await mk('Dee', `p17d_${stamp}@example.com`);
  const eli = await mk('Eli', `p17e_${stamp}@example.com`);
  const fay = await mk('Fay', `p17f_${stamp}@example.com`);
  const gus = await mk('Gus', `p17g_${stamp}@example.com`);
  // Climbers: Ben, Cy, Fay. Summit: Dee, Eli. Solo: Gus alone.
  psql(`insert into squad_members (squad_id, user_id, joined_at) select id, '${fay.id}', now() - interval '1 hour' from squads where name='Climbers';
    insert into squads (name, created_by) values ('Summit', '${dee.id}'), ('Solo', '${gus.id}');
    insert into squad_members (squad_id, user_id, role, joined_at) select id, '${dee.id}', 'admin', now() - interval '1 hour' from squads where name='Summit';
    insert into squad_members (squad_id, user_id, joined_at) select id, '${eli.id}', now() - interval '1 hour' from squads where name='Summit';
    insert into squad_members (squad_id, user_id, role, joined_at) select id, '${gus.id}', 'admin', now() - interval '1 hour' from squads where name='Solo';`);
  const board = async (u, args) => (await rpc(u.tok, 'season_squad_board', args)).json;
  const row = (b, name) => (b && b.rows ? b.rows.find(x => x.name === name) : undefined);

  let b = await board(ben);
  check('before anyone joins no squad has a place', b && b.season_id === S3 && b.phase === 'running' && b.rows.length === 0 && b.squads === 0 && b.has_squad === true && b.own && b.own.name === 'Climbers' && b.own.rank === null && b.own.total === 0 && b.own.members === 0, JSON.stringify(b));
  await ben.page.goto(B + '/community'); await ben.page.waitForSelector('[data-squad-board]');
  check('the board says so plainly', (await ben.page.locator('[data-squad-empty]').count()) === 1 && /No squad has a place yet/.test(await text(ben.page, '[data-squad-board]')) && (await ben.page.locator('[data-squad-row][data-own="true"]').count()) === 1);

  for (const u of [ben, cy, fay, dee, eli, gus]) { r = await rpc(u.tok, 'join_season', { p_season: S3 }); if (r.status >= 300) throw new Error('join ' + r.text); }
  await verify(ben, 'Board one'); await verify(ben, 'Board two'); await verify(cy, 'Board three'); await verify(fay, 'Board four');
  await verify(dee, 'Board five'); await verify(dee, 'Board six'); await verify(dee, 'Board seven');
  const early = await verify(dee, 'Board eight');
  await verify(gus, 'Board nine');
  b = await board(ben);
  check('each squad adds up what its members verified in the season', row(b, 'Climbers') && row(b, 'Climbers').total === 4 && row(b, 'Climbers').members === 3 && row(b, 'Summit') && row(b, 'Summit').total === 4 && row(b, 'Summit').members === 2 && Number(row(b, 'Summit').per_member) === 2, JSON.stringify(b));

  // The same verification, moved to two days before the season began (Dee had "joined" before that).
  psql(`update season_members set joined_at = now() - interval '5 days' where season_id='${S3}' and user_id='${dee.id}';
    update verifications set verified_at = now() - interval '2 days' where user_challenge_id='${early}';`);
  b = await board(ben);
  check('progress outside the season’s dates does not count', row(b, 'Summit') && row(b, 'Summit').total === 3 && Number(row(b, 'Summit').per_member) === 1.5, JSON.stringify(row(b, 'Summit')));
  check('squads are ranked by verified challenges per member, not by size or total', b.rows.length === 2 && b.rows[0].name === 'Summit' && b.rows[0].rank === 1 && b.rows[0].total === 3 && b.rows[1].name === 'Climbers' && b.rows[1].rank === 2 && b.rows[1].total === 4 && Number(b.rows[1].per_member) === 1.3 && b.squads === 2, JSON.stringify(b.rows));
  check('the caller’s own squad is marked and returned with its place', b.rows[1].is_own === true && b.rows[0].is_own === false && b.own.name === 'Climbers' && b.own.rank === 2 && b.own.total === 4 && b.own.members === 3, JSON.stringify(b.own));
  const raw = JSON.stringify(b);
  check('a row is a squad and nothing else', b.rows.every(x => Object.keys(x).sort().join(',') === 'is_own,members,name,per_member,rank,total') && Object.keys(b.own).sort().join(',') === 'members,name,per_member,rank,total' && Object.keys(b).sort().join(',') === 'has_squad,own,phase,rows,season_id,squads', raw);
  check('no person and no money is in it', !/Ben|Cy|Dee|Eli|Fay|Gus/.test(raw) && ![ben, cy, fay, dee, eli, gus].some(u => raw.includes(u.id)) && !/money|amount|income|saving|balance|net_worth|xp|€|\$/i.test(raw), raw);
  check('a squad with one person taking part is not shown to others', !row(b, 'Solo'));
  b = await board(gus);
  check('but its own member sees it, without a place', b.own && b.own.name === 'Solo' && b.own.rank === null && b.own.total === 1 && b.own.members === 1 && b.rows.length === 2 && !b.rows.some(x => x.is_own), JSON.stringify(b));
  b = await board(dee);
  check('every squad sees the same places', b.rows[0].name === 'Summit' && b.rows[0].is_own === true && b.own.rank === 1 && b.rows[1].name === 'Climbers' && b.rows[1].rank === 2, JSON.stringify(b.rows));
  b = await board(admin);
  check('someone outside a squad sees the board and has no squad on it', b.has_squad === false && b.own === null && b.rows.length === 2 && !b.rows.some(x => x.is_own), JSON.stringify(b));
  b = await board(ben, { p_season: S3 });
  check('the board can be asked for by season', b && b.season_id === S3 && b.rows.length === 2, JSON.stringify(b));
  r = await rpc(ben.tok, 'season_squad_board', { p_season: '00000000-0000-4000-8000-000000000000' });
  check('an unknown season is refused in plain words', r.status >= 400 && /that season was not found/.test(r.text), r.text);
  r = await fetch(`${API}/rest/v1/rpc/season_squad_board`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: '{}' });
  check('signed-out visitors cannot ask for the board', r.status >= 400, r.status);
  psql(`update profiles set suspended_at = now() where id='${cy.id}'`);
  b = await board(ben);
  check('a suspended member is left out, as on the other boards', row(b, 'Climbers') && row(b, 'Climbers').members === 2 && row(b, 'Climbers').total === 3, JSON.stringify(row(b, 'Climbers')));
  psql(`update profiles set suspended_at = null where id='${cy.id}'`);

  await ben.page.goto(B + '/community'); await ben.page.waitForSelector('[data-squad-board] [data-squad-row]');
  t = await text(ben.page, '[data-squad-board]');
  check('the board lists the squads in order', (await ben.page.locator('[data-squad-row]').count()) === 2 && (await text(ben.page, '[data-squad-row] >> nth=0 >> [data-squad-name]')) === 'Summit' && (await ben.page.getAttribute('[data-squad-row] >> nth=0', 'data-squad-rank')) === '1', t.replace(/\n+/g, ' / ').slice(0, 260));
  const mine = ben.page.locator('[data-squad-row][data-own="true"]');
  check('the person’s own squad is highlighted', (await mine.count()) === 1 && /Climbers/.test(await mine.innerText()) && /your squad/.test(await mine.innerText()) && /bg-surface-2/.test(await mine.getAttribute('class')) && (await mine.getAttribute('data-squad-rank')) === '2' && (await ben.page.locator('[data-squad-row][data-own="false"]').count()) === 1);
  check('it shows total, members taking part and the average', /3 taking part · 4 verified/.test(await mine.innerText()) && (await mine.locator('[data-squad-average]').innerText()) === '1.3', await mine.innerText());
  check('it says in one sentence how the ranking works', /Ranked by verified challenges per member taking part/.test(await text(ben.page, '[data-squad-rule]')) && /money is never counted/.test(await text(ben.page, '[data-squad-rule]')));
  check('the board names no person and no squad of one', !/Ben|Cy|Dee|Eli|Fay|Gus|Solo/.test(t) && (await ben.page.locator('[data-squad-hint]').count()) === 0, t.replace(/\n+/g, ' / ').slice(0, 260));
  await ben.page.locator('[data-squad-board]').screenshot({ path: OUT + '17-squad-board.png' });
  await gus.page.goto(B + '/community'); await gus.page.waitForSelector('[data-squad-board] [data-squad-row]');
  check('a squad without a place is shown to its own member with a calm hint', (await gus.page.locator('[data-squad-row]').count()) === 3 && /Solo/.test(await gus.page.locator('[data-squad-row][data-own="true"]').innerText()) && (await gus.page.getAttribute('[data-squad-row][data-own="true"]', 'data-squad-rank')) === '' && /once two of you have joined the mission/.test(await text(gus.page, '[data-squad-hint="unranked"]')));
  await admin.page.goto(B + '/community'); await admin.page.waitForSelector('[data-squad-board]');
  check('someone with no squad sees a hint that links to Squad', (await admin.page.locator('[data-squad-hint="no-squad"]').count()) === 1 && /You are not in a squad/.test(await text(admin.page, '[data-squad-hint="no-squad"]')) && (await admin.page.getAttribute('[data-squad-hint="no-squad"] a', 'href')) === '/squad' && (await admin.page.locator('[data-squad-row][data-own="true"]').count()) === 0 && (await admin.page.locator('[data-squad-row]').count()) === 2);
  check('the mission card no longer says there is no ranking at all', !/There is no ranking/.test(await text(ben.page, '[data-season-card]')) && /No person is ranked/.test(await text(ben.page, '[data-season-card]')));

  // ───────────── phone
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await ben.ctx.storageState() }); const mp = await mctx.newPage();
  for (const path of ['/community', '/squad?tab=missions']) {
    await mp.goto(B + path); await mp.waitForSelector('main');
    check(`${path} fits a phone`, (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  }
  await mp.goto(B + '/community'); await mp.waitForSelector('[data-squad-board] [data-squad-row]');
  check('the squad board fits a phone', (await mp.locator('[data-squad-row]').count()) === 2 && (await mp.evaluate(() => { const el = document.querySelector('[data-squad-board]'); return el.scrollWidth - el.clientWidth; })) <= 0 && (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
