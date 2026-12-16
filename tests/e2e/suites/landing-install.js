const { chromium, devices } = require('playwright');
const dir = (process.env.E2E_OUT + '/');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' });
  const box = p.locator('[data-install-mode]:visible');
  const btn = p.getByRole('button', { name: 'Download the app' }).locator('visible=true');
  ok(await btn.count() === 1 && await btn.isVisible(), 'one download button visible on desktop');
  const pb = await p.locator('.hero-stage').boundingBox(), bb = await btn.boundingBox(), cap = await p.getByText('A look inside the app').boundingBox();
  ok(bb.x < pb.x && bb.y > (await p.locator('main dl').first().boundingBox()).y, 'desktop: button sits in the left column under the facts');
  const leftEnd = (await p.locator('[data-install-layout=row]').boundingBox()); const le = leftEnd.y + leftEnd.height, re = cap.y + cap.height;
  ok(Math.abs(le - re) < 60, 'desktop: both columns end at about the same height: ' + Math.round(le) + ' vs ' + Math.round(re));
  ok(await p.locator('[data-store]').count() === 0 && await p.getByText('App Store', { exact: true }).count() === 0 && await p.getByText('Google Play').count() === 0, 'no app store labels on the home page');
  ok(await box.getAttribute('data-install-mode') === 'manual', 'no browser offer: manual mode');
  await btn.click();
  ok(await p.getByText('choose Install app or Add to Home screen').isVisible(), 'click shows the browser-menu steps');
  await p.screenshot({ path: dir + 'j-desktop.png' });
  // browser offers installation
  await p.reload({ waitUntil: 'networkidle' });
  await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); window.__prompted = 0; e.prompt = async () => { window.__prompted++; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); });
  await p.waitForSelector('[data-install-mode=prompt]:visible');
  await btn.click(); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__prompted) === 1, 'with a browser offer, the click opens the install prompt');
  ok(await p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/'))), 'service worker registered from the landing page');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  // iPhone
  const m = await b.newPage({ ...devices['iPhone 13'], reducedMotion: 'reduce' });
  await m.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' });
  await m.waitForSelector('[data-install-mode=ios]:visible');
  const mb = m.getByRole('button', { name: 'Download the app' }).locator('visible=true'); ok((await mb.boundingBox()).y > (await m.locator('.hero-stage').boundingBox()).y + 300, 'phone: button is under the phone preview');
  await mb.click();
  ok(await m.getByText('Add to Home Screen').locator('visible=true').count() === 1, 'iPhone: click shows the Safari steps');
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll on a phone');
  await m.locator('[data-install-mode]:visible').scrollIntoViewIfNeeded(); await m.screenshot({ path: dir + 'j-phone.png' });
  // already installed
  const s = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await s.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = q => q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q); });
  await s.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle' });
  ok(await s.getByText('ASCEND is installed on this device.').locator('visible=true').count() === 1, 'installed: says so instead of the button');
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
