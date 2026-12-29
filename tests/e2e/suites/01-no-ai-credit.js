const { chromium } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000';
const email = `nc_${Date.now()}@example.com`;
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0; const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); if (!c) fails++; };
(async () => {
  const browser = await chromium.launch();
  // Level-up and badge celebrations arrived after these tests were written; close them when they cover the page.
  { const nc = browser.newContext.bind(browser); browser.newContext = async (o) => { const c = await nc(o); const np = c.newPage.bind(c); c.newPage = async () => { const pg = await np(); await pg.addLocatorHandler(pg.locator('dialog[open] button:has-text("Keep climbing")'), async (btn) => { await btn.click(); }); return pg; }; return c; }; }

  const p = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  await p.goto(B + '/signup'); await p.fill('#email', email); await p.fill('#password', 'correct-horse-9'); await p.click('button[type=submit]');
  await p.waitForURL('**/onboarding');
  await p.click('button:has-text("Begin")');
  // Three quick questions: what you want, how things are, your hours.
  await p.waitForSelector('textarea'); await p.waitForTimeout(700); await p.fill('textarea', 'Start a small clothing brand.'); await p.click('button[type=submit]'); await p.waitForTimeout(900);
  await p.waitForSelector('#rating_body'); await p.locator('#rating_body').fill('3'); await p.locator('#rating_finances').fill('2');
  await p.click('button[type=submit]'); await p.waitForSelector('#hours'); await p.locator('#hours').fill('6');
  await p.click('button[type=submit]');
  await p.waitForSelector('text=Here’s where you begin', { timeout: 60000 });
  check('onboarding plan built without AI', await p.locator('text=ASCEND AI is unavailable right now').isVisible());
  console.log('mission:', await p.locator('textarea').first().inputValue());
  console.log('cards:', (await p.locator('ul.space-y-3 > li h3').allTextContents()).join(' | '));
  await p.screenshot({ path: 'nc-review.png', fullPage: true });
  const first = await p.locator('ul.space-y-3 > li h3').first().textContent();
  await p.waitForTimeout(5200);
  await p.locator('ul.space-y-3 > li').first().locator('button:has-text("Replace")').click();
  await p.waitForFunction((t) => document.querySelector('ul.space-y-3 > li h3')?.textContent !== t && !document.body.innerText.includes('Finding a different'), first, { timeout: 30000 });
  check('replace works without AI', true, first + ' -> ' + await p.locator('ul.space-y-3 > li h3').first().textContent());
  await p.locator('button:has-text("Accept"), button:has-text("Start")').last().click();
  await p.waitForURL('**/dashboard**', { timeout: 30000 });
  const U = psql(`select id from auth.users where email='${email}'`);
  const db = psql(`select (onboarding_completed_at is not null)||'|'||(select count(*) from user_challenges where user_id=p.id and status='active')||'|'||(select string_agg(pillar||'='||score, ',' order by pillar) from pillar_scores where user_id=p.id) from profiles p where id='${U}'`);
  check('reached dashboard, data saved', db.startsWith('true|4|'), db);
  await p.screenshot({ path: 'nc-dashboard.png', fullPage: true });
  await p.goto(B + '/challenges/suggest'); await p.click('button:has-text("Suggest challenges")');
  await p.waitForSelector('ol > li', { timeout: 30000 });
  check('suggestions without AI', await p.locator('text=come from the challenge library').isVisible(), (await p.locator('ol > li h3').allTextContents()).join(' | '));
  await p.click('button:has-text("as draft")'); await p.waitForURL(/challenges(\?tab=drafts|\/[0-9a-f-]{36})/);
  check('suggestions saved as drafts', Number(psql(`select count(*) from user_challenges where user_id='${U}' and status='draft'`)) >= 1);
  const draftsBefore = Number(psql(`select count(*) from user_challenges where user_id='${U}' and status='draft'`)), activeBefore = Number(psql(`select count(*) from user_challenges where user_id='${U}' and status='active'`));
  await p.goto(B + '/challenges?tab=drafts'); await p.waitForSelector('[data-draft-start]'); await p.waitForLoadState('networkidle');
  await p.locator('[data-draft-start]').first().click(); await p.waitForURL(/challenges\/[0-9a-f-]{36}$/);
  check('a draft starts with one tap from the list', Number(psql(`select count(*) from user_challenges where user_id='${U}' and status='draft'`)) === draftsBefore - 1 && Number(psql(`select count(*) from user_challenges where user_id='${U}' and status='active' and start_date = current_date`)) >= 1);
  await p.goto(B + '/challenges/suggest'); await p.click('button:has-text("Suggest challenges")'); await p.waitForSelector('ol > li', { timeout: 30000 });
  const offered = await p.locator('ol > li').count();
  await p.click('[data-suggest-start]'); await p.waitForURL(/challenges(\?tab=drafts|\/[0-9a-f-]{36})?$/);
  check('“Start now” on suggestions starts them, with no draft left behind', Number(psql(`select count(*) from user_challenges where user_id='${U}' and status='active'`)) === activeBefore + 1 + offered && Number(psql(`select count(*) from user_challenges where user_id='${U}' and status='draft'`)) === draftsBefore - 1, offered);
  await p.goto(B + '/challenges/suggest'); await p.fill('#goal', 'I want to run a half marathon by next autumn.'); await p.click('button:has-text("Build my mission")');
  await p.waitForSelector('ol > li', { timeout: 30000 });
  check('a goal becomes a mission without AI', (await p.locator('ol > li').count()) >= 2, (await p.locator('ol > li h3').allTextContents()).join(' | '));
  // smaller version of a failed challenge
  const uc = psql(`select id from user_challenges where user_id='${U}' and status='active' limit 1`);
  await p.goto(B + '/challenges/' + uc); await p.click('button:has-text("Mark as not finished")'); await p.locator('div.space-y-3 button:has-text("Mark as not finished")').click();
  await p.waitForSelector('text=This one didn’t land'); await p.click('a:has-text("Suggest a smaller version")');
  await p.waitForURL('**/suggest?smaller=*'); await p.click('button:has-text("Suggest a smaller version")');
  await p.waitForSelector('ol > li', { timeout: 30000 });
  check('smaller version without AI', true, (await p.locator('ol > li').innerText()).replace(/\n+/g, ' | ').slice(0, 220));
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close();
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 4).join(' ')); process.exit(1); });
