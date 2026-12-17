// Themes: light by default, dark on request, light on request, or whatever the device is set to. The choice is a cookie, so no page flashes the wrong one.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000';
const OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 700) : '')); if (!c) fails++; };
const stamp = Date.now();

const DARK_BG = 'rgb(6, 10, 19)', WHITE = 'rgb(255, 255, 255)';
// What the page looks like right now: the theme on <html>, and the colours the browser actually worked out.
const settle = (pg) => pg.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 60)))));
// Colours pass through a near-instant transition, so let two frames go by before measuring.
const look = async (pg) => { await settle(pg); return measure(pg); };
const measure = (pg) => pg.evaluate(() => {
  const body = getComputedStyle(document.body);
  const lum = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const a = lum(body.color), b = lum(body.backgroundColor);
  const muted = document.querySelector('.text-ink-muted');
  const m = muted ? lum(getComputedStyle(muted).color) : a;
  return {
    theme: document.documentElement.getAttribute('data-theme'),
    bg: body.backgroundColor,
    color: body.color,
    textLum: a,
    contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
    mutedContrast: (Math.max(m, b) + 0.05) / (Math.min(m, b) + 0.05),
    scheme: getComputedStyle(document.documentElement).colorScheme,
    themeColor: [...document.querySelectorAll('meta[name="theme-color"]')].map((e) => e.content).join('|'),
  };
});
const cookie = async (ctx) => (await ctx.cookies()).find((c) => c.name === 'ascend_theme');
const noOverflow = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

