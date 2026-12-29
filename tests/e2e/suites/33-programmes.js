// 30-day programmes. A programme is a ready-made path of four weeks for one pillar: the person
// sees every step, chooses a pace, may leave steps out, and starts it once. Each step is an
// ordinary challenge of their own. The next week opens when this week's steps are verified.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && x !== undefined && x !== null ? ' :: ' + String(x).slice(0, 500) : '')); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { let v = false; try { v = await fn(); } catch {} if (v) return v; if (Date.now() > end) return false; await sleep(250); } };
const first = (e) => String((e && e.message) || e).split('\n')[0];
const part = async (name, fn) => { try { await fn(); } catch (e) { check(name + ': every step ran', false, first(e)); } };
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, p, body) => { const r = await fetch(`${API}/rest/v1/${p}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch {} return { status: r.status, data, text }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const said = (r) => (r.data && r.data.message) || r.text;
const stamp = String(Date.now()).slice(-7);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const person = async (tag, name, locale = 'en-US', opts = {}) => {
    const ctx = await browser.newContext(opts.mobile ? { ...devices['Pixel 7'], locale } : { viewport: { width: 1280, height: 900 }, locale });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    const email = `${tag}33${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding', { timeout: 60000 });
    const id = psql(`select id from auth.users where email='${email}'`);
    if (!opts.onboarding) psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', locale='${locale.slice(0, 2)}' where id='${id}'`);
    return { ctx, page, email, id, name, tok: await token(email) };
  };
  const run = (id) => psql(`select coalesce((select status || '|' || week || '|' || pace from user_programmes where user_id='${id}' order by started_at desc limit 1), 'none')`);
  // The person's running steps, as "title=target unit", in order.
  const running = (id) => psql(`select coalesce(string_agg(c.title || '=' || c.target_value::int || ' ' || c.unit, '; ' order by s.week, s.position), '') from user_challenges uc join challenges c on c.id = uc.challenge_id join programme_steps s on s.id = uc.programme_step_id where uc.user_id='${id}' and uc.status='active'`);
  const stepOf = (id, title) => psql(`select uc.id from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.user_id='${id}' and c.title='${title.replace(/'/g, "''")}' and uc.user_programme_id is not null order by uc.created_at desc limit 1`);
  // Does the work of a step and completes it, as the person would: log the target, then complete.
  const finish = async (who, title) => {
    const uc = stepOf(who.id, title);
    psql(`insert into progress_logs (user_challenge_id, user_id, amount) select '${uc}', '${who.id}', c.target_value from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.id='${uc}'`);
    return rpc(who.tok, 'complete_challenge', { p_user_challenge_id: uc });
  };
  const finishAll = async (who) => { const titles = psql(`select coalesce(string_agg(c.title, '|'), '') from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.user_id='${who.id}' and uc.status='active' and uc.user_programme_id is not null`).split('|').filter(Boolean); for (const title of titles) await finish(who, title); return titles.length; };
  const xp = (id) => Number(psql(`select xp from profiles where id='${id}'`));
  const notes = (id) => psql(`select coalesce(string_agg(title, ' | ' order by created_at), '') from notifications where user_id='${id}'`);

  const ana = await person('ana', 'Ana');
  const ben = await person('ben', 'Ben');
  const p = ana.page;

  // ───────────────────────────── what is on offer ─────────────────────────────
  await part('the list', async () => {
    check('six programmes are installed, one for each pillar, four weeks each', psql(`select count(*) || '|' || count(distinct pillar) from programmes where active and follows is null`) === '6|6' && psql(`select count(*) from (select programme_id from programme_steps group by programme_id having count(distinct due_week) = 4) x`) === '12');
    check('each has a second month on the same pillar, kept back until the first is finished', psql(`select count(*) from programmes s join programmes f on f.id = s.follows and f.pillar = s.pillar where s.active`) === '6');
    check('every step is small enough to be verified by the person’s own record', psql(`select count(*) from programme_steps where difficulty > 2 or target_value > duration_days`) === '0');
    await p.goto(B + '/dashboard'); await p.waitForSelector('[data-mission-hero]');
    check('Mission Control says that programmes exist, in one line', (await p.locator('[data-programme-offer]').count()) === 1 && /30-day programme/.test(await p.locator('[data-programme-offer]').innerText()));
    await p.locator('[data-programme-offer]').click(); await p.waitForSelector('[data-programme-list]');
    check('Challenges has a Programmes tab listing all six', /tab=programmes/.test(p.url()) && (await p.locator('[data-programme]').count()) === 6 && (await p.locator('nav[aria-label="Challenge lists"] a[aria-current=page]').innerText()).trim() === 'Programmes');
    check('each one names its pillar and its length', /Financial/.test(await p.locator('[data-programme=know_your_money]').innerText()) && /30 days · 7 steps/.test(await p.locator('[data-programme=know_your_money]').innerText()));
    await p.screenshot({ path: OUT + '33-programmes.png', fullPage: true });
    await p.goto(B + '/programmes'); await p.waitForSelector('[data-programme-list]');
    check('/programmes leads to the same list', /tab=programmes/.test(p.url()));
  });

  // ───────────────────────────── before starting ─────────────────────────────
  await part('before starting', async () => {
    await p.locator('[data-programme=move_every_day] a').click(); await p.waitForSelector('[data-programme-page=move_every_day][data-programme-state=open]');
    const text = await p.locator('main').innerText();
    check('the whole programme is shown before anything begins', ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Walk for ten minutes', 'Set one personal best', 'After thirty days:'].every((s) => text.includes(s)) && (await p.locator('[data-step]').count()) === 5, text.slice(0, 200));
    check('nothing has started by looking', run(ana.id) === 'none' && running(ana.id) === '');
    const target = () => p.locator('[data-week="1"] [data-step-target]').innerText();
    check('the steady pace is the programme as written', /^4 walks/.test(await target()), await target());
    await p.locator('[data-pace=gentle]').check({ force: true });
    check('a gentle pace asks for fewer days', /^3 walks/.test(await target()), await target());
    await p.locator('[data-pace=strong]').check({ force: true });
    check('a strong pace asks for more', /^5 walks/.test(await target()), await target());
    // Leaving steps out: every week keeps one.
    await p.locator('[data-week="1"] [data-step] input[type=checkbox]').click();
    check('a week cannot be emptied', /Keep at least one step in every week/.test(await p.locator('main').innerText()) && (await p.locator('[data-week="1"] [data-step]').getAttribute('data-step-kept')) === 'yes');
    await p.locator('[data-week="4"] [data-step]:has-text("Set one personal best") input[type=checkbox]').uncheck();
    check('a step can be left out where the week keeps another', (await p.locator('[data-week="4"] [data-step][data-step-kept=no]').count()) === 1);
    await p.screenshot({ path: OUT + '33-programme-before.png', fullPage: true });
  });

  // ───────────────────────────── starting, and the weeks ─────────────────────────────
  await part('running a programme', async () => {
    const before = xp(ana.id);
    await p.locator('[data-start-programme]').click(); await p.waitForSelector('[data-programme-page][data-programme-state=active]');
    check('starting opens week 1 only, at the pace chosen', run(ana.id) === 'active|1|strong' && running(ana.id) === 'Walk for ten minutes=5 walks', running(ana.id));
    check('starting gives no points', xp(ana.id) === before);
    check('the page shows where the person is', /Week 1 of 4/.test(await p.locator('[data-programme-progress]').innerText()) && /0 of 4 steps verified/.test(await p.locator('[data-programme-progress]').innerText()) && (await p.locator('[data-week="1"]').getAttribute('data-week-state')) === 'current' && (await p.locator('[data-week="2"]').getAttribute('data-week-state')) === 'ahead' && (await p.locator('[data-step-state=left-out]').count()) === 1, await p.locator('[data-programme-progress]').innerText());
    const uc = stepOf(ana.id, 'Walk for ten minutes');
    await p.locator('[data-week="1"] [data-step-link]').click(); await p.waitForURL(`**/challenges/${uc}`);
    check('a step is one of the person’s own challenges, and says which programme it belongs to', /Move every day/.test(await p.locator('[data-challenge-programme]').innerText()) && /Week 1/.test(await p.locator('[data-challenge-programme]').innerText()));
    check('the step is private and self-verified', psql(`select uc.visibility || '|' || c.verification_level || '|' || c.source from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.id='${uc}'`) === 'private|self|template');

    let r = await rpc(ana.tok, 'complete_challenge', { p_user_challenge_id: uc });
    check('a step cannot be completed before its work is done', r.status >= 400 && /target has not been reached/.test(said(r)) && run(ana.id) === 'active|1|strong', said(r));
    r = await finish(ana, 'Walk for ten minutes');
    check('verifying week 1 opens week 2', r.status < 300 && run(ana.id) === 'active|2|strong' && running(ana.id) === 'Walk for twenty minutes=5 walks', run(ana.id) + ' ' + running(ana.id));
    check('points come from the verified step, as for any challenge', xp(ana.id) > before, xp(ana.id));
    check('the person is told the next week is open', /Week 2 of “Move every day” is open/.test(notes(ana.id)), notes(ana.id));
    await p.goto(B + '/dashboard'); await p.waitForSelector('[data-programme-card=move_every_day]');
    check('Mission Control shows the programme and the week', /Week 2 of 4/.test(await p.locator('[data-programme-card]').innerText()) && /1 of 4 steps verified/.test(await p.locator('[data-programme-card]').innerText()) && (await p.locator('[data-programme-offer]').count()) === 0, await p.locator('[data-programme-card]').innerText());
    await p.screenshot({ path: OUT + '33-dashboard.png', fullPage: true });

    // one programme at a time
    r = await rpc(ana.tok, 'start_programme', { p_programme: 'quiet_ten', p_pace: 'steady', p_skip: [] });
    check('a second programme cannot be started while one runs', r.status >= 400 && /already on a programme/.test(said(r)), said(r));
    await p.goto(B + '/programmes/quiet_ten'); await p.waitForSelector('[data-programme-page=quiet_ten]');
    check('another programme’s page says so, and still shows its steps', /You are on “Move every day”/.test(await p.locator('main').innerText()) && (await p.locator('[data-start-programme]').count()) === 0 && /Serve someone/.test(await p.locator('main').innerText()));

    // a closed step: the programme waits
    const w2 = stepOf(ana.id, 'Walk for twenty minutes');
    psql(`set session_replication_role = replica; update user_challenges set status='abandoned' where id='${w2}'; set session_replication_role = default;`);
    await p.goto(B + '/programmes/move_every_day'); await p.waitForSelector('[data-step-state=closed]');
    check('closing a step does not end the programme or move it on', run(ana.id) === 'active|2|strong' && /The programme waits/.test(await p.locator('[data-step-state=closed]').innerText()));
    await p.locator('[data-retry-step]').click(); await p.waitForSelector('[data-week="2"] [data-step-state=running]');
    check('the step can be started again', running(ana.id) === 'Walk for twenty minutes=5 walks' && stepOf(ana.id, 'Walk for twenty minutes') !== w2);
    r = await rpc(ana.tok, 'retry_programme_step', { p_step: psql(`select programme_step_id from user_challenges where id='${w2}'`) });
    check('a step that is running cannot be started twice', r.status >= 400 && /already running or done/.test(said(r)), said(r));
    r = await rpc(ana.tok, 'retry_programme_step', { p_step: psql(`select id from programme_steps where programme_id='move_every_day' and week=4 and position=1`) });
    check('a step from a later week cannot be opened early', r.status >= 400 && /not open yet/.test(said(r)), said(r));

    await finishAll(ana); // week 2
    await finishAll(ana); // week 3
    check('week after week, only the current week runs', run(ana.id) === 'active|4|strong' && running(ana.id) === 'A full week of sessions=5 sessions', run(ana.id) + ' ' + running(ana.id));
    await p.goto(B + '/programmes/move_every_day'); await p.waitForSelector('[data-week="4"][data-week-state=current]');
    await p.screenshot({ path: OUT + '33-programme-running.png', fullPage: true });
    await finishAll(ana); // week 4: the step that was left out is not asked for
    check('finishing week 4 finishes the programme', run(ana.id) === 'completed|4|strong', run(ana.id));
    check('the programme’s badge is earned once', psql(`select count(*) from user_badges where user_id='${ana.id}' and badge_id='programme_move_every_day'`) === '1');
    check('the person is told, and nothing is left running', /Programme finished: Move every day/.test(notes(ana.id)) && running(ana.id) === '', notes(ana.id));
    await p.goto(B + '/programmes/move_every_day'); await p.waitForSelector('[data-programme-page][data-programme-state=finished]');
    check('the page becomes a short record with what could come next', /You finished this programme on/.test(await p.locator('[data-programme-finished]').innerText()) && /4 steps verified/.test(await p.locator('[data-programme-finished]').innerText()) && (await p.locator('[data-programme-next] a').count()) === 2 && /Stronger every week/.test(await p.locator('[data-programme-next] a').first().innerText()), await p.locator('[data-programme-next]').innerText());
    await p.goto(B + '/challenges?tab=programmes'); await p.waitForSelector('[data-programme-list]');
    check('the list marks it finished', (await p.locator('[data-programme=move_every_day]').getAttribute('data-programme-state')) === 'finished');
    check('the list now offers the second month of the pillar just finished, and only that one', (await p.locator('[data-programme]').count()) === 7 && (await p.locator('[data-programme=stronger_every_week]').count()) === 1, (await p.locator('[data-programme]').evaluateAll((els) => els.map((e) => e.getAttribute('data-programme')))).join(','));
    await p.goto(B + '/dashboard'); await p.waitForSelector('[data-mission-hero]');
    check('Mission Control offers the second month in one line, and nothing else about programmes', (await p.locator('[data-programme-offer], [data-programme-card]').count()) === 0 && (await p.locator('[data-programme-next=stronger_every_week]').count()) === 1 && /second month/i.test(await p.locator('[data-programme-next]').innerText()), await p.locator('[data-programme-next]').innerText().catch(() => 'none'));
    await p.goto(B + '/programmes/stronger_every_week'); await p.waitForSelector('[data-programme-page]');
    check('the second month can be started by the person who finished the first', (await p.locator('[data-start-programme]').count()) === 1 && (await p.locator('[data-programme-second]').count()) === 0);
    const tried = psql(`begin; select set_config('request.jwt.claims', '{"sub":"${ana.id}","role":"authenticated"}', true); select 'started:' || public.start_programme('stronger_every_week', 'steady', '{}'); rollback;`);
    check('and the database lets them start it', /started:[0-9a-f-]{36}/.test(tried), tried);
    let refusal = '';
    try { psql(`begin; select set_config('request.jwt.claims', '{"sub":"${ana.id}","role":"authenticated"}', true); select public.start_programme('own_my_evenings', 'steady', '{}'); rollback;`); } catch (e) { refusal = String(e.stderr || e.message); }
    check('a second month whose first is not finished is refused by the database', /finish the first programme/.test(refusal), refusal.slice(0, 200));
    await p.goto(B + '/programmes/own_my_evenings'); await p.waitForSelector('[data-programme-page]');
    check('its page says what has to be finished first, with no start button', (await p.locator('[data-start-programme]').count()) === 0 && /Own my mornings/.test(await p.locator('[data-programme-second]').innerText()));
  });

  // ───────────────────────────── money and books ─────────────────────────────
  await part('programmes that use Money and the Library', async () => {
    let r = await rpc(ben.tok, 'start_programme', { p_programme: 'read_one_book', p_pace: 'gentle', p_skip: [] });
    check('a programme starts through the database rule too', r.status < 300 && run(ben.id) === 'active|1|gentle', said(r));
    check('“Read one book” opens the book for the whole month beside week 1', running(ben.id) === 'Finish one book=1 book; Begin your book=3 reading days', running(ben.id));
    const book = stepOf(ben.id, 'Finish one book');
    await ben.page.goto(B + `/challenges/${book}`); await ben.page.waitForSelector('[data-challenge-books=book]');
    check('the book step hands over books to choose from', (await ben.page.locator('[data-suggested-book]').count()) >= 6);
    await finish(ben, 'Begin your book');
    check('week 2 opens while the book is still being read', run(ben.id) === 'active|2|gentle' && /Finish one book=1 book; Read most days=3 reading days/.test(running(ben.id)), running(ben.id));
    r = await rpc(ben.tok, 'leave_programme');
    check('leaving keeps the running steps as the person’s own challenges', r.status < 300 && run(ben.id) === 'left|2|gentle' && psql(`select count(*) from user_challenges where user_id='${ben.id}' and status='active'`) === '2');
    await finish(ben, 'Read most days');
    check('a step finished after leaving does not move a programme', run(ben.id) === 'left|2|gentle' && psql(`select count(*) from user_challenges where user_id='${ben.id}' and status='active'`) === '1');
    r = await rpc(ben.tok, 'leave_programme');
    check('there is nothing to leave twice', r.status >= 400 && /not on a programme/.test(said(r)));

    r = await rpc(ben.tok, 'start_programme', { p_programme: 'know_your_money', p_pace: 'steady', p_skip: [] });
    const money = stepOf(ben.id, 'Record what you spend');
    check('“Know your money” starts with recording days', r.status < 300 && running(ben.id).includes('Record what you spend=4 days'), running(ben.id));
    psql(`insert into money_entries (user_id, kind, amount, category, spent_on) values ('${ben.id}', 'expense', 1500, 'food', current_date)`);
    check('a day recorded in Money counts on the step by itself', await until(() => psql(`select progress::int from user_challenges where id='${money}'`) === '1'), psql(`select progress from user_challenges where id='${money}'`));
  });

  // ───────────────────────────── rules ─────────────────────────────
  await part('rules', async () => {
    const eve = await person('eve', 'Eve');
    const steps = psql(`select string_agg(id::text, ',') from programme_steps where programme_id='quiet_ten' and due_week=1`).split(',');
    let r = await rpc(eve.tok, 'start_programme', { p_programme: 'quiet_ten', p_pace: 'steady', p_skip: steps });
    check('the database refuses a programme with an empty week', r.status >= 400 && /keep at least one step in every week/.test(said(r)) && run(eve.id) === 'none', said(r));
    r = await rpc(eve.tok, 'start_programme', { p_programme: 'quiet_ten', p_pace: 'sprint', p_skip: [] });
    check('and a pace that does not exist', r.status >= 400 && /choose a pace/.test(said(r)), said(r));
    r = await rpc(eve.tok, 'start_programme', { p_programme: 'nothing_here', p_pace: 'steady', p_skip: [] });
    check('and a programme that does not exist', r.status >= 400 && /not available/.test(said(r)), said(r));
    psql(`update programmes set premium = true where id='own_my_mornings'; insert into premium_plans (name, months, price, currency) values ('Test plan 33', 1, 1000, 'AOA'); update premium_config set enabled = true;`);
    r = await rpc(eve.tok, 'start_programme', { p_programme: 'own_my_mornings', p_pace: 'steady', p_skip: [] });
    const refused = r.status >= 400 && /part of premium/.test(said(r));
    await eve.page.goto(B + '/programmes/own_my_mornings'); await eve.page.waitForSelector('[data-programme-page]');
    check('a premium programme is not started without premium, and the page says so', refused && /part of premium/.test(await eve.page.locator('main').innerText()) && (await eve.page.locator('[data-start-programme]').count()) === 0, said(r));
    psql(`update programmes set premium = false where id='own_my_mornings'; update premium_config set enabled = false; delete from premium_plans where name = 'Test plan 33';`);
    r = await rest(eve.tok, 'POST', 'user_programmes', { user_id: eve.id, programme_id: 'quiet_ten' });
    check('a programme cannot be written directly', r.status >= 400 && run(eve.id) === 'none', r.status);
    r = await rest(eve.tok, 'PATCH', `programme_steps?programme_id=eq.quiet_ten`, { target_value: 1 });
    check('nor can its steps be changed by a member', (r.status >= 400 || (Array.isArray(r.data) && r.data.length === 0)) && psql(`select max(target_value)::int from programme_steps where programme_id='quiet_ten'`) === '6', r.status);
    r = await rest(eve.tok, 'GET', `user_programmes?select=id`);
    check('a person reads only their own programme', Array.isArray(r.data) && r.data.length === 0, r.text.slice(0, 120));
    r = await rpc(eve.tok, 'admin_save_programme', { p_id: 'quiet_ten', p_title: 'Hacked title', p_summary: 'xxxxxxxxxxxx', p_outcome: 'xxxxxxxxxxxx', p_active: false, p_premium: false });
    check('only an admin can edit a programme', r.status >= 400 && psql(`select title from programmes where id='quiet_ten'`) === 'A quiet ten minutes', r.status);
    r = await rest(null, 'GET', 'programmes?select=id');
    check('signed-out visitors have no access to the programme tables at all', psql(`select count(*) from information_schema.role_table_grants where grantee='anon' and table_name in ('programmes','programme_steps','user_programmes')`) === '0');
    check('signed-out visitors see no programmes', r.status >= 400 || (Array.isArray(r.data) && r.data.length === 0), r.status);
    await eve.ctx.close();
  });

  // ───────────────────────────── together ─────────────────────────────
  await part('with a squad', async () => {
    const cy = await person('cy', 'Cy'), dee = await person('dee', 'Dee');
    const squad = psql(`with s as (insert into squads (name, created_by) values ('Squad ${stamp}', '${cy.id}') returning id) select id from s`);
    psql(`insert into squad_members (squad_id, user_id, role) values ('${squad}', '${cy.id}', 'admin'), ('${squad}', '${dee.id}', 'member')`);
    await rpc(cy.tok, 'start_programme', { p_programme: 'closer_to_my_people', p_pace: 'steady', p_skip: [] });
    await cy.page.goto(B + '/programmes/closer_to_my_people'); await cy.page.waitForSelector('[data-programme-squad]');
    await cy.page.locator('[data-invite-squad]').click();
    await cy.page.waitForSelector('text=1 squad mate was told');
    check('a person can tell their squad they began', /Cy started “Closer to my people”/.test(notes(dee.id)), notes(dee.id));
    const r = await rpc(cy.tok, 'invite_squad_to_programme');
    check('telling them twice does not notify twice', psql(`select count(*) from notifications where user_id='${dee.id}' and title like '%started%'`) === '1', said(r));
    await dee.page.goto(B + '/programmes/closer_to_my_people'); await dee.page.waitForSelector('[data-programme-start]');
    check('the mate sees who is on it before starting', /Cy from your squad is on this programme/.test(await dee.page.locator('[data-squad-here]').innerText()));
    await dee.page.locator('[data-start-programme]').click(); await dee.page.waitForSelector('[data-programme-state=active]');
    check('and sees them, and their week, once on it', /Cy/.test(await dee.page.locator('[data-squad-mate]').innerText()) && /Week 1 of 4/.test(await dee.page.locator('[data-squad-mate]').innerText()));
    const seen = await rpc(dee.tok, 'squad_programmes');
    check('squad mates see the programme and the week, nothing else', Array.isArray(seen.data) && seen.data.length === 1 && Object.keys(seen.data[0]).sort().join() === 'display_name,programme_id,started_at,user_id,username,week', JSON.stringify(seen.data).slice(0, 200));
    const out = await rpc(ana.tok, 'squad_programmes');
    check('someone outside the squad sees nobody', Array.isArray(out.data) && out.data.length === 0);
    await dee.page.locator('[data-leave-programme]').click(); await dee.page.locator('[data-leave-yes]').click();
    await dee.page.waitForSelector('[data-programme-state=open]');
    check('leaving from the page asks first, then leaves', run(dee.id) === 'left|1|steady');
    await cy.ctx.close(); await dee.ctx.close();
  });

  // ───────────────────────────── beginning with a programme ─────────────────────────────
  await part('onboarding', async () => {
    const neo = await person('neo', 'Neo', 'en-US', { onboarding: true, mobile: true });
    const q = neo.page;
    psql(`insert into onboarding_answers (user_id, generated_plan) values ('${neo.id}', '${JSON.stringify({ mission_statement: 'I am building a steady, generous life one small step at a time.', starting_scores: { wealth: 5, body: 6, mind: 7, spirit: 4, heart: 6, freedom: 3 }, challenges: [{ title: 'Walk 20 minutes', description: 'A daily walk.', pillars: ['body'], difficulty: 1, cadence: 'daily', target_value: 10, unit: 'walks', duration_days: 14, proof_type: 'reflection', verification_level: 'self', goal_link: 'Health' }] }).replace(/'/g, "''")}') on conflict (user_id) do update set generated_plan = excluded.generated_plan`);
    await q.goto(B + '/onboarding'); await q.waitForSelector('[data-begin-with]');
    check('the plan offers two ways to begin, with starter challenges chosen', (await q.locator('[data-begin=challenges]').getAttribute('aria-checked')) === 'true' && (await q.locator('[data-begin-programmes]').count()) === 0 && /Walk 20 minutes/.test(await q.locator('main').innerText()));
    await q.locator('[data-begin=programme]').click();
    check('choosing a programme lists all six and shows the weeks of the one chosen', (await q.locator('[data-begin-programme]').count()) === 6 && (await q.locator('[data-begin-weeks]').count()) === 1 && /Week 4:/.test(await q.locator('[data-begin-weeks]').innerText()));
    await q.locator('[data-begin-programme=quiet_ten]').click();
    check('the weeks follow the choice', /Serve someone/.test(await q.locator('[data-begin-weeks]').innerText()));
    await q.screenshot({ path: OUT + '33-onboarding-phone.png', fullPage: true });
    await q.locator('[data-accept-plan]').click(); await q.waitForURL('**/dashboard**', { timeout: 30000 });
    check('accepting starts the programme in place of the starter challenges', run(neo.id) === 'active|1|steady' && running(neo.id) === 'Ten quiet minutes=4 quiet times' && psql(`select count(*) from user_challenges where user_id='${neo.id}'`) === '1', running(neo.id));
    check('and finishes onboarding with the mission and the starting line', psql(`select (onboarding_completed_at is not null) || '|' || (mission_statement like 'I am building%') from profiles where id='${neo.id}'`) === 'true|true' && psql(`select score from pillar_scores where user_id='${neo.id}' and pillar='spirit'`) === '4');
    await q.waitForSelector('[data-programme-card=quiet_ten]');
    await q.screenshot({ path: OUT + '33-dashboard-phone.png', fullPage: true });
    check('nothing runs sideways on a phone', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await q.goto(B + '/programmes/quiet_ten'); await q.waitForSelector('[data-programme-state=active]');
    check('the programme page fits a phone', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await q.screenshot({ path: OUT + '33-programme-phone.png', fullPage: true });
    await neo.ctx.close();
  });

  // ───────────────────────────── Portuguese ─────────────────────────────
  await part('in Portuguese', async () => {
    const rui = await person('rui', 'Rui', 'pt-PT');
    const q = rui.page;
    await q.goto(B + '/challenges?tab=programmes'); await q.waitForSelector('[data-programme-list]');
    let text = await q.locator('main').innerText();
    check('the list is in Portuguese', ['Programas', 'Conhece o teu dinheiro', 'Mexe-te todos os dias', 'Lê um livro', 'Dez minutos de silêncio', 'Mais perto dos meus', 'As minhas manhãs', '30 dias · 7 passos'].every((s) => text.includes(s)) && !/Know your money|30 days/.test(text), text.slice(0, 300));
    await q.goto(B + '/programmes/know_your_money'); await q.waitForSelector('[data-programme-start]');
    text = await q.locator('main').innerText();
    check('so is a programme, its steps and its units', ['Semana 1', 'Regista o que gastas', '4 dias', 'O teu ritmo', 'Suave', 'Começar este programa', 'Ao fim de trinta dias:'].every((s) => text.includes(s)) && !/Record what you spend|Week 1|Gentle/.test(text), text.slice(0, 400));
    await q.locator('[data-start-programme]').click(); await q.waitForSelector('[data-programme-state=active]');
    text = await q.locator('main').innerText();
    check('and a running programme', ['Semana 1 de 4', 'estás aqui', 'Em conjunto', 'Sair deste programa'].every((s) => text.includes(s)), text.slice(0, 400));
    await finish(rui, 'Record what you spend');
    await q.goto(B + '/notifications'); await q.waitForSelector('h1');
    check('the notification about the next week is in Portuguese', /A semana 2 de “Conhece o teu dinheiro” está aberta/.test(await q.locator('main').innerText()), (await q.locator('main').innerText()).slice(0, 300));
    await rui.ctx.close();
  });

  // ───────────────────────────── admin ─────────────────────────────
  await part('admin', async () => {
    psql(`insert into platform_admins (user_id) values ('${ana.id}') on conflict do nothing`);
    await p.goto(B + '/admin/programmes'); await p.waitForSelector('[data-admin-programme=move_every_day]');
    check('admins see every programme with how many are on it and finished it', (await p.locator('[data-admin-programme]').count()) === 12 && (await p.locator('[data-admin-programme=move_every_day] [data-programme-count=completed]').innerText()).trim() === '1', await p.locator('[data-admin-programme=move_every_day] [data-programme-count=completed]').innerText());
    const step = psql(`select id from programme_steps where programme_id='own_my_mornings' and week=1`);
    const form = p.locator(`[data-admin-step="${step}"]`);
    await form.locator('[name=target]').fill('3');
    await form.locator('button[type=submit]').click();
    check('an admin can change a step', await until(() => psql(`select target_value::int from programme_steps where id='${step}'`) === '3'), psql(`select target_value from programme_steps where id='${step}'`));
    const fresh = await person('fay', 'Fay');
    await rpc(fresh.tok, 'start_programme', { p_programme: 'own_my_mornings', p_pace: 'steady', p_skip: [] });
    check('the change applies to people who start from now on', running(fresh.id) === 'Get up at the time you chose=3 mornings', running(fresh.id));
    const pf = p.locator('[data-admin-programme-form=own_my_mornings]');
    await pf.locator('[name=active]').uncheck(); await pf.locator('button[type=submit]').click();
    check('an admin can take a programme off the list', await until(() => psql(`select active from programmes where id='own_my_mornings'`) === 'f' || psql(`select active from programmes where id='own_my_mornings'`) === 'false'));
    await ben.page.goto(B + '/challenges?tab=programmes'); await ben.page.waitForSelector('[data-programme-list]');
    check('members no longer see it, and cannot start it', (await ben.page.locator('[data-programme]').count()) === 5 && (await rpc(ben.tok, 'leave_programme'), (await rpc(ben.tok, 'start_programme', { p_programme: 'own_my_mornings', p_pace: 'steady', p_skip: [] })).status >= 400));
    check('someone already on it keeps going', run(fresh.id) === 'active|1|steady');
    psql(`update programmes set active = true where id='own_my_mornings'; update programme_steps set target_value = 4 where id='${step}'; delete from platform_admins where user_id='${ana.id}'`);
    await p.goto(B + '/admin/programmes'); await p.waitForSelector('h1');
    check('the admin page is not shown to members', (await p.locator('[data-admin-programme]').count()) === 0);
    await fresh.ctx.close();
  });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
