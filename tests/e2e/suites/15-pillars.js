// A page per pillar, and the skill tree inside it: points come only from verified challenges.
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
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
  const email = `p15_${stamp}@example.com`;
  const U = await signup(page, email, 'Pia');
  const tok = await token(email);
  const text = (sel) => page.locator(sel).innerText();
  const rpc = (t, fn, args) => rest(t, 'POST', 'rpc/' + fn, args ?? {});
  async function challenge(t, uid, title, o = {}) {
    let r = await rest(t, 'POST', 'challenges', { creator_id: uid, title, pillars: o.pillars ?? ['body'], difficulty: 1, cadence: 'weekly', target_value: 1, unit: 'sessions', duration_days: 30, proof_type: 'reflection', verification_level: 'self' });
    if (r.status !== 201) throw new Error('challenge ' + r.text);
    r = await rest(t, 'POST', 'user_challenges', { user_id: uid, challenge_id: r.json[0].id, status: 'active', visibility: 'private', start_date: day(0), deadline: day(29) });
    if (r.status !== 201) throw new Error('uc ' + r.text);
    return r.json[0].id;
  }
  const verify = async (t, uid, title, o) => {
    const id = await challenge(t, uid, title, o);
    psql(`insert into progress_logs (user_challenge_id, user_id, amount, logged_on) values ('${id}', '${uid}', 1, '${day(0)}')`);
    const r = await rpc(t, 'complete_challenge', { p_user_challenge_id: id });
    if (r.status >= 300) throw new Error('complete ' + r.text);
    return id;
  };
  const openPillar = async (p) => { await page.goto(B + '/journey/' + p); await page.waitForSelector(`[data-pillar-page="${p}"]`); };

  // ───────────── from My Journey to a pillar
  await page.goto(B + '/journey'); await page.waitForSelector('[data-pillar-link]');
  check('My Journey links to all six pillars', (await page.locator('[data-pillar-link]').count()) === 6);
  await page.click('[data-pillar-link="body"]'); await page.waitForSelector('[data-pillar-page="body"]');
  check('the pillar page shows the name and score', /Physical/.test(await text('h1')) && (await text('[data-pillar-score]')).replace(/\s+/g, '') === '20/100');
  check('a score of 20 is the Foundation stage', (await text('[data-pillar-rank]')) === 'Foundation');
  check('milestones reached and ahead are marked', (await page.locator('[data-milestone="reached"]').count()) === 2 && (await page.locator('[data-milestone="ahead"]').count()) === 4);
  let t = await text('[data-pillar-next]');
  check('it says how far the next stage is', /5 more points to Momentum/.test(t), t);
  check('with nothing verified the numbers are zero', (await text('[data-stat="verified"]')) === '0' && (await text('[data-stat="points"]')) === '0' && /Nothing verified here yet/.test(await text('[data-pillar-analytics]')));
  check('with nothing active it offers a start, with AI needing approval', /Nothing active builds Physical yet/.test(await text('[data-pillar-raise]')) && /nothing begins until you approve it/.test(await text('[data-pillar-raise]')));
  check('the tree has three paths of three skills', (await page.locator('[data-skill-tree] [data-branch]').count()) === 3 && (await page.locator('[data-skill]').count()) === 9);
  check('with no points every first step waits and the rest are locked', (await page.locator('[data-skill][data-state="short"]').count()) === 3 && (await page.locator('[data-skill][data-state="locked"]').count()) === 6 && (await text('[data-skill-points]')) === '0');
  const loudP = await page.evaluate((rgb) => [...document.querySelectorAll('main *:not([data-pillar-fill])')].filter(e => { const c = getComputedStyle(e); return rgb.includes(c.color) || rgb.includes(c.backgroundColor) || rgb.includes(c.borderTopColor); }).length, ['rgb(242, 184, 75)', 'rgb(255, 122, 102)', 'rgb(164, 139, 255)', 'rgb(79, 209, 232)', 'rgb(255, 126, 182)', 'rgb(74, 222, 128)']);
  check('on the pillar page colour is on progress only', loudP === 0 && (await page.locator('main [data-pillar-fill=body]').count()) >= 1, loudP);
  let r = await rpc(tok, 'unlock_skill', { p_skill: 'body_move_1' });
  check('a skill cannot be unlocked without points', r.status >= 400 && /needs 1 skill point;/.test(r.text) && psql(`select count(*) from user_skills where user_id='${U}'`) === '0', r.text);
  r = await rest(tok, 'POST', 'user_skills', { user_id: U, skill_id: 'body_move_1' });
  check('skills cannot be written directly', r.status >= 400 && psql(`select count(*) from user_skills where user_id='${U}'`) === '0', r.status);
  const resp = await page.goto(B + '/journey/money');
  check('an unknown pillar is not found', /could not be found|not found|404/i.test(await page.locator('body').innerText()), resp.status());

  // ───────────── verified work earns points
  const run = await verify(tok, U, 'One long run');
  await openPillar('body');
  check('a self-verified challenge earns one skill point', (await text('[data-skill-points]')) === '1' && psql(`select skill_points_earned('${U}', 'body')`) === '1');
  check('the first steps are now available', (await page.locator('[data-skill][data-state="available"]').count()) === 3);
  check('analytics count it', (await text('[data-stat="verified"]')) === '1' && Number(await text('[data-stat="points"]')) >= 1 && /One long run/.test(await text('[data-pillar-history]')) && /Self-verified/.test(await text('[data-pillar-history]')));
  check('the chart covers twelve weeks', (await page.locator('[data-pillar-weeks] > span').count()) === 12);
  check('the score moved with the verification', Number((await text('[data-pillar-score]')).split('/')[0]) === Number(psql(`select score from pillar_scores where user_id='${U}' and pillar='body'`)) && Number(psql(`select score from pillar_scores where user_id='${U}' and pillar='body'`)) > 20);
  await page.screenshot({ path: OUT + '15-pillar.png', fullPage: true });
  await page.click('[data-skill="body_recover_1"]');
  t = await text('[data-skill-detail]');
  check('choosing a skill explains it', /Sleep Keeper/.test(t) && /You protect your sleep/.test(t) && /Recover · step 1 of 3/i.test(t), t);
  await page.click('[data-skill-unlock]');
  await page.waitForSelector('[data-skill="body_recover_1"][data-state="unlocked"]');
  check('unlocking is stored and spends the point', psql(`select skill_id from user_skills where user_id='${U}'`) === 'body_recover_1' && (await text('[data-skill-points]')) === '0');
  check('the next step in that path opens, the other paths wait', (await page.getAttribute('[data-skill="body_recover_2"]', 'data-state')) === 'short' && (await page.getAttribute('[data-skill="body_move_1"]', 'data-state')) === 'short' && (await page.getAttribute('[data-skill="body_recover_3"]', 'data-state')) === 'locked');
  r = await rpc(tok, 'unlock_skill', { p_skill: 'body_recover_1' });
  check('a skill is unlocked once', r.status >= 400 && /already unlocked/.test(r.text), r.text);
  r = await rpc(tok, 'unlock_skill', { p_skill: 'body_move_3' });
  check('steps unlock in order', r.status >= 400 && /unlock the skill before it first/.test(r.text), r.text);
  r = await rpc(tok, 'unlock_skill', { p_skill: 'nope_nothing' });
  check('an unknown skill is refused', r.status >= 400 && /not found/.test(r.text), r.text);

  // ───────────── proof counts double; two pillars count in both; points cannot be spent twice
  psql(`update verifications set level = 'proof' where user_challenge_id='${run}'`);
  check('a challenge verified with proof earns two', psql(`select skill_points_earned('${U}', 'body')`) === '2');
  await verify(tok, U, 'Read and walk', { pillars: ['body', 'mind'] });
  check('a challenge in two pillars counts in both', psql(`select skill_points_earned('${U}', 'body') || '|' || skill_points_earned('${U}', 'mind') || '|' || skill_points_earned('${U}', 'wealth')`) === '3|1|0');
  // 3 earned, 1 spent: two points left. Two tier-2 requests at once must not both succeed... recover_2 costs 2.
  const both = await Promise.all([rpc(tok, 'unlock_skill', { p_skill: 'body_recover_2' }), rpc(tok, 'unlock_skill', { p_skill: 'body_move_1' }), rpc(tok, 'unlock_skill', { p_skill: 'body_fuel_1' })]);
  const spent = Number(psql(`select skill_points_spent('${U}', 'body')`));
  check('requests at the same moment never overspend', spent <= 3 && both.filter(x => x.status < 300).length >= 1, both.map(x => x.status).join() + ' spent ' + spent);
  r = await rpc(tok, 'my_skill_tree', { p_pillar: 'body' });
  check('the tree reports earned, spent and what is left', r.json.earned === 3 && r.json.spent === spent && r.json.available === 3 - spent && r.json.skills.length === 9, JSON.stringify(r.json).slice(0, 120));
  check('skills change no XP and no score', psql(`select count(*) from xp_events where user_id='${U}' and reason ilike '%skill%'`) === '0');

  // ───────────── other people
  const octx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const op = await octx.newPage();
  const email2 = `p15b_${stamp}@example.com`; const V = await signup(op, email2, 'Other'); const tok2 = await token(email2);
  r = await rpc(tok2, 'my_skill_tree', { p_pillar: 'body' });
  check('another person starts with an empty tree', r.json.earned === 0 && r.json.skills.every(s => !s.unlocked_at));
  r = await rest(tok2, 'GET', 'user_skills?select=skill_id');
  check('unlocked skills are private to their owner', r.status === 200 && r.json.length === 0);
  r = await rpc(tok2, 'skill_points_earned', { p_user: U, p_pillar: 'body' });
  check('the point counter is not callable from the app', r.status >= 400, r.status);
  r = await fetch(`${API}/rest/v1/rpc/my_pillar_journey`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_pillar: 'body' }) });
  check('signed-out visitors get nothing', r.status >= 400, r.status);

  // ───────────── the level gate and the other pillars
  psql(`update pillar_scores set score = 3 where user_id='${U}' and pillar='spirit'`);
  await openPillar('spirit');
  t = await text('[data-pillar-next]');
  check('a pillar holding the next level back says so', /needs 10 here/.test(t) && /7 more points to Foundation/.test(t), t);
  check('each pillar has its own tree', /Quiet Minutes/.test(await text('[data-skill-tree]')) && (await text('[data-pillar-rank]')) === 'Starting out');
  await page.click('nav[aria-label="Other pillars"] a >> nth=1'); await page.waitForSelector('[data-pillar-page="heart"]');
  check('pillars are linked to each other', /Social & Emotional/.test(await text('h1')));
  await page.goto(B + '/journey'); await page.waitForSelector('[data-pillar-link="body"]');
  check('My Journey shows skills unlocked per pillar', new RegExp(`${psql(`select count(*) from user_skills where user_id='${U}'`)} of 9 skills`).test(await text('[data-pillar-link="body"]')), await text('[data-pillar-link="body"]'));

  // ───────────── phone
  const mctx = await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState() }); const mp = await mctx.newPage();
  await mp.goto(B + '/journey/body'); await mp.waitForSelector('[data-skill-tree]');
  check('the pillar page fits a phone', (await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
  check('on a phone every skill is a comfortable tap target', (await mp.evaluate(() => [...document.querySelectorAll('[data-skill]')].every(b => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.width >= 60; }))));
  check('on a phone every skill stays inside its card', (await mp.evaluate(() => { const card = document.querySelector('[data-pillar-skills]').getBoundingClientRect(); return [...document.querySelectorAll('[data-skill]')].every(b => { const r = b.getBoundingClientRect(); return r.left >= card.left && r.right <= card.right - 8; }); })));
  check('on a phone no skill name is cut off', (await mp.evaluate(() => [...document.querySelectorAll('[data-skill] > span:last-child')].every(e => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1))));
  await mp.tap('[data-skill="body_fuel_2"]');
  check('tapping a skill on a phone shows its detail', /Kitchen Regular/.test(await mp.locator('[data-skill-detail]').innerText()));
  await mp.locator('[data-pillar-skills]').screenshot({ path: OUT + '15-skills-phone.png' });

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('CRASH ' + e.stack); process.exit(1); });
