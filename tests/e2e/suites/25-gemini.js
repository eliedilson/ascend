// All three provider keys are set. OpenAI's stand-in always says "no credit"; Anthropic's and
// Gemini's answer until they are told to fail. Gemini can be picked, and backs the others up.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', ANT = 'http://127.0.0.1:4011', GEM = 'http://127.0.0.1:4012';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0; const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); if (!c) fails++; };
const mode = (base, m) => fetch(base + '/__mode', { method: 'POST', body: m });
const count = async (base) => (await (await fetch(base + '/__count')).json()).count;
const last = async () => (await fetch(GEM + '/__last')).json();
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  const email = `gm_${Date.now()}@example.com`;
  await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
  await page.waitForURL('**/onboarding');
  const id = psql(`select id from auth.users where email='${email}'`);
  psql(`update profiles set onboarding_completed_at = now(), display_name='Gem' where id='${id}'; insert into platform_admins (user_id) values ('${id}');`);
  const test = async () => { await page.click('button:has-text("Test the AI connection")'); await page.waitForTimeout(150); await page.waitForSelector('button:has-text("Test the AI connection"):not([disabled])'); const n = page.locator('main :is([role=status],[role=alert])', { hasText: /answered in|Provider said/ }); await n.waitFor(); return n.innerText(); };
  await page.goto(B + '/admin/system');
  const pick = page.locator('[data-ai-provider]');
  check('Gemini is offered beside the other two, and can be picked when its key is set', (await pick.locator('[data-provider-option]').count()) === 4 && !(await pick.locator('[data-provider-option=gemini]').isDisabled()));
  check('left on automatic, Anthropic still answers first', /answered by Anthropic right now/.test(await pick.innerText()));

  await pick.locator('[data-provider-option=gemini]').click(); await page.waitForSelector('[data-ai-provider=gemini]');
  check('the choice is stored and the page says Gemini answers', psql(`select value from app_settings where key='ai_provider'`) === 'gemini' && /answered by Gemini right now/.test(await pick.innerText()), await pick.innerText());
  let before = await count(GEM);
  let said = await test();
  check('Gemini answers the test', /^Gemini answered in [\d.]+ s\.$/.test(said.trim()) && (await count(GEM)) === before + 1, said);
  let sent = await last();
  check('the key travels in a header, never in the address, and the answer shape is enforced', sent.key && !sent.keyInUrl && sent.enforced && /models\/[^/]+:generateContent$/.test(sent.url), JSON.stringify(sent).slice(0, 200));

  await mode(GEM, 'noschema');
  said = await test();
  sent = await last();
  check('a model that does not take the enforced shape is asked again with the shape in words', /^Gemini answered in/.test(said) && !sent.enforced && /JSON Schema/.test(sent.system), said);

  await mode(GEM, 'badkey');
  before = await count(ANT);
  said = await test();
  check('when Gemini rejects its key, the next provider answers and the test says why', /^Anthropic answered in [\d.]+ s, because Gemini failed\./.test(said) && /API key not valid/.test(said) && (await count(ANT)) === before + 1, said);
  check('no key is ever shown', !/test-not-a-real-key|sk-/.test(await page.locator('main').innerText()));

  await mode(ANT, 'nocredit');
  said = await test();
  check('when all three fail, the test says so plainly', /key was rejected/.test(said) && /The other providers were tried too and also failed/.test(said), said);
  await page.goto(B + '/challenges/suggest'); await page.click('button:has-text("Suggest challenges")'); await page.waitForSelector('ol > li', { timeout: 60000 });
  check('with every provider down, people still get built-in suggestions', await page.locator('text=come from the challenge library').isVisible());

  // back on automatic with only Gemini healthy: it is the last in line and still answers
  await mode(GEM, 'ok');
  await page.goto(B + '/admin/system');
  await page.locator('[data-provider-option=auto]').click(); await page.waitForSelector('[data-ai-provider=auto]');
  said = await test();
  check('on automatic, Gemini answers when the two before it fail', /^Gemini answered in [\d.]+ s, because Anthropic and OpenAI failed\./.test(said), said);
  await mode(ANT, 'ok');
  await page.screenshot({ path: process.env.E2E_OUT + '/25-gemini.png', fullPage: true });
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 4).join(' ')); process.exit(1); });
