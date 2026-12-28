process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // the test's own calls to the local mock push service
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const ece = require('http_ece');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321', PUSH = 'https://127.0.0.1:4443';
const ANON = process.env.E2E_ANON_KEY;
const OUT = (process.env.E2E_OUT + '/');
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 260) : '')); if (!c) fails++; };
const stamp = Date.now();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, text, json }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const b64u = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// A device, as a browser would create it: its own key pair and secret.
function device(path) { const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys(); const auth = crypto.randomBytes(16); return { ecdh, auth, endpoint: PUSH + path, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } }; }
const open = (dev, call) => JSON.parse(ece.decrypt(Buffer.from(call.body, 'base64'), { version: 'aes128gcm', privateKey: dev.ecdh, authSecret: dev.auth }).toString());
const calls = async () => (await fetch(PUSH + '/calls')).json();
const calls2 = async () => (await (await fetch('https://127.0.0.1:4444/calls')).json()).filter(c => c.port === 4444);
const waitCalls = async (pred, ms = 8000) => { const end = Date.now() + ms; let c = []; while (Date.now() < end) { c = (await calls()).filter(pred); if (c.length) return c; await new Promise(r => setTimeout(r, 250)); } return c; };
const dismiss = async (pg) => { const k = pg.locator('dialog[open] button:has-text("Keep climbing")'); try { await k.waitFor({ timeout: 1200 }); await k.click(); await pg.waitForTimeout(300); } catch {} };