(async () => {
  const browser = await chromium.launch();
  const handler = async (pg) => { await pg.addLocatorHandler(pg.locator('dialog[open] button:has-text("Keep climbing")'), async (b) => { await b.click(); }); return pg; };

  // ───────────── nothing chosen: light
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const p = await handler(await ctx.newPage());
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  let v = await look(p);
  check('with no choice made the app is light', v.theme === 'light' && v.bg === WHITE && v.themeColor === '#ffffff' && !(await cookie(ctx)), JSON.stringify(v));

  // the switches
  const top = p.locator('header [data-theme-switch-compact] button');
  check('the page header has a compact theme switch with three named options',
    (await top.evaluateAll((els) => els.map((e) => e.getAttribute('data-theme-option')).join('|'))) === 'light|dark|system'
      && (await top.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')).join('|'))) === 'Light|Dark|System'
      && (await top.nth(0).getAttribute('aria-pressed')) === 'true' && (await p.locator('header [data-theme-switch-compact]').getAttribute('role')) === 'group');
  const full = p.locator('footer [data-theme-switch] button');
  check('the footer has the labelled switch', (await full.allInnerTexts()).map((s) => s.trim()).join('|') === 'Light|Dark|System');
  const smallest = await full.evaluateAll((els) => Math.min(...els.map((e) => e.getBoundingClientRect().height)));
  check('the labelled buttons are at least 36px tall', smallest >= 36, smallest);

  // ───────────── choosing Dark
  await top.nth(1).click();
  await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
  await p.waitForFunction(() => document.cookie.includes('ascend_theme=dark'));
  v = await look(p);
  check('Dark from the header switch turns the page dark', v.theme === 'dark' && v.bg === DARK_BG && (await top.nth(1).getAttribute('aria-pressed')) === 'true', JSON.stringify(v));
  check('dark: native controls are dark too', /dark/.test(v.scheme) && !/light/.test(v.scheme), v.scheme);

  // ───────────── choosing Light
  await top.nth(0).click();
  await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
  await p.waitForFunction(() => document.cookie.includes('ascend_theme=light'));
  v = await look(p);
  const c = await cookie(ctx);
  check('Light sets the cookie', c && c.value === 'light' && c.sameSite === 'Lax' && c.expires - Date.now() / 1000 > 300 * 86400, JSON.stringify(c));
  check('Light: the page background is white', v.theme === 'light' && v.bg === WHITE, JSON.stringify(v));
  check('Light: the text is dark and easy to read', v.textLum < 0.05 && v.contrast >= 7 && v.mutedContrast >= 4.5, JSON.stringify(v));
  check('Light: native controls are light too', /light/.test(v.scheme) && !/dark/.test(v.scheme), v.scheme);
  check('Light: the chosen option is marked', (await top.nth(0).getAttribute('aria-pressed')) === 'true' && (await top.nth(1).getAttribute('aria-pressed')) === 'false' && (await full.nth(0).getAttribute('aria-pressed')) === 'true');
  check('English text is unchanged', /Your life is your greatest project\./.test(await p.locator('h1').innerText()));
  await p.reload({ waitUntil: 'networkidle' });
  v = await look(p);
  check('Light survives a reload, and the server sends it', v.theme === 'light' && v.bg === WHITE && /data-theme="light"/.test(await (await p.request.get(B + '/')).text()), JSON.stringify(v));
  check('Light: the browser bar colour is white', v.themeColor === '#ffffff', v.themeColor);
  // the primary button keeps white text on a blue that is dark enough
  const cta = await p.locator('header a[href="/signup"]').evaluate((el) => {
    const s = getComputedStyle(el);
    const lum = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const a = lum(s.color), b = lum(s.backgroundColor);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  check('Light: white on the primary button passes AA', cta >= 4.5, cta.toFixed(2));
  await p.screenshot({ path: OUT + '22-landing-light.png', fullPage: true });

  // carries into the sign-in pages
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  v = await look(p);
  check('/login is light too', v.theme === 'light' && v.bg === WHITE, JSON.stringify(v));
  check('/login has the labelled switch', (await p.locator('[data-theme-switch] button[data-theme-option]').count()) === 3 && (await p.locator('[data-theme-switch] [data-theme-option=light]').getAttribute('aria-pressed')) === 'true');
  await p.screenshot({ path: OUT + '22-login-light.png', fullPage: true });
  await p.goto(B + '/privacy', { waitUntil: 'networkidle' });
  v = await look(p);
  check('/privacy is light and has the switch', v.theme === 'light' && v.bg === WHITE && (await p.locator('footer [data-theme-switch] button').count()) === 3, JSON.stringify(v));

  // ───────────── sign up: the app itself
  const email = `theme_${stamp}@example.com`;
  await p.goto(B + '/signup'); await p.fill('#email', email); await p.fill('#password', 'correct-horse-9'); await p.click('button[type=submit]');
  await p.waitForURL('**/onboarding');
  v = await look(p);
  check('onboarding is light', v.theme === 'light' && v.bg === WHITE, JSON.stringify(v));
  const U = psql(`select id from auth.users where email='${email}'`);
  psql(`update profiles set onboarding_completed_at = now(), display_name='Thea' where id='${U}'; update pillar_scores set score = 20 where user_id='${U}';`);
  await p.goto(B + '/dashboard', { waitUntil: 'networkidle' });
  v = await look(p);
  check('the dashboard is light after signing up', v.theme === 'light' && v.bg === WHITE && v.textLum < 0.05, JSON.stringify(v));
  check('the sidebar has the compact switch', (await p.locator('aside [data-theme-switch-compact] button').count()) === 3 && (await p.locator('aside [data-theme-switch-compact] [data-theme-option=light]').getAttribute('aria-pressed')) === 'true');
  const sidebar = await p.locator('aside').evaluate((el) => getComputedStyle(el).backgroundColor);
  check('the sidebar is white, not a dark leftover', sidebar === WHITE, sidebar);
  for (const [path, name] of [['/dashboard', 'dashboard'], ['/challenges', 'challenges'], ['/journey', 'journey'], ['/squad', 'squad'], ['/profile', 'profile']]) {
    await p.goto(B + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    v = await look(p);
    // Anything still painted in the dark theme's colours on a light page is a leftover.
    const leftovers = await p.evaluate(() => {
      const dark = ['rgb(6, 10, 19)', 'rgb(12, 18, 32)', 'rgb(18, 26, 44)', 'rgb(26, 36, 57)', 'rgb(5, 8, 15)'];
      return [...document.querySelectorAll('body *')].filter((el) => dark.includes(getComputedStyle(el).backgroundColor) && el.getBoundingClientRect().width > 0).map((el) => el.tagName.toLowerCase() + '.' + String(el.className).slice(0, 60)).slice(0, 5);
    });
    check(`${path} is light with no dark surfaces left`, v.theme === 'light' && v.bg === WHITE && leftovers.length === 0, leftovers.join(' ¦ ') || JSON.stringify(v));
    await p.screenshot({ path: OUT + `22-${name}-light.png`, fullPage: true });
  }

  // Profile: the Appearance card
  const card = p.locator('#appearance');
  check('Profile has an Appearance card next to Language', /Appearance/.test(await card.innerText()) && (await card.locator('[data-theme-switch] button').count()) === 3 && (await p.locator('#language').count()) === 1);
  await card.locator('[data-theme-option=dark]').click();
  await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
  await p.waitForFunction(() => document.cookie.includes('ascend_theme=dark'));
  v = await look(p);
  check('Dark from Profile restores the dark background', v.bg === DARK_BG && v.textLum > 0.7 && (await card.locator('[data-theme-option=dark]').getAttribute('aria-pressed')) === 'true', JSON.stringify(v));
  await p.reload({ waitUntil: 'networkidle' });
  v = await look(p);
  check('Dark survives a reload', v.theme === 'dark' && v.bg === DARK_BG && v.themeColor === '#060a13', JSON.stringify(v));
  // keyboard
  await card.locator('[data-theme-option=dark]').focus();
  await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
  check('the switch works from the keyboard', (await look(p)).bg === WHITE);
  await card.locator('[data-theme-option=dark]').click();
  await p.waitForFunction(() => document.cookie.includes('ascend_theme=dark'));
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  // ───────────── System follows the device
  for (const scheme of ['light', 'dark']) {
    const sctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 }, colorScheme: scheme, reducedMotion: 'reduce' });
    const s = await sctx.newPage();
    await s.goto(B + '/', { waitUntil: 'networkidle' });
    check(`a ${scheme} device still starts light until System is chosen`, (await look(s)).bg === WHITE);
    await s.locator('header [data-theme-switch-compact] [data-theme-option=system]').click();
    await s.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'system');
    await s.waitForFunction(() => document.cookie.includes('ascend_theme=system'));
    await s.reload({ waitUntil: 'networkidle' });
    v = await look(s);
    check(`System on a ${scheme} device is ${scheme}`, v.theme === 'system' && v.bg === (scheme === 'light' ? WHITE : DARK_BG) && v.contrast >= 7, JSON.stringify(v));
    if (scheme === 'light') {
      await s.emulateMedia({ colorScheme: 'dark' });
      check('System follows the device when it changes, without a reload', (await look(s)).bg === DARK_BG);
      await s.emulateMedia({ colorScheme: 'light' });
      check('System offers both browser bar colours', (await look(s)).themeColor === '#ffffff|#060a13', (await look(s)).themeColor);
    }
    await sctx.close();
  }

  // ───────────── a 390px phone
  const pctx = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const ph = await handler(await pctx.newPage());
  await pctx.addCookies([{ name: 'ascend_theme', value: 'dark', url: B }]);
  await ph.goto(B + '/', { waitUntil: 'networkidle' });
  check('phone, dark: no sideways scroll on the landing page', await noOverflow(ph));
  const head = await ph.locator('header').first().evaluate((el) => ({ right: Math.max(...[...el.querySelectorAll('a,button')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect().right)), width: window.innerWidth }));
  check('phone: everything in the header fits inside the screen', head.right <= head.width, JSON.stringify(head));
  const footerSwitch = ph.locator('footer [data-theme-switch]');
  check('phone: the labelled switch is in the footer', await footerSwitch.isVisible());
  await footerSwitch.locator('[data-theme-option=light]').tap();
  await ph.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
  await ph.waitForFunction(() => document.cookie.includes('ascend_theme=light'));
  v = await look(ph);
  check('phone: Light from the footer works', v.bg === WHITE, JSON.stringify(v));
  check('phone, light: no sideways scroll on the landing page', await noOverflow(ph));
  await ph.screenshot({ path: OUT + '22-landing-light-phone.png', fullPage: true });
  await ph.goto(B + '/login', { waitUntil: 'networkidle' });
  check('phone, light: no sideways scroll on /login', (await noOverflow(ph)) && (await ph.locator('[data-theme-switch]').isVisible()));
  await ph.fill('#email', email); await ph.fill('#password', 'correct-horse-9'); await ph.click('button[type=submit]');
  await ph.waitForURL('**/dashboard**');
  await ph.waitForLoadState('networkidle');
  v = await look(ph);
  check('phone: the dashboard is light and does not scroll sideways', v.bg === WHITE && (await noOverflow(ph)), JSON.stringify(v));
  await ph.screenshot({ path: OUT + '22-dashboard-light-phone.png', fullPage: true });
  await ph.goto(B + '/profile', { waitUntil: 'networkidle' });
  check('phone: Profile has the Appearance control and does not scroll sideways', (await ph.locator('#appearance [data-theme-switch] button').count()) === 3 && (await noOverflow(ph)));
  await ph.locator('#appearance').scrollIntoViewIfNeeded();
  await ph.screenshot({ path: OUT + '22-profile-light-phone.png' });

  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
