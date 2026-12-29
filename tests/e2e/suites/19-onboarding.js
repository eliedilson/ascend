// The first five minutes: sign-up, the intro, the questions with ideas to tap, the draft plan, and the first-steps list.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 300) : '')); if (!c) fails++; };
const stamp = Date.now();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rpc = async (tok, fn, args = {}) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), 'Content-Type': 'application/json' }, body: JSON.stringify(args) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const PILLAR_RGB = ['rgb(242, 184, 75)', 'rgb(255, 122, 102)', 'rgb(164, 139, 255)', 'rgb(79, 209, 232)', 'rgb(255, 126, 182)', 'rgb(74, 222, 128)'];
const loud = (pg) => pg.evaluate((rgb) => [...document.querySelectorAll('main *:not([data-pillar-fill])')].filter(e => { const c = getComputedStyle(e); return rgb.includes(c.color) || rgb.includes(c.backgroundColor) || rgb.includes(c.borderTopColor); }).length, PILLAR_RGB);
const wide = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

(async () => {
  const browser = await chromium.launch();
  const open = async (opts) => { const c = await browser.newContext(opts); const pg = await c.newPage(); await pg.addLocatorHandler(pg.locator('dialog[open] button:has-text("Keep climbing")'), async (b) => { await b.click(); }); return pg; };
  const email = `ob_${stamp}@example.com`;
  const p = await open({ viewport: { width: 1280, height: 900 } });

  // ───────────── sign-up says what comes next
  await p.goto(B + '/signup');
  const steps = await p.locator('[data-signup-steps] li').allInnerTexts();
  check('sign-up shows the three things that happen next', steps.length === 3 && /your name/i.test(steps[0]) && /one thing/i.test(steps[1]) && /first challenge/i.test(steps[2]), steps.join(' | '));
  await p.goto(B + '/login');
  check('sign-in does not show them', (await p.locator('[data-signup-steps]').count()) === 0);
  await p.goto(B + '/signup'); await p.fill('#email', email); await p.fill('#password', 'correct-horse-9'); await p.click('button[type=submit]');
  await p.waitForURL('**/onboarding');
  const U = psql(`select id from auth.users where email='${email}'`);

  // ───────────── intro
  await p.waitForSelector('[data-onboarding-intro]');
  const intro = await p.locator('main').innerText();
  check('the intro says what ASCEND is for before asking anything', /Become everything you are capable of becoming/.test(await p.locator('[data-onboarding-intro] h1').innerText()) && /turn what you want from life into small challenges/.test(await p.locator('[data-purpose]').innerText()) && (await p.locator('[data-purpose-points] li').count()) === 3 && (await p.locator('[data-purpose-areas] li').count()) === 6);
  check('a new person sees the intro first', /get a full plan/.test(intro) && /three quick questions/i.test(intro) && /private/i.test(intro) && /saves as you go/i.test(intro), intro.slice(0, 120));
  check('the intro makes clear nothing starts without approval', /nothing starts until you approve/i.test(intro));
  check('no question counter on the intro', (await p.locator('[data-step-count]').count()) === 0);
  await p.screenshot({ path: OUT + '19-intro.png', fullPage: true });
  await p.click('button:has-text("Begin")');
  await p.waitForSelector('textarea');
  check('the first question follows, labelled by section, and there are only three', (await p.locator('[data-section]').innerText()).toLowerCase() === 'your direction' && /01 \/ 03/.test(await p.locator('[data-step-count]').innerText()), await p.locator('[data-step-count]').innerText());
  check('Continue is off until something is chosen or written', await p.locator('button[type=submit]').isDisabled());
  check('the first question is not marked optional', (await p.locator('[data-optional]').count()) === 0);

  // ───────────── ideas to tap
  await p.waitForSelector('button[aria-pressed]');
  check('the first question offers ideas to tap, above the box', (await p.locator('button[aria-pressed]').count()) >= 6 && /want most/i.test(await p.locator('h1').innerText()) && (await p.evaluate(() => document.querySelector('button[aria-pressed]').getBoundingClientRect().top < document.querySelector('textarea').getBoundingClientRect().top)));
  check('the keyboard is not called up before the person chooses to type', (await p.evaluate(() => document.activeElement?.tagName)) !== 'TEXTAREA');
  await p.click('button[aria-pressed]:has-text("Start my own business")'); await p.click('button[aria-pressed]:has-text("Travel more")');
  check('tapping ideas writes them into the answer', (await p.inputValue('textarea')) === 'Start my own business, Travel more', await p.inputValue('textarea'));
  check('a tapped idea shows as chosen', (await p.locator('button[aria-pressed]:has-text("Start my own business")').getAttribute('aria-pressed')) === 'true');
  await p.click('button[aria-pressed]:has-text("Start my own business")');
  check('tapping it again takes it back out', (await p.inputValue('textarea')) === 'Travel more');
  await p.locator('textarea').pressSequentially(', a clothing brand');
  await p.click('button[aria-pressed]:has-text("Learn a new skill")');
  check('ideas mix with the person’s own words', (await p.inputValue('textarea')) === 'Travel more, a clothing brand, Learn a new skill', await p.inputValue('textarea'));
  await p.screenshot({ path: OUT + '19-ideas.png' });
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  check('the answer with ideas is saved', psql(`select biggest_dreams from onboarding_answers where user_id='${U}'`) === 'Travel more, a clothing brand, Learn a new skill');

  // ───────────── leaving and coming back
  await p.reload(); await p.waitForSelector('#rating_body');
  check('coming back resumes at the same question, without the intro', (await p.locator('[data-onboarding-intro]').count()) === 0 && /02 \/ 03/.test(await p.locator('[data-step-count]').innerText()), await p.locator('[data-step-count]').innerText());
  check('the ratings step is the starting line, with muted icons', (await p.locator('[data-section]').innerText()).toLowerCase() === 'your starting line' && (await loud(p)) === 0);
  await p.locator('#rating_body').fill('3'); await p.click('button[type=submit]');
  await p.waitForSelector('#hours'); await p.locator('#hours').fill('6');
  check('the third question is the last: it builds the plan', /Build my plan/.test(await p.locator('button[type=submit]').innerText()) && /03 \/ 03/.test(await p.locator('[data-step-count]').innerText()));
  await p.click('button[type=submit]');
  await p.waitForSelector('text=Here’s where you begin', { timeout: 60000 });
  check('a plan is drafted from three answers, the rest left empty', psql(`select (generated_plan is not null)::text || ':' || coalesce(who_am_i, '') || coalesce(past_obstacles, '') from onboarding_answers where user_id='${U}'`) === 'true:');
  check('the mission is drawn from what the person wants', /travel more/i.test(await p.locator('textarea').first().inputValue()), await p.locator('textarea').first().inputValue());

  // ───────────── the optional questions, offered after the plan
  check('the draft offers a few more questions, as optional', /optional/i.test(await p.locator('[data-more-questions]').innerText()));
  await p.click('[data-more-questions] button');
  await p.waitForSelector('[data-optional]');
  check('they continue the count and are marked optional', /04 \/ 09/.test(await p.locator('[data-step-count]').innerText()) && /Skip/.test(await p.locator('button[type=submit]').innerText()), await p.locator('[data-step-count]').innerText());
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  check('a skipped question moves on and stays empty', /05 \/ 09/.test(await p.locator('[data-step-count]').innerText()) && psql(`select coalesce(who_i_become, '') from onboarding_answers where user_id='${U}'`) === '');
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  await p.waitForSelector('button[aria-pressed]');
  await p.click('button[aria-pressed]:has-text("Sales")');
  check('an answered one says Continue', /Continue/.test(await p.locator('button[type=submit]').innerText()));
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  check('and is saved', psql(`select skills_to_develop from onboarding_answers where user_id='${U}'`) === 'Sales');
  for (let i = 0; i < 2; i++) { await p.click('button[type=submit]'); await p.waitForTimeout(800); }
  await p.waitForSelector('button[aria-pressed]:has-text("Work gets busy")');
  await p.click('button[aria-pressed]:has-text("Work gets busy")');
  check('the last one is labelled as pace and builds the plan again', (await p.locator('[data-section]').innerText()).toLowerCase() === 'your pace' && /Build my plan/.test(await p.locator('button[type=submit]').innerText()));
  await p.waitForTimeout(3000);
  await p.click('button[type=submit]');
  await p.waitForSelector('text=Here’s where you begin', { timeout: 60000 });
  check('the plan is drafted again with the extra answers', psql(`select past_obstacles from onboarding_answers where user_id='${U}'`) === 'Work gets busy');
  check('the draft plan has no pillar colours', (await loud(p)) === 0, await loud(p));
  check('nothing has started before approval', psql(`select count(*) from user_challenges where user_id='${U}'`) === '0');
  await p.screenshot({ path: OUT + '19-review.png', fullPage: true });
  const kept = await p.locator('ul.space-y-3 > li').count();
  await p.click('button:has-text("Start my ascent")');
  await p.waitForURL('**/dashboard**', { timeout: 30000 });

  // ───────────── first steps on Mission Control
  await p.waitForSelector('[data-first-steps]');
  check('Mission Control greets a new person', /Welcome to ASCEND/.test(await p.locator('h1').innerText()));
  const state = async (pg = p) => (await pg.locator('[data-first-steps] [data-step]').evaluateAll((els) => els.map((e) => e.dataset.step + ':' + e.dataset.done))).join(' ');
  check('the list starts with mission and challenge done', (await state()) === 'mission:yes challenge:yes progress:no dream:no squad:no' && /2 of 5 done/.test(await p.locator('[data-first-steps]').innerText()), await state());
  check('the challenges approved are the ones started', psql(`select count(*) from user_challenges where user_id='${U}' and status='active'`) === String(kept));
  const nextUc = psql(`select id from user_challenges where user_id='${U}' and status='active' order by created_at limit 1`);
  check('the next step points at logging progress on a real challenge', (await p.locator('[data-step=progress] a').getAttribute('href')) === '/challenges/' + nextUc && /Do this next/.test(await p.locator('[data-step=progress]').innerText()) && (await p.locator('text=Do this next').count()) === 1);
  check('done steps are not links', (await p.locator('[data-step=mission] a').count()) === 0);
  const order = await p.evaluate(() => document.querySelector('[data-today]').getBoundingClientRect().top < document.querySelector('[data-first-steps]').getBoundingClientRect().top);
  check('Today stays above the list', order);
  check('the list has no pillar colours', (await loud(p)) === 0);
  await p.screenshot({ path: OUT + '19-first-steps.png', fullPage: true });

  // real progress ticks it
  psql(`insert into progress_logs (user_challenge_id, user_id, amount) values ('${nextUc}', '${U}', 1)`);
  await p.reload(); await p.waitForSelector('[data-first-steps]');
  check('logging progress ticks that step and moves the pointer', (await state()).includes('progress:yes') && /3 of 5 done/.test(await p.locator('[data-first-steps]').innerText()) && /Do this next/.test(await p.locator('[data-step=dream]').innerText()), await state());

  // ───────────── the list is private and cannot be ticked by hand
  const tok = await token(email);
  check('nobody signed out can read a list', (await rpc(null, 'my_first_steps')).status >= 400);
  check('nobody signed out can hide one', (await rpc(null, 'hide_first_steps')).status >= 400);
  const w = await fetch(`${API}/rest/v1/first_steps`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: U }) });
  check('the table cannot be written directly', w.status >= 400 && psql(`select count(*) from first_steps`) === '0', w.status);

  // a second person: their own list, and hiding
  const email2 = `ob2_${stamp}@example.com`;
  const p2 = await open({ ...devices['iPhone 13'] });
  await p2.goto(B + '/signup'); await p2.fill('#email', email2); await p2.fill('#password', 'correct-horse-9'); await p2.click('button[type=submit]'); await p2.waitForURL('**/onboarding');
  await p2.waitForSelector('[data-onboarding-intro]');
  check('the intro fits a phone', (await wide(p2)) <= 0, await wide(p2));
  await p2.waitForTimeout(700);
  const vh = p2.viewportSize().height; const bb = await p2.locator('[data-quick-begin]').boundingBox();
  check('on a phone the short way in, down to its Start button, is in reach without scrolling', !!bb && bb.y >= 0 && bb.y + bb.height <= vh, JSON.stringify(bb));
  await p2.screenshot({ path: OUT + '19-intro-phone.png' });
  await p2.click('button:has-text("Begin")'); await p2.waitForSelector('textarea');
  const U2 = psql(`select id from auth.users where email='${email2}'`);
  await p2.waitForSelector('button[aria-pressed]');
  const small = await p2.locator('button[aria-pressed]').evaluateAll((els) => Math.min(...els.map((e) => e.getBoundingClientRect().height)));
  check('the ideas fit a phone and are easy to tap', (await wide(p2)) <= 0 && small >= 35.5, small);
  await p2.screenshot({ path: OUT + '19-ideas-phone.png', fullPage: true });
  psql(`update profiles set onboarding_completed_at = now() where id='${U2}'`);
  await p2.goto(B + '/dashboard'); await p2.waitForSelector('[data-first-steps]');
  check('a second person has their own list, nothing done yet', (await state(p2)) === 'mission:no challenge:no progress:no dream:no squad:no', await state(p2));
  check('the list fits a phone', (await wide(p2)) <= 0);
  await p2.screenshot({ path: OUT + '19-first-steps-phone.png', fullPage: true });
  await p2.click('button:has-text("Hide this list")');
  await p2.waitForFunction(() => !document.querySelector('[data-first-steps]'));
  check('hiding removes the list and is remembered', psql(`select count(*) from first_steps where user_id='${U2}'`) === '1');
  await p2.reload(); await p2.waitForSelector('[data-today]');
  check('it stays hidden after a reload', (await p2.locator('[data-first-steps]').count()) === 0);
  await p.reload(); await p.waitForSelector('[data-today]');
  check('hiding it for one person leaves the other’s list alone', (await p.locator('[data-first-steps]').count()) === 1);

  // ───────────── finishing everything retires the list
  psql(`insert into dreams (user_id, title) values ('${U}', 'Open a small studio'); with s as (insert into squads (name, created_by) values ('First Steppers', '${U}') returning id) insert into squad_members (squad_id, user_id, role) select id, '${U}', 'admin' from s;`);
  await p.reload(); await p.waitForSelector('[data-today]');
  check('with every step done the list is gone', (await p.locator('[data-first-steps]').count()) === 0 && psql(`select count(*) from first_steps where user_id='${U}'`) === '0');
  const raw = (await rpc(tok, 'my_first_steps')).body;
  check('the database reports every step done', raw && raw.mission && raw.challenge && raw.progress && raw.dream && raw.squad && raw.hidden === false, JSON.stringify(raw));

  // ───────────── redoing onboarding skips the intro
  await p.goto(B + '/onboarding'); await p.waitForSelector('textarea');
  check('someone redoing onboarding goes straight to the questions', (await p.locator('[data-onboarding-intro]').count()) === 0);

  // ───────────── the short way in: a name, one line, one tap
  {
    const mail = `quick-${Date.now()}@example.com`;
    const q = await open({ viewport: { width: 1280, height: 900 } });
    await q.goto(B + '/signup'); await q.fill('#email', mail); await q.fill('#password', 'correct-horse-9'); await q.click('button[type=submit]');
    await q.waitForURL('**/onboarding'); await q.waitForSelector('[data-quick-start-form]'); await q.waitForLoadState('networkidle');
    const Q = psql(`select id from auth.users where email='${mail}'`);
    check('the intro opens with two fields and one button, before anything else is asked', (await q.locator('[data-quick-start-form] input').count()) === 2 && (await q.locator('[data-quick-begin]').isDisabled()) && (await q.locator('[data-quick-preview]').count()) === 0);
    await q.fill('#quick-name', 'Quitéria'); await q.fill('#quick-first', 'Walk 30 minutes a day for 2 weeks');
    const read = (await q.locator('[data-quick-read]').innerText()).replace(/\s+/g, ' ');
    check('what the line means is shown before it starts', /14 days/.test(read) && /starts today/i.test(read) && (await q.locator('[data-quick-pillar][aria-checked=true]').getAttribute('data-quick-pillar')) === 'body', read);
    check('nothing is created by typing', psql(`select count(*) from challenges where creator_id='${Q}'`) === '0' && psql(`select onboarding_completed_at is null from profiles where id='${Q}'`) === 't');
    await q.screenshot({ path: OUT + '19-quick-start.png' });
    await q.click('[data-quick-begin]'); await q.waitForURL('**/dashboard'); await q.waitForSelector('[data-today]');
    check('one tap lands on Mission Control with the challenge running', psql(`select count(*) from user_challenges where user_id='${Q}' and status='active' and start_date=current_date`) === '1' && psql(`select display_name || '|' || (onboarding_completed_at is not null) from profiles where id='${Q}'`) === 'Quitéria|true', psql(`select uc.status, uc.start_date, current_date, c.title from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.user_id='${Q}'`));
    check('the challenge is the one written, ready for a first tap', (await q.locator('[data-done-today]').count()) === 1 && /Walk 30 minutes/.test(await q.locator('[data-today-next]').innerText()));
    check('the full plan is still on offer afterwards', (await q.locator('a[href="/onboarding"]').count()) >= 1);
    const qt = await token(mail);
    const bad = await rpc(qt, 'quick_start', { p_name: 'x' });
    check('a one-letter name is refused by the database', bad.status === 400 && /between 2 and 40/.test(JSON.stringify(bad.body)) && psql(`select display_name from profiles where id='${Q}'`) === 'Quitéria', JSON.stringify(bad.body));
    const anon = await rpc(null, 'quick_start', { p_name: 'Nobody' });
    check('quick start is closed to people who are not signed in', anon.status === 401 || anon.status === 403 || anon.status === 404, anon.status);
  }

  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
