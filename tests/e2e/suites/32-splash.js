// Opening the app on a phone: the mark draws itself once, then gets out of the way.
const { chromium, devices } = require('playwright');
const B = 'http://127.0.0.1:3000';
const OUT = (process.env.E2E_OUT + '/');
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 260) : '')); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (p) => { p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /hydrat/i.test(m.text())) errors.push(m.text()); }); };

  const phone = await browser.newContext({ ...devices['Pixel 7'] });
  const p = await phone.newPage(); watch(p);
  await p.goto(B + '/login', { waitUntil: 'commit' });
  await p.waitForSelector('.splash[data-show]');
  const box = await p.locator('.splash').boundingBox(); const view = p.viewportSize();
  check('on a phone the app opens with its mark over the whole screen', box.width >= view.width && box.height >= view.height && (await p.locator('.splash svg').isVisible()));
  check('it is decoration: hidden from screen readers and never in the way of a tap', (await p.locator('.splash').getAttribute('aria-hidden')) === 'true' && (await p.locator('.splash').evaluate((e) => getComputedStyle(e).pointerEvents)) === 'none');
  await p.waitForTimeout(450); await p.screenshot({ path: OUT + '32-splash-drawing.png' });
  await p.waitForTimeout(700); await p.screenshot({ path: OUT + '32-splash.png' });
  await p.waitForFunction(() => !document.querySelector('.splash[data-show]'), null, { timeout: 4000 });
  check('it leaves by itself within a few seconds, and the page is there', (await p.locator('.splash').isHidden()) && (await p.locator('#email').isVisible()));
  await p.goto(B + '/signup'); await p.waitForSelector('#email');
  check('it is not shown again on the next page', (await p.locator('.splash[data-show]').count()) === 0);
  await p.reload(); await p.waitForSelector('#email');
  check('nor after a reload in the same visit', (await p.locator('.splash[data-show]').count()) === 0);

  const again = await phone.newPage(); watch(again);
  await again.goto(B + '/', { waitUntil: 'commit' });
  check('opening the app again shows it again', (await again.waitForSelector('.splash[data-show]', { timeout: 5000 }).then(() => true, () => false)));

  const desk = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); watch(desk);
  await desk.goto(B + '/login'); await desk.waitForSelector('#email');
  check('a computer goes straight to the page', (await desk.locator('.splash[data-show]').count()) === 0 && (await desk.locator('.splash').isHidden()));

  const light = await browser.newContext({ ...devices['Pixel 7'], colorScheme: 'light' });
  await light.addCookies([{ name: 'ascend_theme', value: 'light', url: B }]);
  const lp = await light.newPage(); watch(lp);
  await lp.goto(B + '/login', { waitUntil: 'commit' }); await lp.waitForSelector('.splash[data-show]');
  check('in the light theme it opens on white', (await lp.locator('.splash').evaluate((e) => getComputedStyle(e).backgroundColor)) === (await lp.evaluate(() => getComputedStyle(document.body).backgroundColor)) && !/rgb\((\d), /.test(await lp.locator('.splash').evaluate((e) => getComputedStyle(e).backgroundColor)));
  await lp.waitForTimeout(1150); await lp.screenshot({ path: OUT + '32-splash-light.png' });

  const calm = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' });
  const cp = await calm.newPage(); watch(cp);
  await cp.goto(B + '/login', { waitUntil: 'commit' }); await cp.waitForSelector('.splash[data-show]');
  check('with reduced motion nothing moves: the mark is simply there, then gone', (await cp.locator('.splash-hex').evaluate((e) => getComputedStyle(e).animationName)) === 'none');
  await cp.waitForFunction(() => !document.querySelector('.splash[data-show]'), null, { timeout: 3000 });

  check('no page or hydration errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
