const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const B = 'http://127.0.0.1:3000';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); if (!c) fails++; };
const ALERT = 'div.border[role=alert]';
const stamp = Date.now();
const AI = process.env.EXPECT_AI === '1';
(async () => {
  const browser = await chromium.launch();
  // Level-up and badge celebrations arrived after these tests were written; close them when they cover the page.
  { const nc = browser.newContext.bind(browser); browser.newContext = async (o) => { const c = await nc(o); const np = c.newPage.bind(c); c.newPage = async () => { const pg = await np(); await pg.addLocatorHandler(pg.locator('dialog[open] button:has-text("Keep climbing")'), async (btn) => { await btn.click(); }); return pg; }; return c; }; }

  const errors = [];
  async function person(tag, display) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    const email = `p4${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}' where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    return { ctx, page, email, id, display };
  }
  const a = await person('a', 'Alex'), b = await person('b', 'Bea');
  const page = a.page;

  if (AI) {
    await page.goto(B + '/dreams/new'); await page.waitForSelector('#title');
    await page.fill('#title', 'Become fluent in Portuguese'); await page.selectOption('#category', 'skill');
    await page.click('button:has-text("Save and build my roadmap")');
    await page.waitForURL(/\/dreams\/[0-9a-f-]{36}$/, { timeout: 90000 });
    await page.waitForSelector('text=An honest look');
    const id = page.url().split('/').pop();
    check('AI roadmap stored as ai', psql(`select roadmap_source||'|'||(select count(*) from dream_milestones where dream_id=d.id) from dreams d where id='${id}'`) === 'ai|4');
    check('no fallback notice', !(await page.locator('text=ASCEND AI is unavailable').count()));
    check('AI content shown', await page.locator('text=MOCK-AI feasibility').isVisible());
    check('AI out-of-range values clamped', psql(`select (roadmap->'milestones'->0->'challenges'->0->>'difficulty')||'|'||(roadmap->'scenarios'->0->>'months')||'|'||(roadmap->'cost'->'one_time_items'->0->>'amount') from dreams where id='${id}'`) === '5|600|0', psql(`select roadmap->'milestones'->0->'challenges'->0->>'difficulty', roadmap->'scenarios'->0->>'months', roadmap->'cost'->'one_time_items'->0->>'amount' from dreams where id='${id}'`));
    check('milestones forced to 25/50/75/100', psql(`select string_agg(percent::text, ',' order by percent) from dream_milestones where dream_id='${id}'`) === '25,50,75,100');
    await page.screenshot({ path: 'p4-ai.png', fullPage: true });
    console.log(errors.join('\n')); console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
  }

  // squad so sharing can be checked
  await page.goto(B + '/squad'); await page.waitForSelector('#squad-name');
  await page.fill('#squad-name', 'Dreamers ' + stamp); await page.click('button:has-text("Create squad")'); await page.waitForSelector(`h1:has-text("Dreamers")`);
  await page.goto(B + '/squad?tab=members'); await page.waitForSelector('#invite-link');
  const link = await page.inputValue('#invite-link');
  await b.page.goto(link); await b.page.waitForSelector('[data-invite-accept]'); await b.page.click('[data-invite-accept]'); await b.page.waitForSelector('h1:has-text("Dreamers")');

  // empty states
  await page.goto(B + '/dreams'); await page.waitForSelector('text=No dreams yet');
  await page.goto(B + '/dashboard'); await page.waitForSelector('text=No dream added yet', { state: 'attached' });
  check('empty states', true);

  // create + validation
  await page.goto(B + '/dreams/new'); await page.waitForSelector('#title');
  await page.click('button:has-text("Save and build my roadmap")');
  await page.waitForSelector('p[role=alert]');
  check('title validation', (await page.textContent('p[role=alert]')).includes('Give your dream a name'));
  await page.fill('#title', 'Buy a reliable family car');
  await page.fill('#description', 'A safe used car for the family, paid in cash.');
  await page.fill('#estimated_cost', 'abc'); await page.click('button:has-text("Save and build my roadmap")');
  await page.waitForSelector('p[role=alert]:has-text("Enter a number")'); check('number validation', true);
  await page.fill('#currency', 'USD'); // a new dream starts in kwanza; this one is planned in dollars
  await page.fill('#estimated_cost', '12000'); await page.fill('#saved_amount', '1500'); await page.fill('#monthly_saving', '500');
  await page.selectOption('#visibility', 'squad');
  await page.screenshot({ path: 'p4-new.png', fullPage: true });
  await page.click('button:has-text("Save and build my roadmap")');
  await page.waitForURL(/\/dreams\/[0-9a-f-]{36}$/, { timeout: 90000 });
  await page.waitForSelector('text=An honest look');
  const D = page.url().split('/').pop();
  check('dream stored with library roadmap + 4 milestones', psql(`select roadmap_source||'|'||progress||'|'||status||'|'||(select count(*) from dream_milestones where dream_id=d.id) from dreams d where id='${D}'`) === 'library|0|active|4');
  check('fallback notice shown', await page.locator('text=ASCEND AI is unavailable right now').isVisible());
  const body = await page.locator('main').innerText().catch(() => page.locator('body').innerText());
  check('timeline from own numbers (21 months)', body.includes('1 year 9 mo'), (body.match(/Realistic[^\n]*\n[^\n]*/) || [''])[0]);
  check('cost + ongoing costs shown', body.includes('$12,000') && body.includes('Insurance') && body.includes('$480/yr'));
  check('saved bar', body.includes('$1,500') && body.includes('13%'));
  check('no-debt line', body.includes('never recommends borrowing'));
  check('private tag on money', body.includes('Only you'));
  await page.screenshot({ path: 'p4-detail.png', fullPage: true });

  // vision image: no Storage service in the local stack, so the upload must fail cleanly
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  await page.setInputFiles('#vision-file', { name: 'x.gif', mimeType: 'image/gif', buffer: png });
  await page.waitForSelector('p[role=alert]:has-text("JPG, PNG or WebP")'); check('image type validation', true);
  await page.setInputFiles('#vision-file', { name: 'x.png', mimeType: 'image/png', buffer: png });
  await page.waitForSelector('p[role=alert]:has-text("could not be uploaded")', { timeout: 20000 }); check('upload failure handled (no storage locally)', true);

  // suggested challenge -> draft linked to 25%
  const m25 = page.locator('li[data-milestone="25"]');
  check('two suggestions on 25%', (await m25.locator('button:has-text("Add as draft")').count()) === 2);
  await m25.locator('button:has-text("Add as draft")').first().click();
  await m25.locator('ul[aria-label*="25%"] li').waitFor();
  const UC = psql(`select l.user_challenge_id from dream_milestone_challenges l join dream_milestones m on m.id=l.milestone_id where m.dream_id='${D}'`);
  check('draft created, source ai, linked', psql(`select uc.status||'|'||c.source from user_challenges uc join challenges c on c.id=uc.challenge_id where uc.id='${UC}'`) === 'draft|ai');
  check('added suggestion no longer offered', (await m25.locator('button:has-text("Add as draft")').count()) === 1);

  // cannot tick a milestone with an open linked challenge
  await m25.locator('button:has-text("Mark as reached")').click();
  await page.waitForSelector(ALERT);
  check('milestone blocked while challenge open', (await page.textContent(ALERT)).includes('Finish the challenges linked to this milestone first'), await page.textContent(ALERT));

  // complete the challenge -> milestone reaches itself
  await m25.locator('ul[aria-label*="25%"] a').click(); await page.waitForURL('**/challenges/' + UC);
  await page.click('button:has-text("Start today")'); await page.waitForSelector('#log-amount');
  await page.fill('#log-amount', '3'); await page.click('button:has-text("Log progress")');
  await page.waitForSelector('#proof-body');
  await page.fill('#proof-body', 'Compared three dealers and two private listings. Full cost with insurance and tyres written down in my notes.');
  await page.click('button:has-text("Submit proof")'); await page.waitForSelector('ul[aria-label="Submitted proof"] li');
  { const doneBefore = Number(psql(`select count(*) from user_challenges where status='completed'`)); await page.click('button:has-text("Mark completed")');
    // A celebration may cover the result, so wait on the record itself rather than on the words.
    for (let i = 0; i < 120 && Number(psql(`select count(*) from user_challenges where status='completed'`)) === doneBefore; i++) await page.waitForTimeout(250);
    await page.waitForTimeout(800); }
  check('milestone auto-completed, progress 25', psql(`select progress||'|'||(select count(*) from dream_milestones where dream_id=d.id and completed_at is not null) from dreams d where id='${D}'`) === '25|1');
  await page.goto(B + '/dreams/' + D); await page.waitForSelector('[data-testid=dream-progress]');
  check('page shows 25%', (await page.textContent('[data-testid=dream-progress]')).trim() === '25%');
  check('linked challenge shows Verified', await page.locator('li[data-milestone="25"] >> text=Verified').isVisible());

  // manual milestone, reopen, edit text
  const m50 = page.locator('li[data-milestone="50"]');
  await m50.locator('button:has-text("Mark as reached")').click(); await m50.locator('button:has-text("Reopen")').waitFor();
  check('manual milestone -> 50', psql(`select progress from dreams where id='${D}'`) === '50');
  await m50.locator('button:has-text("Reopen")').click(); await m50.locator('button:has-text("Mark as reached")').waitFor();
  check('reopen -> 25', psql(`select progress from dreams where id='${D}'`) === '25');
  await m50.locator('button[aria-label="Edit the 50% milestone"]').click();
  await page.fill('#milestone-50-title', 'Six thousand saved'); await m50.locator('button:has-text("Save")').click();
  await m50.locator('h3:has-text("Six thousand saved")').waitFor(); check('milestone text edited', true);
  await page.fill('#milestone-50-title', '').catch(() => {});

  // link an existing challenge
  await page.goto(B + '/challenges/new?full=1'); await page.waitForSelector('#title');
  await page.fill('#title', 'Sell 5 things I no longer use'); await page.click('button:has-text("Financial")');
  await page.fill('#target_value', '5'); await page.fill('#unit', 'items'); await page.fill('#duration_days', '20');
  await page.click('button:has-text("Save as draft")'); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  await page.goto(B + '/dreams/' + D); await page.waitForSelector('li[data-milestone="50"]');
  await m50.locator('button:has-text("Link a challenge")').click();
  await page.selectOption('#link-50', { label: 'Sell 5 things I no longer use (Draft)' });
  await m50.locator('button:text-is("Link")').click();
  await m50.locator('a:has-text("Sell 5 things")').waitFor(); check('existing challenge linked', true);
  await m50.locator('button[aria-label="Unlink Sell 5 things I no longer use"]').click();
  await m50.locator('a:has-text("Sell 5 things")').waitFor({ state: 'detached' }); check('unlinked', psql(`select count(*) from dream_milestone_challenges l join dream_milestones m on m.id=l.milestone_id where m.dream_id='${D}' and m.percent=50`) === '0');

  // savings
  await page.fill('#savings-saved', '6000'); await page.click('button:has-text("Update")'); await page.waitForSelector('p[role=status]:has-text("Saved.")');
  await page.waitForSelector('text=$6,000');
  check('savings updated', psql(`select saved_amount from dreams where id='${D}'`) === '6000.00' && (await page.locator('body').innerText()).includes('50%'));
  await page.fill('#savings-saved', '-5'); await page.click('button:has-text("Update")'); await page.waitForSelector('p[role=alert]:has-text("cannot be negative")'); check('negative savings rejected', true);
  await page.fill('#savings-saved', '6000');

  // rebuild keeps reached milestones
  await page.click('button:has-text("Rebuild roadmap")');
  await page.waitForFunction(() => document.body.innerText.includes('9 month'), null, { timeout: 60000 });
  check('rebuild used new numbers and kept progress', psql(`select progress||'|'||(select title from dream_milestones where dream_id=d.id and percent=25 and completed_at is not null) from dreams d where id='${D}'`).startsWith('25|The real number'));
  await page.screenshot({ path: 'p4-detail-progress.png', fullPage: true });

  // edit
  await page.click('a:has-text("Edit")'); await page.waitForSelector('#title');
  check('edit form prefilled', (await page.inputValue('#estimated_cost')) === '12000' && (await page.inputValue('#visibility')) === 'squad');
  await page.fill('#target_date', '2028-06-30'); await page.click('button:has-text("Save changes")'); await page.waitForURL('**/dreams/' + D);
  await page.waitForSelector('text=by Jun 30, 2028').catch(() => {}); check('target date saved', psql(`select target_date from dreams where id='${D}'`) === '2028-06-30');

  // list, dashboard, profile
  await page.goto(B + '/dreams'); await page.waitForSelector('h3:has-text("Buy a reliable family car")');
  await page.screenshot({ path: 'p4-list.png', fullPage: true });
  await page.goto(B + '/dashboard'); await page.waitForSelector('a:has-text("Buy a reliable family car")', { state: 'attached' }); check('dashboard shows dream', true);
  await page.goto(B + '/profile'); await page.locator('#dreams').evaluate((d) => (d.open = true)); await page.waitForSelector('a:has-text("Buy a reliable family car")');
  check('profile shows dream with %', (await page.locator('a:has-text("Buy a reliable family car")').innerText()).includes('25%'));
  await page.screenshot({ path: 'p4-profile.png', fullPage: true });

  // squad mate sees title + % only
  await b.page.goto(B + '/squad?tab=members'); await b.page.waitForSelector('text=Dream: Buy a reliable family car');
  const bText = await b.page.locator('body').innerText();
  check('squad mate sees title and %, no money', bText.includes('25%') && !bText.includes('12,000') && !bText.includes('6,000'));
  await b.page.screenshot({ path: 'p4-squad.png', fullPage: true });
  const r = await b.page.goto(B + '/dreams/' + D); await b.page.waitForSelector('h1');
  // The page streams, so "not found" can arrive with status 200; what matters is what is shown.
  const shown = await b.page.locator('body').innerText();
  check('squad mate cannot open the dream page', (r.status() === 404 || /404|isn’t on the map/i.test(shown)) && !shown.includes('12,000') && !shown.includes('6,000') && !(await b.page.locator('text=Realistic').count()), String(r.status()) + ' ' + shown.slice(0, 160).replace(/\n+/g, ' / '));
  await page.goto(B + '/dreams/' + D + '/edit'); await page.waitForSelector('#visibility'); await page.selectOption('#visibility', 'private'); await page.click('button:has-text("Save changes")'); await page.waitForURL('**/dreams/' + D);
  await b.page.goto(B + '/squad?tab=members'); await b.page.waitForSelector('#invite-link');
  check('private dream hidden from squad', !(await b.page.locator('text=Dream: Buy a reliable family car').count()));

  // mobile
  const m = await a.ctx.newPage(); await m.setViewportSize({ width: 375, height: 780 });
  for (const path of ['/dreams', '/dreams/new', '/dreams/' + D, '/dreams/' + D + '/edit', '/profile']) {
    await m.goto(B + path); await m.waitForSelector('h1'); await m.waitForLoadState('networkidle');
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('mobile no overflow ' + path, over <= 0, String(over));
  }
  await m.goto(B + '/dreams/' + D); await m.waitForSelector('h1'); await m.screenshot({ path: 'p4-mobile.png', fullPage: true }); await m.close();

  // reach everything -> achieved
  await page.goto(B + '/dreams/' + D); await page.waitForSelector('li[data-milestone="50"]');
  for (const p of [50, 75, 100]) {
    await page.locator(`li[data-milestone="${p}"] button:has-text("Mark as reached")`).click();
    await page.locator(`li[data-milestone="${p}"] button:has-text("Reopen")`).waitFor();
  }
  await page.waitForSelector('text=You made this real');
  check('achieved at 100', psql(`select status||'|'||progress||'|'||(achieved_at is not null) from dreams where id='${D}'`) === 'achieved|100|true');
  await page.screenshot({ path: 'p4-achieved.png', fullPage: true });

  // archive / restore / delete
  await page.click('button:has-text("Archive")'); await page.waitForSelector('text=This dream is archived');
  check('archived', psql(`select status from dreams where id='${D}'`) === 'archived');
  check('archived is read-only', !(await page.locator('button:has-text("Reopen")').count()));
  await page.click('button:has-text("Bring back")'); await page.waitForSelector('text=You made this real');
  check('restored to achieved', psql(`select status from dreams where id='${D}'`) === 'achieved');
  await page.click('button:has-text("Delete dream")'); await page.click('button:has-text("Yes, delete")'); await page.waitForURL('**/dreams');
  check('deleted, challenge kept', psql(`select (select count(*) from dreams where id='${D}')||'|'||(select count(*) from user_challenges where id='${UC}')`) === '0|1');

  fs.writeFileSync('p4-state.json', JSON.stringify({ a: a.email, b: b.email, aid: a.id, bid: b.id }));
  console.log(errors.join('\n')); console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join('\n')); process.exit(2); });
