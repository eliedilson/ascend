// A better fit for Angola: use less data, kwanza first, and local ways to pay for premium.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && x !== undefined && x !== null ? ' :: ' + String(x).slice(0, 500) : '')); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { let v = false; try { v = await fn(); } catch {} if (v) return v; if (Date.now() > end) return false; await sleep(250); } };
const first = (e) => String((e && e.message) || e).split('\n')[0];
const part = async (name, fn) => { try { await fn(); } catch (e) { check(name + ': every step ran', false, first(e)); } };
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, p, body) => { const r = await fetch(`${API}/rest/v1/${p}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch {} return { status: r.status, data, text }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const store = (tok, method, p, body, headers = {}) => fetch(`${API}/storage/v1/${p}`, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), ...headers }, body });
const said = (r) => (r.data && r.data.message) || r.text;
const stamp = String(Date.now()).slice(-7);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const fresh = async (tag, { locale = 'en-US', mobile = false, headers } = {}) => {
    const ctx = await browser.newContext({ ...(mobile ? devices['Pixel 7'] : { viewport: { width: 1280, height: 900 } }), locale, ...(headers ? { extraHTTPHeaders: headers } : {}), permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    page.on('dialog', (d) => d.accept().catch(() => undefined));
    return { ctx, page, email: `${tag}38${stamp}@example.com` };
  };
  const person = async (tag, name, options) => {
    const who = await fresh(tag, options);
    await who.page.goto(B + '/signup'); await who.page.fill('#email', who.email); await who.page.fill('#password', 'correct-horse-9'); await who.page.click('button[type=submit]'); await who.page.waitForURL('**/onboarding', { timeout: 60000 });
    who.id = psql(`select id from auth.users where email='${who.email}'`); who.tok = await token(who.email); who.name = name;
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', mission_statement='To keep climbing, one step at a time.' where id='${who.id}'`);
    return who;
  };
  const signIn = async (who) => { await who.page.goto(B + '/login'); await who.page.fill('#email', who.email); await who.page.fill('#password', 'correct-horse-9'); await who.page.click('button[type=submit]'); await who.page.waitForURL('**/dashboard', { timeout: 60000 }); };
  const text = (page, sel = 'main') => page.locator(sel).first().innerText();
  const cookie = async (who) => ((await who.ctx.cookies()).find((c) => c.name === 'ascend_data') || {}).value || '';

  const ana = await person('ana', 'Ana'), adm = await person('adm', 'Ada');
  psql(`insert into platform_admins (user_id) values ('${adm.id}') on conflict do nothing`);
  const p = ana.page;

  // ───────────────────────────── use less data ─────────────────────────────
  const uc = psql(`with ch as (insert into challenges (creator_id,title,description,pillars,difficulty,target_value,unit,duration_days,verification_level) values ('${ana.id}','Walk at dawn','','{body}',2,3,'walks',14,'self') returning id) insert into user_challenges (user_id, challenge_id, status, visibility, start_date, deadline, progress) select '${ana.id}', id, 'active', 'private', current_date, current_date + 14, 0 from ch returning id`).split('\n')[0];
  await part('use less data', async () => {
    const JPEG = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d'); x.fillStyle = '#246'; x.fillRect(0, 0, 320, 240); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; }), 'base64');
    const path = `${ana.id}/${uc}/${Date.now()}.jpg`;
    const up = await store(ana.tok, 'POST', `object/proofs/${path}`, JPEG, { 'Content-Type': 'image/jpeg' });
    const row = await rest(ana.tok, 'POST', 'proofs', { user_challenge_id: uc, user_id: ana.id, kind: 'photo', file_path: path, file_name: 'photo.jpg' });
    if (up.status >= 300 || row.status >= 300) throw new Error('photo: ' + up.status + ' ' + row.text);
    psql(`update profiles set avatar_url='${B}/icon-192.png' where id='${ana.id}'`);

    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('img[data-proof-photo]');
    check('by default a proof photo is simply shown', (await p.locator('[data-load-image]').count()) === 0 && (await cookie(ana)) === '');
    await p.goto(B + '/profile'); await p.locator('#app').evaluate((d) => (d.open = true)); await p.waitForSelector('[data-data-saver]'); await p.waitForLoadState('networkidle');
    check('the switch is off, and avatars are pictures', (await p.locator('[data-data-saver]').getAttribute('data-data-saver')) === 'off' && (await p.locator('[data-frame] img').count()) > 0 && (await p.locator('[data-data-saver-switch]').getAttribute('aria-checked')) === 'false');
    check('it says what it does', /Photos, book covers and profile pictures wait until you tap them\./.test(await text(p)) && /remembered on this device/.test(await text(p)));
    await p.locator('[data-data-saver-switch]').click();
    check('switching it on is remembered on the device', await until(async () => (await cookie(ana)) === 'low') && await until(async () => (await p.locator('[data-data-saver]').getAttribute('data-data-saver')) === 'on'));
    check('avatars become initials at once', await until(async () => (await p.locator('[data-frame] img').count()) === 0) && /A/.test(await p.locator('[data-frame]').first().innerText()));
    await p.screenshot({ path: OUT + '38-use-less-data.png', fullPage: true });

    const got = [];
    p.on('request', (r) => { if (/\/storage\/v1\/object\//.test(r.url())) got.push(r.url()); });
    await p.goto(B + `/challenges/${uc}`); await p.waitForSelector('[data-load-image]'); await p.waitForLoadState('networkidle');
    check('a proof photo waits for a tap, and nothing is downloaded', (await p.locator('img[data-proof-photo]').count()) === 0 && got.length === 0 && /Tap to load the photo/.test(await text(p, '[data-load-image]')), got.join(' '));
    await p.locator('[data-load-image]').click();
    check('a tap loads it', await until(() => p.locator('img[data-proof-photo]').evaluate((i) => i.complete && i.naturalWidth === 320)) && got.length === 1 && (await p.locator('[data-load-image]').count()) === 0);
    check('and it can still be opened full size', (await p.locator('a:has(img[data-proof-photo])').getAttribute('target')) === '_blank');

    psql(`insert into progress_logs (user_challenge_id, user_id, amount) values ('${uc}', '${ana.id}', 3)`);
    const done = await rpc(ana.tok, 'complete_challenge', { p_user_challenge_id: uc }); if (done.status >= 300) throw new Error(done.text);
    got.length = 0;
    await p.goto(B + '/journey'); await p.waitForSelector('#pictures'); await p.waitForLoadState('networkidle'); await p.click('#pictures summary'); await p.waitForSelector('[data-proof-pictures]'); await p.waitForLoadState('networkidle');
    check('the pictures on My Journey wait too', (await p.locator('[data-proof-pictures] [data-load-image]').count()) === 1 && (await p.locator('[data-proof-pictures] img').count()) === 0 && got.length === 0);
    await p.goto(B + '/recap'); await p.waitForSelector('[data-recap-photo]');
    check('and the photo on the week’s recap', (await p.locator('[data-recap-photo] [data-load-image]').count()) === 1 && (await p.locator('[data-recap-photo] img').count()) === 0);
    await p.goto(B + '/library'); await p.waitForSelector('main'); await p.waitForLoadState('networkidle');
    const covers = await p.locator('[data-book-cover]').count();
    check('book covers are drawn, not downloaded', (await p.locator('[data-book-cover] img').count()) === 0 && (covers === 0 || (await p.locator('[data-book-fallback]').count()) === covers), String(covers));

    // A phone whose own data saver is on, before anyone chose.
    const sav = await fresh('sav', { mobile: true, locale: 'pt-PT', headers: { 'Save-Data': 'on' } });
    sav.email = ana.email; await signIn(sav);
    await sav.page.goto(B + '/profile'); await sav.page.locator('#app').evaluate((d) => (d.open = true)); await sav.page.waitForSelector('[data-data-saver]');
    let s = await text(sav.page);
    check('a phone that asks to save data gets it without being asked', (await sav.page.locator('[data-data-saver]').getAttribute('data-data-saver')) === 'on' && (await sav.page.locator('[data-data-saver-auto]').count()) === 1 && (await cookie(sav)) === '' && (await sav.page.locator('[data-frame] img').count()) === 0);
    check('in Portuguese', /Usar menos dados/.test(s) && /Está ligado porque a poupança de dados deste telemóvel está ligada\./.test(s) && !/Use less data/.test(s), s.slice(-600));
    await sav.page.goto(B + `/challenges/${uc}`); await sav.page.waitForSelector('[data-load-image]');
    check('the photo button is in Portuguese and fits the phone', /Toca para carregar a foto/.test(await text(sav.page, '[data-load-image]')) && await sav.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await sav.page.waitForTimeout(1500); await sav.page.screenshot({ path: OUT + '38-photo-waits-pt-phone.png', fullPage: true });
    await sav.page.goto(B + '/profile'); await sav.page.locator('#app').evaluate((d) => (d.open = true)); await sav.page.waitForSelector('[data-data-saver-switch]'); await sav.page.waitForLoadState('networkidle');
    await sav.page.locator('[data-data-saver-switch]').click();
    check('the person’s own choice wins over the phone’s', await until(async () => (await cookie(sav)) === 'full') && await until(async () => (await sav.page.locator('[data-frame] img').count()) > 0) && (await sav.page.locator('[data-data-saver-auto]').count()) === 0);
    await sav.ctx.close();

    await p.goto(B + '/profile'); await p.locator('#app').evaluate((d) => (d.open = true)); await p.waitForSelector('[data-data-saver-switch]'); await p.waitForLoadState('networkidle');
    await p.locator('[data-data-saver-switch]').click();
    check('switching it off brings the pictures back', await until(async () => (await cookie(ana)) === 'full') && await until(async () => (await p.locator('[data-frame] img').count()) > 0));
    const out = await fresh('out', { headers: { 'Save-Data': 'on' } });
    await out.page.goto(B + '/'); await out.page.waitForSelector('body');
    check('the public pages still open with a data saver on', (await out.page.locator('h1').count()) > 0);
    await out.ctx.close();
  });

  // ───────────────────────────── kwanza first ─────────────────────────────
  await part('kwanza first', async () => {
    await p.goto(B + '/dreams/new'); await p.waitForSelector('#currency');
    check('a new dream starts in kwanza', (await p.inputValue('#currency')) === 'AOA' && /AOA/.test(psql(`select column_default from information_schema.columns where table_schema='public' and table_name='dreams' and column_name='currency'`)));
    await p.goto(B + '/money'); await p.waitForSelector('[data-money-form=new]'); await p.waitForLoadState('networkidle');
    const form = p.locator('[data-money-form=new]');
    await form.locator('[data-money-category=transport]').click();
    check('a category explains itself in local words', /Taxi, candongueiro, kupapata, fuel\./.test(await text(p, '[data-category-hint]')));
    await form.locator('[data-money-kind=income]').click();
    check('money that came in can be a kixikila', (await form.locator('[data-money-category=kixikila]').count()) === 1);
    await form.locator('[data-money-category=kixikila]').click();
    check('with a word on how to file what goes in', /Your turn to receive from the group\./.test(await text(p, '[data-category-hint]')));
    let r = await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'income', amount: 50000, category: 'kixikila', spent_on: new Date().toISOString().slice(0, 10) });
    check('the database takes it', r.status === 201, r.text.slice(0, 200));
    r = await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 50, category: 'kixikila', spent_on: new Date().toISOString().slice(0, 10) });
    check('but not as spending', r.status >= 400);
    await p.reload(); await p.waitForSelector('[data-money-form=new]');
    check('amounts are written the kwanza way', /Kz\s?50,000|50,000\s?Kz/.test(await text(p)), (await text(p)).slice(0, 400));
  });

  // ───────────────────────────── ways to pay ─────────────────────────────
  await part('local ways to pay', async () => {
    psql(`update premium_config set enabled = true, instructions = 'Send the receipt after paying.' where id; insert into premium_plans (name, months, price, currency, active, sort) select 'Um mês', 1, 15000, 'AOA', true, -50 where not exists (select 1 from premium_plans where name = 'Um mês')`);
    const save = (tok, m) => rpc(tok, 'admin_save_pay_method', { p_id: null, p_kind: m.kind, p_label: m.label ?? null, p_holder: m.holder ?? 'Utanha Lab, Lda', p_number: m.number, p_note: m.note ?? null, p_active: m.active ?? true, p_sort: m.sort ?? 0 });
    psql(`delete from premium_pay_methods`);
    let r = await save(ana.tok, { kind: 'multicaixa_express', number: '923456789' });
    check('only an admin can add a way to pay', r.status >= 400 && psql(`select count(*) from premium_pay_methods`) === '0', said(r));
    r = await rest(ana.tok, 'POST', 'premium_pay_methods', { kind: 'other', label: 'Mine', holder: 'Me myself', number: '12345' });
    check('nor by writing to the table', r.status >= 400);
    r = await save(adm.tok, { kind: 'multicaixa_express', number: '92345' });
    check('a phone number has to look like one', r.status >= 400 && /phone number with 9 to 15 digits/.test(said(r)), said(r));
    r = await save(adm.tok, { kind: 'bank_transfer', label: 'BAI', number: 'AO06 0040 0000 1234' });
    check('an Angolan IBAN has to be whole', r.status >= 400 && /AO06 followed by 21 digits/.test(said(r)), said(r));
    r = await save(adm.tok, { kind: 'other', number: 'ABC12345' });
    check('another way needs a name', r.status >= 400 && /give this way of paying a name/.test(said(r)), said(r));
    r = await save(adm.tok, { kind: 'multicaixa_express', number: '923 456 789', sort: 1 });
    const r2 = await save(adm.tok, { kind: 'bank_transfer', label: 'BAI', number: 'ao06 0040 0000 1234 5678 9012 3', note: 'Transfers between banks can take a day.', sort: 2 });
    const r3 = await save(adm.tok, { kind: 'unitel_money', number: '+244 923 456 789', sort: 3, active: false });
    check('good ones are saved, tidied', r.status < 300 && r2.status < 300 && r3.status < 300 && psql(`select string_agg(number, ',' order by sort) from premium_pay_methods`) === '923456789,AO06004000001234567890123,+244923456789', psql(`select string_agg(number, ',' order by sort) from premium_pay_methods`));

    await p.goto(B + '/premium'); await p.waitForSelector('[data-pay-methods]'); await p.waitForLoadState('networkidle');
    const kinds = await p.locator('[data-pay-method]').evaluateAll((els) => els.map((e) => e.getAttribute('data-pay-method')).join());
    check('a member sees the ways in use, in order', kinds === 'multicaixa_express,bank_transfer', kinds);
    const bank = p.locator('[data-pay-method=bank_transfer]');
    let s = await text(p, '[data-pay-methods]');
    check('each with its number set out to be read', (await text(bank, '[data-pay-number]')) === 'AO06 0040 0000 1234 5678 9012 3' && (await text(p, '[data-pay-method=multicaixa_express] [data-pay-number]')) === '923 456 789' && /Bank transfer · BAI/.test(s) && /Multicaixa Express/.test(s), s);
    check('whose account it is, and the note', /In the name of\s+Utanha Lab, Lda/.test(s) && /Transfers between banks can take a day\./.test(s) && !/Unitel/.test(s), s);
    await bank.locator('[data-pay-copy]').click();
    check('the number is copied without its spaces', await until(async () => (await p.evaluate(() => navigator.clipboard.readText())) === 'AO06004000001234567890123'));
    s = await text(p);
    check('the written instructions and the reference are still there', /Send the receipt after paying\./.test(s) && (await p.locator('[data-premium-reference]').count()) === 1);
    check('a plan in kwanza is priced the kwanza way', /Kz\s?15,000\.00/.test(s), s.slice(0, 700));
    await p.screenshot({ path: OUT + '38-ways-to-pay.png', fullPage: true });

    const eve = await fresh('eve', { locale: 'pt-PT', mobile: true }); eve.email = ana.email; await signIn(eve);
    await eve.page.goto(B + '/premium'); await eve.page.waitForSelector('[data-pay-methods]');
    s = await text(eve.page);
    check('in Portuguese, on a phone', /Em nome de/.test(s) && /Número de telemóvel/.test(s) && /Transferência · BAI/.test(s) && /15\s000,00\sKz/.test(s) && !/In the name of|Phone number|Bank transfer/.test(s) && await eve.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), s.slice(0, 900));
    await eve.page.waitForTimeout(1500); await eve.page.screenshot({ path: OUT + '38-ways-to-pay-pt-phone.png', fullPage: true });
    await eve.ctx.close();

    // The admin's own page.
    const a = adm.page;
    await a.goto(B + '/admin/payments'); await a.waitForSelector('[data-pay-method-form]'); await a.waitForLoadState('networkidle');
    check('the admin sees every way, the hidden one too', (await a.locator('[data-admin-pay-method]').count()) === 3 && (await a.locator('[data-admin-pay-method][data-active=false]').count()) === 1);
    await a.selectOption('#pay-kind', 'afrimoney'); await a.fill('#pay-number', '951 234 567'); await a.fill('#pay-holder', 'Utanha Lab, Lda'); await a.locator('[data-pay-method-form] button[type=submit]').click();
    check('one can be added from the page', await until(() => psql(`select count(*) from premium_pay_methods where kind='afrimoney' and number='951234567'`) === '1') && await until(async () => (await a.locator('[data-admin-pay-method]').count()) === 4));
    await a.selectOption('#pay-kind', 'multicaixa_express'); await a.fill('#pay-number', '12'); await a.fill('#pay-holder', 'Utanha Lab, Lda'); await a.locator('[data-pay-method-form] button[type=submit]').click();
    check('a wrong number is refused with the reason', await until(async () => /Write the number\.|phone number with 9 to 15 digits/.test(await text(a, '[data-pay-method-error]'))));
    const afri = a.locator('[data-admin-pay-method]', { hasText: 'Afrimoney' });
    await afri.locator('[data-pay-method-toggle]').click();
    check('one can be hidden', await until(() => psql(`select active from premium_pay_methods where kind='afrimoney'`) === 'f'));
    await afri.locator('[data-pay-method-delete]').click();
    check('and removed', await until(() => psql(`select count(*) from premium_pay_methods where kind='afrimoney'`) === '0'));
    check('what the admin did is in the log', Number(psql(`select count(*) from admin_actions where action like 'pay_method_%' and admin_id='${adm.id}'`)) >= 6);
    await a.screenshot({ path: OUT + '38-admin-ways-to-pay.png', fullPage: true });

    psql(`update premium_config set enabled = false where id`);
    r = await rest(ana.tok, 'GET', 'premium_pay_methods?select=number');
    check('while subscriptions are off, members are shown no account numbers', r.status < 300 && r.data.length === 0, r.text);
    r = await rest(null, 'GET', 'premium_pay_methods?select=number');
    check('and a visitor never is', r.status >= 400 || r.data.length === 0);
    psql(`update premium_config set enabled = true where id`);
  });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
