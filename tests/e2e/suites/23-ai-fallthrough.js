// Both provider keys are set. OpenAI's stand-in always says "no credit"; Anthropic's answers
// until it is told to fail. When one provider fails, the other must answer.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', ANT = 'http://127.0.0.1:4011';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0; const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); if (!c) fails++; };
const mode = (m) => fetch(ANT + '/__mode', { method: 'POST', body: m });
const count = async () => (await (await fetch(ANT + '/__count')).json()).count;
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  const email = `ft_${Date.now()}@example.com`;
  await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
  await page.waitForURL('**/onboarding');
  const id = psql(`select id from auth.users where email='${email}'`);
  psql(`update profiles set onboarding_completed_at = now(), display_name='Fay' where id='${id}'; insert into platform_admins (user_id) values ('${id}');`);
  const test = async () => { await page.click('button:has-text("Test the AI connection")'); await page.waitForTimeout(150); await page.waitForSelector('button:has-text("Test the AI connection"):not([disabled])'); const n = page.locator('main :is([role=status],[role=alert])', { hasText: /answered in|Provider said/ }); await n.waitFor(); return n.innerText(); };

  await page.goto(B + '/admin/system');
  const pick = page.locator('[data-ai-provider]');
  check('with both keys, both providers can be picked', !(await pick.locator('[data-provider-option=anthropic]').isDisabled()) && !(await pick.locator('[data-provider-option=openai]').isDisabled()));
  check('the page says who answers and that the other one backs it up', /answered by Anthropic right now/.test(await pick.innerText()) && /another one with a key answers instead/.test(await pick.innerText()), await pick.innerText());
  let said = await test();
  check('the chosen provider answers when it works', /^Anthropic answered in [\d.]+ s\.$/.test(said.trim()), said);

  await pick.locator('[data-provider-option=openai]').click(); await page.waitForSelector('[data-ai-provider=openai]');
  let before = await count();
  said = await test();
  check('when the chosen provider has no credit, the other one answers', /^Anthropic answered in [\d.]+ s, because OpenAI failed\./.test(said) && /insufficient_quota/.test(said), said);
  check('the other provider was really asked', (await count()) === before + 1);

  // a real feature, not the test button: the failing provider is skipped for a minute, the other is asked
  before = await count();
  await page.goto(B + '/challenges/suggest'); await page.click('button:has-text("Suggest challenges")'); await page.waitForSelector('ol > li', { timeout: 60000 });
  check('a real request also reaches the other provider', (await count()) > before, `${before} -> ${await count()}`);
  check('an answer in the wrong shape still ends in built-in suggestions', await page.locator('text=come from the challenge library').isVisible());

  await mode('nocredit');
  await page.goto(B + '/admin/system');
  said = await test();
  check('when both fail, the test says so plainly', /no credits left/.test(said) && /The other provider was tried too and also failed/.test(said), said);
  before = await count();
  await page.goto(B + '/challenges/suggest'); await page.click('button:has-text("Suggest challenges")'); await page.waitForSelector('ol > li', { timeout: 30000 });
  check('with both down, people still get built-in suggestions', await page.locator('text=come from the challenge library').isVisible());
  check('a provider with no credit is left alone for a minute', (await count()) === before, `${before} -> ${await count()}`);

  await mode('ok');
  await page.goto(B + '/admin/system');
  said = await test();
  check('the test button always asks for real, so recovery shows at once', /^Anthropic answered in/.test(said), said);
  await page.screenshot({ path: process.env.E2E_OUT + '/23-fallthrough.png', fullPage: true });
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 4).join(' ')); process.exit(1); });