(async () => {
  await fetch(PUSH + '/reset'); await fetch('https://127.0.0.1:4444/reset');
  const browser = await chromium.launch();
  const errors = [];
  let r, t;

  // ── the app's own files, without signing in
  r = await fetch(B + '/manifest.webmanifest', { redirect: 'manual' }); const man = await r.json();
  check('manifest is served without signing in', r.status === 200 && man.display === 'standalone' && man.start_url === '/dashboard' && man.short_name === 'ASCEND', JSON.stringify(man).slice(0, 120));
  for (const i of man.icons) { const ir = await fetch(B + i.src); const buf = Buffer.from(await ir.arrayBuffer()); const w = buf.readUInt32BE(16); check(`icon ${i.src} is a ${i.sizes} PNG`, ir.status === 200 && `${w}x${buf.readUInt32BE(20)}` === i.sizes); }
  check('there is a maskable icon for Android', man.icons.some(i => i.purpose === 'maskable'));
  r = await fetch(B + '/sw.js', { redirect: 'manual' }); check('service worker is served, never cached', r.status === 200 && /no-cache/.test(r.headers.get('cache-control')));
  r = await fetch(B + '/offline.html', { redirect: 'manual' }); check('offline page is served', r.status === 200 && /You are offline/.test(await r.text()));
  r = await fetch(B + '/dashboard', { redirect: 'manual' }); check('signed-in pages still require signing in', r.status === 307 || r.status === 302, r.status);

  async function person(tag, display, opts = {}) {
    const ctx = await browser.newContext(opts.mobile ? { ...devices['Pixel 7'] } : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    await ctx.grantPermissions(['notifications'], { origin: B });
    const dev = device('/push/' + tag + stamp);
    // Headless Chromium has no push service to talk to, so the browser's own subscribe call is replaced with one that returns this test device.
    await ctx.addInitScript((d) => {
      // `asks`: the browser has not been asked yet. `auto`: nothing is remembered on the device. Otherwise the device is as it was before push was on by default.
      if (!d.auto && !d.asks && !localStorage.getItem('ascend-push-choice') && !sessionStorage.getItem('seen')) localStorage.setItem('ascend-push-choice', 'later');
      sessionStorage.setItem('seen', '1');
      let sub = null; const make = () => ({ endpoint: d.endpoint, toJSON: () => ({ endpoint: d.endpoint, keys: d.keys }), unsubscribe: async () => { sub = null; localStorage.removeItem('test-sub'); return true; } });
      if (localStorage.getItem('test-sub')) sub = make();
      // Headless Chromium always reports notifications as blocked; report them as allowed, as a phone would after the person taps Allow.
      if (window.Notification) { const key = 'test-permission'; Object.defineProperty(Notification, 'permission', { get: () => (d.asks ? localStorage.getItem(key) || 'default' : 'granted') }); Notification.requestPermission = async () => { localStorage.setItem(key, 'granted'); return 'granted'; }; }
      if (window.PushManager) { PushManager.prototype.subscribe = async function (o) { window.__subscribeOptions = { visible: o.userVisibleOnly, keyLength: o.applicationServerKey.byteLength }; sub = make(); localStorage.setItem('test-sub', '1'); return sub; }; PushManager.prototype.getSubscription = async function () { return sub; }; }
    }, { endpoint: dev.endpoint, keys: dev.keys, asks: !!opts.asks, auto: !!opts.auto });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    const email = `p10${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}', mission_statement='Climb a little every day.' where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    return { ctx, page, email, id, display, dev, tok: await token(email), username: psql(`select username from profiles where id='${id}'`) };
  }
  const a = await person('a', 'Ada', { mobile: true }), b = await person('b', 'Ben');
  const page = a.page;

  // ── phone: install card, banner, service worker
  await page.goto(B + '/dashboard'); await dismiss(page);
  await page.waitForFunction(() => navigator.serviceWorker.ready.then(r => !!r.active));
  check('service worker is active after the first page', true);
  check('page links the manifest and the Apple icon', (await page.locator('link[rel=manifest]').count()) === 1 && (await page.locator('link[rel=apple-touch-icon]').count()) === 1);
  check('theme colour and full-screen viewport are set', (await page.locator('meta[name=theme-color]').getAttribute('content')) === '#060a13' && /viewport-fit=cover/.test(await page.locator('meta[name=viewport]').getAttribute('content')));
  // Chrome's install offer cannot be triggered headlessly; fire the same event the browser fires.
  await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); });
  await page.waitForSelector('[aria-label="Install ASCEND"] button:has-text("Install")');
  await page.screenshot({ path: OUT + '01-banner.png' });
  await page.click('[aria-label="Install ASCEND"] button:has-text("Install")');
  await page.waitForFunction(() => window.__prompted === true);
  check('the banner’s Install button opens the browser’s install prompt', true);
  await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
  await page.click('[aria-label="Install ASCEND"] button[aria-label="Not now"]');
  await page.reload(); await page.waitForSelector('h1'); await page.waitForTimeout(600);
  check('“Not now” keeps the banner away', (await page.locator('[aria-label="Install ASCEND"]').count()) === 0);

  await page.goto(B + '/profile'); await page.waitForSelector('[data-install-mode="manual"]');
  check('profile explains how to install when the browser has not offered it', /browser’s menu/.test(await page.locator('#app').innerText()));
  await page.waitForSelector('[data-push-status="off"]');

  // ── offline
  // The offline page is a plain file: Portuguese unless the person chose English in the app.
  await a.ctx.addCookies([{ name: 'ascend_locale', value: 'en', url: B }]);
  await a.ctx.setOffline(true);
  await page.goto(B + '/challenges').catch(() => {}); await page.waitForSelector('h1:has-text("You are offline")');
  check('with no connection, the app shows its own offline page', true);
  await page.screenshot({ path: OUT + '02-offline.png' });
  await a.ctx.setOffline(false);
  await page.click('button:has-text("Try again")'); await page.waitForSelector('h1:has-text("Challenges")', { timeout: 15000 });
  check('“Try again” loads the page once back online', true);

  // ── turn push on from the phone
  await page.goto(B + '/profile'); await page.waitForSelector('[data-push-status="off"]');
  await page.click('button:has-text("Turn on push for this device")'); await page.waitForSelector('[data-push-status="on"]');
  const so = await page.evaluate(() => window.__subscribeOptions);
  check('the browser is asked for a visible-only subscription with the server’s 65-byte public key', so && so.visible === true && so.keyLength === 65, JSON.stringify(so));
  check('the device is stored for Ada', psql(`select count(*)||' '||max(label) from push_subscriptions where user_id='${a.id}'`) === '1 Android · Chrome', psql(`select label from push_subscriptions`));
  await page.locator('#app').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + '03-push-on.png' });
  await page.click('button:has-text("Send a test")'); await page.waitForSelector('text=It should appear on this device');
  let got = await waitCalls(c => c.path === '/push/a' + stamp);
  check('the test reaches the push service, signed and encrypted', got.length === 1 && got[0].method === 'POST' && /^vapid t=.+, k=.+/.test(got[0].auth) && got[0].encoding === 'aes128gcm', got[0] && got[0].auth.slice(0, 30));
  let msg = got.length ? open(a.dev, got[0]) : {};
  check('only Ada’s device key can read it, and it says the right thing', msg.title === 'Push notifications are working' && msg.link === '/notifications', JSON.stringify(msg));
  check('the encrypted body does not contain the text in the clear', got.length && !Buffer.from(got[0].body, 'base64').toString('latin1').includes('working'));
  await page.click('button:has-text("Send a test")'); await page.waitForSelector('text=wait a minute');
  check('a second test within a minute is refused', (await calls()).length === 1);

  // ── the service worker's own behaviour. The headless browser refuses to display notifications,
  //    so the worker file the phone downloads is run here with the browser's objects stood in.
  {
    const vm = require('vm'); const src = await (await fetch(B + '/sw.js')).text();
    const handlers = {}; const shown = []; const opened = []; const navigated = [];
    let windows = [];
    const self = { addEventListener: (n, f) => (handlers[n] = f), skipWaiting() {}, location: { origin: B },
      registration: { showNotification: async (title, o) => shown.push({ title, ...o }) },
      clients: { claim: async () => {}, matchAll: async () => windows, openWindow: async (l) => opened.push(l) } };
    vm.runInNewContext(src, { self, caches: { open: async () => ({ addAll: async () => {} }), keys: async () => [], match: async () => 'OFFLINE', delete: async () => {} }, fetch: async () => { throw new Error('offline'); }, URL, Promise });
    const fire = async (name, ev) => { let p; handlers[name]({ ...ev, waitUntil: (x) => (p = x), respondWith: (x) => (p = x) }); return p; };
    await fire('push', { data: { json: () => ({ title: 'Deadline tomorrow', body: 'Morning run streak', link: '/challenges/abc', tag: 't1' }) } });
    check('a push becomes a notification with the app icon', shown.length === 1 && shown[0].title === 'Deadline tomorrow' && shown[0].body === 'Morning run streak' && shown[0].icon === '/icons/icon-192.png' && shown[0].data.link === '/challenges/abc', JSON.stringify(shown[0]));
    await fire('push', { data: { json: () => ({ title: 'x', link: 'https://evil.example/steal' }) } });
    await fire('push', { data: { json: () => ({ title: 'x', link: '//evil.example' }) } });
    check('links pointing outside ASCEND are replaced with a safe one', shown[1].data.link === '/notifications' && shown[2].data.link === '/notifications');
    await fire('push', { data: { json: () => { throw new Error('not json'); } } });
    check('a malformed push still shows something rather than failing silently', shown[3].title === 'ASCEND');
    await fire('notificationclick', { notification: { close() {}, data: { link: '/challenges/abc' } } });
    check('tapping it opens the right screen when the app is closed', opened[0] === '/challenges/abc', opened.join());
    windows = [{ url: B + '/dashboard', focus: async function () { return this; }, navigate: async (l) => navigated.push(l) }];
    await fire('notificationclick', { notification: { close() {}, data: { link: '/squad' } } });
    check('…and reuses the open app when there is one', navigated[0] === '/squad' && opened.length === 1);
    const nav = await fire('fetch', { request: { mode: 'navigate' } }); let other = 'untouched'; handlers.fetch({ request: { mode: 'cors' }, respondWith: () => (other = 'handled') });
    check('only page loads fall back to the offline page; data requests are left alone', nav === 'OFFLINE' && other === 'untouched');
  }

  // ── a real event: Ben follows Ada, Ada's phone is pushed
  await fetch(PUSH + '/reset');
  await rpc(a.tok, 'join_community', { p_join: true }); await rpc(b.tok, 'join_community', { p_join: true });
  await b.page.goto(B + '/community?tab=people'); await dismiss(b.page); await b.page.waitForSelector('main li:has-text("Ada")');
  await b.page.locator('main li:has-text("Ada") button:has-text("Follow")').click(); await b.page.waitForSelector('main li:has-text("Ada") button:has-text("Following")');
  got = await waitCalls(c => c.path === '/push/a' + stamp);
  msg = got.length ? open(a.dev, got[0]) : {};
  check('Ben following Ada pushes to Ada’s phone within seconds', got.length === 1 && msg.title === 'Ben follows you' && msg.link === '/community/u/' + b.username, JSON.stringify(msg));
  check('Ben, who has no device, is sent nothing', (await calls()).length === 1);
  check('the notification is marked sent once', psql(`select push_status from notifications where user_id='${a.id}' and title='Ben follows you'`) === 'sent');

  // ── settings: switch one kind off
  await page.goto(B + '/profile'); await page.waitForSelector('input[aria-label="Squad activity: push"]');
  check('every kind has a Push switch, on by default', (await page.locator('input[aria-label$=": push"]').count()) === 10 && await page.isChecked('input[aria-label="Squad activity: push"]'));
  await page.uncheck('input[aria-label="Squad activity: push"]'); await page.click('button:has-text("Save notification settings")'); await page.waitForSelector('text="Saved."');
  await fetch(PUSH + '/reset');
  await rpc(b.tok, 'set_follow', { p_user: a.id, p_follow: false }); psql(`delete from notifications where user_id='${a.id}' and title='Ben follows you'`);
  await rpc(b.tok, 'set_follow', { p_user: a.id, p_follow: true });
  check('with Squad activity push off, it stays in the app only', psql(`select push_status||' '||in_app from notifications where user_id='${a.id}' and title='Ben follows you'`) === 'none true');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); check('profile has no sideways scroll on a phone with three switch columns', over <= 0, over);
  await page.locator('#notifications').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + '04-settings.png' });

  // ── the daily job also sends, and dead devices are forgotten
  await rpc(b.tok, 'save_push_subscription', { p_endpoint: PUSH + '/gone/b' + stamp, p_p256dh: b.dev.keys.p256dh, p_auth: b.dev.keys.auth, p_label: 'old phone' });
  await rpc(b.tok, 'save_push_subscription', { p_endpoint: 'https://127.0.0.1:4444/evil/b' + stamp, p_p256dh: b.dev.keys.p256dh, p_auth: b.dev.keys.auth, p_label: 'not a push service' });
  await rpc(b.tok, 'save_push_subscription', { p_endpoint: PUSH + '/push/b' + stamp, p_p256dh: b.dev.keys.p256dh, p_auth: b.dev.keys.auth, p_label: 'laptop' });
  psql(`select public.notify('${b.id}','deadline','Due tomorrow: Read one chapter','One day left.','/challenges','dl-test')`);
  check('a reminder for someone with a device waits to be pushed', psql(`select push_status from notifications where user_id='${b.id}' and dedupe_key='dl-test'`) === 'pending');
  r = await fetch(B + '/api/cron/notifications'); check('the scheduled job refuses callers without its secret', r.status === 401);
  r = await fetch(B + '/api/cron/notifications', { headers: { Authorization: 'Bearer test-cron-secret' } }); const cron = await r.json();
  check('the scheduled job sends pending pushes', r.status === 200 && cron.pushed === 1, JSON.stringify(cron));
  got = (await calls()).filter(c => c.path === '/push/b' + stamp);
  check('Ben’s live device received the reminder', got.length === 1 && open(b.dev, got[0]).title === 'Due tomorrow: Read one chapter');
  let wrong = null; try { open(a.dev, got[0]); } catch (e) { wrong = e; } check('another device’s key cannot read it', wrong !== null);
  check('a device the push service says is gone is forgotten', psql(`select count(*) from push_subscriptions where endpoint like '%/gone/%'`) === '0');
  check('an address that is not a push service is never contacted, and is dropped', (await calls2()).length === 0 && psql(`select count(*) from push_subscriptions where endpoint like '%4444%'`) === '0');
  r = await fetch(B + '/api/cron/notifications', { headers: { Authorization: 'Bearer test-cron-secret' } }); check('running the job again does not send it twice', (await r.json()).pushed === 0 && (await calls()).filter(c => c.path === '/push/b' + stamp).length === 1);

  // ── a failing push service does not break anything
  await rpc(b.tok, 'save_push_subscription', { p_endpoint: PUSH + '/fail/b' + stamp, p_p256dh: b.dev.keys.p256dh, p_auth: b.dev.keys.auth, p_label: 'flaky' });
  psql(`select public.notify('${b.id}','deadline','Due today','Last day.','/challenges','dl-test-2')`);
  await b.page.goto(B + '/dashboard'); await dismiss(b.page); await b.page.waitForSelector('h1');
  check('pages load normally while a push service is failing', (await b.page.locator('h1').count()) > 0);
  check('the failing device is kept for next time', psql(`select count(*) from push_subscriptions where endpoint like '%/fail/%'`) === '1');

  // ── permissions
  r = await rest(a.tok, 'GET', 'push_subscriptions?select=*'); check('devices cannot be read from the browser', r.status >= 400, r.status);
  r = await rest(a.tok, 'POST', 'push_subscriptions', { user_id: b.id, endpoint: PUSH + '/push/x', p256dh: a.dev.keys.p256dh, auth: a.dev.keys.auth }); check('…or written directly', r.status >= 400, r.status);
  for (const [fn, args] of [['claim_pending_pushes', {}], ['record_push_results', { p_ok: [], p_gone: [b.dev.endpoint] }], ['notify', { p_user: b.id, p_type: 'deadline', p_title: 'spam', p_body: '', p_link: '/', p_dedupe: 'x' }]]) { r = await rpc(a.tok, fn, args); check('members cannot call ' + fn, r.status === 403 || r.status === 404, r.status); }
  r = await rpc(a.tok, 'remove_push_subscription', { p_endpoint: PUSH + '/push/b' + stamp }); check('one person cannot remove another’s device', psql(`select count(*) from push_subscriptions where endpoint='${PUSH}/push/b${stamp}'`) === '1');
  r = await rpc(a.tok, 'push_state', { p_endpoint: PUSH + '/push/b' + stamp }); check('…or learn whether it exists', r.json.this_device === false && r.json.devices === 1, r.text);
  r = await rpc(a.tok, 'save_push_subscription', { p_endpoint: 'http://169.254.169.254/latest', p_p256dh: a.dev.keys.p256dh, p_auth: a.dev.keys.auth }); check('a non-https address is refused outright', r.status >= 400, r.status);
  r = await rpc(null, 'save_push_subscription', { p_endpoint: PUSH + '/push/anon', p_p256dh: a.dev.keys.p256dh, p_auth: a.dev.keys.auth }); check('signed-out visitors cannot register a device', r.status === 401 || r.status === 403, r.status);
  r = await rest(a.tok, 'PATCH', `notifications?user_id=eq.${a.id}`, { push_status: 'pending' }); check('a member cannot re-queue their own pushes', r.status >= 400, r.status);

  // ── suspended, and a device changing hands
  await fetch(PUSH + '/reset');
  psql(`select public.notify('${b.id}','deadline','While suspended','x','/challenges','dl-test-3'); update profiles set suspended_at = now(), suspended_reason='test' where id='${b.id}'`);
  await fetch(B + '/api/cron/notifications', { headers: { Authorization: 'Bearer test-cron-secret' } });
  check('a suspended account is not pushed', !(await calls()).some(c => { try { return open(b.dev, c).title === 'While suspended'; } catch { return false; } }));
  psql(`update profiles set suspended_at = null, suspended_reason = null where id='${b.id}'`);
  await rpc(b.tok, 'save_push_subscription', { p_endpoint: a.dev.endpoint, p_p256dh: a.dev.keys.p256dh, p_auth: a.dev.keys.auth, p_label: 'shared phone' });
  check('a device belongs to whoever enabled it last', psql(`select user_id from push_subscriptions where endpoint='${a.dev.endpoint}'`) === b.id && psql(`select count(*) from push_subscriptions where user_id='${a.id}'`) === '0');
  await page.goto(B + '/profile'); await page.waitForSelector('[data-push-status="off"]');
  check('Ada’s phone now shows push as off for her', true);
  await page.click('button:has-text("Turn on push for this device")'); await page.waitForSelector('[data-push-status="on"]');

  // ── turning off, and signing out
  await page.click('button:has-text("Turn off for this device")'); await page.waitForSelector('[data-push-status="off"]');
  check('turning off removes the device', psql(`select count(*) from push_subscriptions where user_id='${a.id}'`) === '0');
  await page.click('button:has-text("Turn on push for this device")'); await page.waitForSelector('[data-push-status="on"]');
  await page.click('#signout-form button[type=submit]'); await page.waitForURL(u => /\/(login)?$/.test(new URL(u).pathname), { timeout: 15000 });
  check('signing out removes this device, so the next person does not get Ada’s pushes', psql(`select count(*) from push_subscriptions where user_id='${a.id}'`) === '0');

  // ── desktop is unchanged
  await b.page.goto(B + '/profile'); await b.page.waitForSelector('#app'); await b.page.locator('#app').scrollIntoViewIfNeeded();
  check('no install banner on desktop', (await b.page.locator('[aria-label="Install ASCEND"]:visible').count()) === 0);
  await b.page.locator('#app').screenshot({ path: OUT + '05-desktop-card.png' });
  // ── on by default
  const subs = (id) => psql(`select count(*) from push_subscriptions where user_id='${id}'`);
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise(r => setTimeout(r, 200)); } return false; };
  const c = await person('c', 'Cleo', { auto: true });
  await c.page.goto(B + '/dashboard'); await c.page.waitForSelector('[data-mission-hero]');
  check('on a device that already allows notifications, push turns on by itself', await until(() => subs(c.id) === '1') && (await c.page.locator('[data-push-prompt]').count()) === 0, subs(c.id));
  await c.page.goto(B + '/profile'); await c.page.waitForSelector('[data-push-status="on"]');
  await c.page.click('button:has-text("Turn off for this device")'); await c.page.waitForSelector('[data-push-status="off"]');
  await c.page.goto(B + '/dashboard'); await c.page.waitForSelector('[data-mission-hero]'); await c.page.waitForTimeout(1500);
  check('once a person turns push off, it stays off', subs(c.id) === '0' && (await c.page.locator('[data-push-prompt]').count()) === 0, subs(c.id));

  const d = await person('d', 'Dora', { asks: true, mobile: true });
  await d.page.goto(B + '/dashboard'); await d.page.waitForSelector('[data-push-prompt="ask"]');
  check('where the browser still has to ask, one card offers to turn notifications on', /Turn on notifications/.test(await d.page.locator('[data-push-prompt]').innerText()) && subs(d.id) === '0');
  await d.page.screenshot({ path: OUT + '10-push-prompt-phone.png' });
  await d.page.click('[data-push-allow]'); await d.page.waitForSelector('[data-push-prompt="on"]');
  check('one tap turns them on for this device', subs(d.id) === '1' && /Notifications are on/.test(await d.page.locator('[data-push-prompt]').innerText()));
  await d.page.reload(); await d.page.waitForSelector('[data-mission-hero]'); await d.page.waitForTimeout(800);
  check('and the card does not come back', (await d.page.locator('[data-push-prompt]').count()) === 0 && subs(d.id) === '1');

  const e = await person('e', 'Eli', { asks: true });
  await e.page.goto(B + '/dashboard'); await e.page.waitForSelector('[data-push-prompt="ask"]');
  await e.page.click('[data-push-later]');
  await e.page.reload(); await e.page.waitForSelector('[data-mission-hero]'); await e.page.waitForTimeout(800);
  check('“Not now” is remembered: nothing is asked again and nothing is turned on', (await e.page.locator('[data-push-prompt]').count()) === 0 && subs(e.id) === '0');
  await e.page.goto(B + '/profile'); await e.page.waitForSelector('[data-push-status="off"]');
  check('Profile still offers it after “Not now”', (await e.page.locator('button:has-text("Turn on push for this device")').count()) === 1);

  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
