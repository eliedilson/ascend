const { chromium, devices } = require('playwright');
const dir = (process.env.E2E_OUT + '/');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' });
  for (const id of ['how', 'pillars', 'inside', 'principles']) ok(await p.locator('#' + id).count() === 1, 'section #' + id);
  ok(await p.locator('h1').count() === 1, 'one main heading');
  ok(await p.locator('#how li').count() === 6 && await p.locator('#pillars li').count() === 6 && await p.locator('#inside dt').count() === 6, 'six steps, six pillars, six features');
  await p.click('header nav a[href="#inside"]'); await p.waitForTimeout(400);
  ok(await p.locator('#inside-heading').isVisible() && (await p.locator('#inside').boundingBox()).y < 200, 'header link jumps to its section');
  await p.click('main section:last-of-type a[href="/signup"]'); await p.waitForURL('**/signup');
  ok(true, 'closing button goes to sign-up');
  await p.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll on desktop');
  await p.screenshot({ path: dir + 'i-desktop.png', fullPage: true });
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  for (const [n, d] of [['phone', devices['iPhone 13']], ['tablet', { viewport: { width: 820, height: 1100 } }]]) {
    const m = await b.newPage({ ...d, reducedMotion: 'reduce' });
    await m.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' });
    ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll on ' + n);
    await m.screenshot({ path: dir + 'i-' + n + '.png', fullPage: true });
  }
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
