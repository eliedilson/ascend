// Premium, paid for outside the app: a member pays by transfer, sends a picture of the receipt
// on /premium, an admin reviews it on /admin/payments, and approval unlocks premium until a
// date. Subscriptions are OFF until an admin switches them on, and then everything is as before
// for everybody. Storage (the private "receipts" bucket) is the stand-in on port 4050, the AI
// is the stand-in with no credit (every coach answer is the built-in one, so the allowance is
// read from ai_requests), and the WhatsApp alert goes to a stand-in on port 4060.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const crypto = require('crypto');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321', WA = 'http://127.0.0.1:4060', ANON = process.env.E2E_ANON_KEY;
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0; const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + String(x).slice(0, 300) : '')); if (!c) fails++; };
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, text: await r.text() }; };
const rpc = (tok, fn, args) => rest(tok, 'POST', 'rpc/' + fn, args);
const store = (tok, method, p, body, headers = {}) => fetch(`${API}/storage/v1/${p}`, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + (tok || ANON), ...headers }, body });
// A question to the database that never stops the run: a statement that fails answers "ERR …".
const sql = (statement) => { try { return psql(statement); } catch (e) { return 'ERR ' + (String(e.stderr || e.message).split('\n').find((l) => /ERROR/.test(l)) || ''); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { let v = false; try { v = await fn(); } catch {} if (v) return v; if (Date.now() > end) return false; await sleep(250); } };
const first = (e) => String((e && e.message) || e).split('\n')[0];
// One part of the journey. If a step in it throws, that is one failed check and the next part still runs.
const part = async (name, fn) => { try { await fn(); } catch (e) { check(name + ': every step ran', false, first(e)); } };
const wa = async (p, method = 'GET') => { try { return await (await fetch(WA + p, { method })).json(); } catch { return null; } };
const notes = (uid, type) => Number(sql(`select count(*) from notifications where user_id='${uid}' and type='${type}'`));
const receipts = (prefix) => Number(sql(`select count(*) from storage.objects where bucket_id='receipts' and name like '${prefix}%'`));
const daysLeft = (uid) => Number(sql(`select round((extract(epoch from (until - now())) / 86400.0)::numeric, 2) from premium_members where user_id='${uid}'`));
const state = async (tok) => { const r = await rpc(tok, 'premium_state', {}); try { const j = JSON.parse(r.text); return j && typeof j === 'object' ? j : {}; } catch { return {}; } };
const requests = (uid) => Number(sql(`select count(*) from ai_requests where user_id='${uid}' and created_at > now() - interval '24 hours'`));
const TEXT_FILE = [{ kind: 'text', name: 'plan.txt', text: 'Week one: walk daily.\nWeek two: add strength.' }];
(async () => {
  const browser = await chromium.launch();
  const started = sql(`select now()`);
  const signUp = async (name) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    // Headless Chromium has no speech recognition; with a stand-in the "talk" button is drawn, so its lock can be seen.
    await context.addInitScript(() => { if (!window.SpeechRecognition && !window.webkitSpeechRecognition) window.SpeechRecognition = window.webkitSpeechRecognition = class { start() {} stop() { this.onend && this.onend(); } abort() {} }; });
    const page = await context.newPage();
    page.on('dialog', (d) => d.accept().catch(() => undefined));
    const email = `pm_${name.toLowerCase()}_${Date.now()}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}' where id='${id}';`);
    return { context, page, email, id, name, username: psql(`select username from profiles where id='${id}'`), tok: await token(email) };
  };
  const chat = async (who, attachments) => { const r = await who.context.request.post(B + '/api/coach/chat', { data: { conversationId: null, message: 'What should I focus on this week?', ...(attachments ? { attachments } : {}) }, timeout: 120000 }); let json = null; try { json = await r.json(); } catch {} return { status: r.status(), json }; };
  const status = async (pg) => { await pg.goto(B + '/premium'); await pg.waitForSelector('[data-premium-status]', { timeout: 20000 }); return pg.locator('[data-premium-status]').first().getAttribute('data-premium-status'); };
  const overflow = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  // "Not found": the 404 status, or the app's own not-found page, and never the confirmation itself.
  const missing = async (pg, path) => { const resp = await pg.goto(B + path); await pg.waitForLoadState('networkidle').catch(() => undefined); const t = await pg.locator('body').innerText(); return ((resp && resp.status() === 404) || /not found|could not be found|404|isn’t on the map/i.test(t)) && (await pg.locator('[data-confirmation]').count()) === 0; };
  // Typing into a marked field, whether the mark is on the field or on what wraps it.
  const fillIn = async (loc, value) => { try { await loc.first().fill(value, { timeout: 5000 }); } catch { await loc.first().locator('input, textarea').first().fill(value, { timeout: 5000 }); } };
  const press = async (loc) => { try { await loc.first().click({ timeout: 5000 }); } catch { await loc.first().evaluate((e) => e.click()); } };

  const ada = await signUp('Ada'), mira = await signUp('Mirabel'), ben = await signUp('Ben');
  psql(`insert into platform_admins (user_id) values ('${ada.id}');`);
  const page = ada.page; // the admin
  // A receipt: a picture drawn here, at run time.
  const PNG = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 800; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 800); x.fillStyle = '#135'; x.fillRect(40, 40, 520, 90); x.fillStyle = '#111'; x.font = '28px sans-serif'; x.fillText('Bank transfer receipt', 60, 220); x.fillText('Amount sent', 60, 280); for (let i = 0; i < 12; i++) x.fillRect(60, 340 + i * 30, 300 + ((i * 53) % 180), 6); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await wa('/__reset', 'POST');

  let planId = '', ref = '', P1 = '', P2 = '', P3 = '', until1 = '';
  const INSTRUCTIONS = 'Pay by bank transfer to IBAN PT50 0000 0000 0000 0000.\nWrite your reference in the transfer. <b>bold</b>';
  const WHATSAPP = '+351 912 345 678';
  const REJECT_REASON = 'The picture is too dark to read the amount.';
  const sendByRpc = async (who, extension = 'png') => { const id = crypto.randomUUID(); const path = `${who.id}/${id}/receipt.${extension}`; const up = await store(who.tok, 'POST', `object/receipts/${path}`, PNG, { 'Content-Type': 'image/png' }); const r = await rpc(who.tok, 'submit_payment', { p_id: id, p_plan: planId, p_receipt_path: path, p_note: null }); return { id, path, up: up.status, r }; };
  const sendReceipt = async (who, note) => {
    const p = who.page;
    await p.goto(B + '/premium'); await p.waitForSelector('[data-premium-status]', { timeout: 20000 });
    await p.waitForSelector(`[data-premium-plan="${planId}"]`, { state: 'attached', timeout: 15000 });
    await press(p.locator(`[data-premium-plan="${planId}"]`));
    await p.setInputFiles('input[type=file][data-premium-receipt]', { name: 'receipt.png', mimeType: 'image/png', buffer: PNG });
    if (note && (await p.locator('[data-premium-note]').count())) await fillIn(p.locator('[data-premium-note]'), note);
    await p.waitForSelector('[data-premium-send]:not([disabled])', { timeout: 20000 });
    await p.click('[data-premium-send]');
    await p.waitForSelector('[data-premium-status="pending"]', { timeout: 30000 });
    return sql(`select id from premium_payments where user_id='${who.id}' and status='pending' order by created_at desc limit 1`);
  };
  const row = async (id, filter) => {
    await page.goto(B + '/admin/payments');
    if (filter) { await page.waitForSelector(`[data-payments-filter="${filter}"]`, { timeout: 15000 }); if (!(await page.locator(`[data-payment="${id}"]`).count())) await page.click(`[data-payments-filter="${filter}"]`); }
    await page.waitForSelector(`[data-payment="${id}"]`, { timeout: 15000 });
    return page.locator(`[data-payment="${id}"]`).first();
  };
  const confirm = async (r) => { const inRow = await until(async () => (await r.locator('[data-confirm]').count()) > 0, 3000); await (inRow ? r.locator('[data-confirm]') : page.locator('[data-confirm]')).first().click({ timeout: 10000 }); };

  // ── 1. off until an admin switches it on: nothing is locked for anybody ──
  await part('off by default', async () => {
    check('subscriptions are off until an admin switches them on', sql(`select enabled::text from premium_config`) === 'false', sql(`select row_to_json(c) from premium_config c`));
    let s = await state(mira.tok);
    check('while off, everybody counts as premium', s.enabled === false && s.premium === true, JSON.stringify(s));
    check('while off, the premium page says so', (await status(mira.page)) === 'off');
    await mira.page.goto(B + '/profile'); await mira.page.waitForSelector('#delete', { state: 'attached' });
    check('while off, the profile has no premium card', (await mira.page.locator('[data-premium-card]').count()) === 0);
    await mira.page.goto(B + '/coach'); await mira.page.waitForSelector('[data-attach]');
    check('while off, the paperclip and the talk button are not locked', (await mira.page.locator('[data-attach][data-locked="true"]').count()) === 0 && (await mira.page.locator('[data-talk-start][data-locked="true"]').count()) === 0 && (await mira.page.locator('[data-premium-note-lock]').count()) === 0);
    const before = requests(mira.id);
    const c = await chat(mira, TEXT_FILE);
    check('while off, the coach takes a message with an attachment', c.status === 200 && Array.isArray(c.json?.messages), `${c.status} ${JSON.stringify(c.json).slice(0, 120)}`);
    check('and that message counts once against the daily allowance', requests(mira.id) === before + 1, `${before} -> ${requests(mira.id)}`);
  });

  // ── 2. an admin sets it up: a plan, the payment instructions, then on ──
  const adaTok = ada.tok;
  await part('setting up', async () => {
    let x = await rpc(adaTok, 'admin_save_premium_config', { p_enabled: true, p_instructions: 'Pay by transfer.', p_whatsapp: null });
    check('subscriptions cannot be switched on without a plan', x.status >= 400 && sql(`select enabled::text from premium_config`) === 'false', `${x.status} ${x.text}`);
    const ui = await (async () => {
      await page.goto(B + '/admin/payments'); await page.waitForSelector('form[data-premium-settings]', { timeout: 20000 });
      const form = page.locator('form[data-premium-settings]');
      const box = form.locator('input[name=enabled]');
      if (!(await box.isChecked())) await box.evaluate((e) => e.click());
      await form.locator('textarea[name=instructions]').fill('Pay by transfer.');
      await form.locator('button[type=submit]').first().click();
      await page.waitForSelector('[data-settings-error]', { timeout: 15000 });
      return (await page.locator('[data-settings-error]').first().innerText()).trim();
    })().catch((e) => 'THREW ' + first(e));
    check('and the settings form says why, in a sentence', ui.length > 5 && !ui.startsWith('THREW') && sql(`select enabled::text from premium_config`) === 'false', ui);
    check('the page says which WhatsApp alert the server is set up for', (await page.locator('[data-whatsapp-configured]').first().getAttribute('data-whatsapp-configured').catch(() => null)) === 'callmebot', String(await page.locator('[data-whatsapp-configured]').first().getAttribute('data-whatsapp-configured').catch(() => 'none found')));
    check('and that Telegram alerts are set up', (await page.locator('[data-telegram-configured]').first().getAttribute('data-telegram-configured').catch(() => null)) === 'yes');
    check('a member can be given premium by hand from the same page', (await page.locator('form[data-premium-by-hand] input[name=username]').count()) === 1 && (await page.locator('form[data-premium-by-hand] input[name=until][type=date]').count()) === 1 && (await page.locator('form[data-premium-by-hand] input[name=reason]').count()) === 1);

    // the plan, through the form
    const made = await (async () => {
      await page.goto(B + '/admin/payments'); await page.waitForSelector('form[data-plan-form]', { timeout: 20000 });
      const form = page.locator('form[data-plan-form]');
      await form.locator('[name=name]').fill('Monthly');
      await form.locator('[name=months]').fill('1');
      await form.locator('[name=price]').fill('9.99');
      const currency = form.locator('[name=currency]');
      if ((await currency.evaluate((e) => e.tagName)) === 'SELECT') await currency.selectOption('EUR'); else await currency.fill('EUR');
      await form.locator('button[type=submit]').first().click();
      return until(() => /^[0-9a-f-]{36}$/.test(sql(`select id from premium_plans where name='Monthly'`)), 15000);
    })().catch((e) => 'THREW ' + first(e));
    planId = sql(`select id from premium_plans where name='Monthly'`);
    check('an admin adds a plan through the form', made === true && sql(`select months || '|' || price || '|' || currency || '|' || active from premium_plans where id='${planId}'`) === '1|9.99|EUR|true', `${made} ${sql(`select row_to_json(p) from premium_plans p`)}`);
    if (!/^[0-9a-f-]{36}$/.test(planId)) { await rpc(adaTok, 'admin_save_plan', { p_id: null, p_name: 'Monthly', p_months: 1, p_price: 9.99, p_currency: 'EUR', p_active: true, p_sort: 1 }); planId = sql(`select id from premium_plans where name='Monthly'`); }
    check('the plan is listed on the page', await until(async () => (await page.locator(`[data-plan="${planId}"]`).count()) === 1, 10000));
    x = await rpc(adaTok, 'admin_save_plan', { p_id: null, p_name: 'Yearly (old)', p_months: 12, p_price: 99, p_currency: 'EUR', p_active: false, p_sort: 2 });
    check('a plan can be kept but not offered', x.status < 300 && sql(`select count(*) from premium_plans where name='Yearly (old)' and not active`) === '1', `${x.status} ${x.text}`);

    x = await rpc(adaTok, 'admin_save_premium_config', { p_enabled: true, p_instructions: '   ', p_whatsapp: null });
    check('nor can they be switched on without payment instructions', x.status >= 400 && sql(`select enabled::text from premium_config`) === 'false', `${x.status} ${x.text}`);

    const on = await (async () => {
      await page.goto(B + '/admin/payments'); await page.waitForSelector('form[data-premium-settings]', { timeout: 20000 });
      const form = page.locator('form[data-premium-settings]');
      const box = form.locator('input[name=enabled]');
      if (!(await box.isChecked())) await box.evaluate((e) => e.click());
      await form.locator('textarea[name=instructions]').fill(INSTRUCTIONS);
      await form.locator('input[name=whatsapp]').fill(WHATSAPP);
      await form.locator('button[type=submit]').first().click();
      return until(() => sql(`select enabled::text from premium_config`) === 'true', 15000);
    })().catch((e) => 'THREW ' + first(e));
    check('with a plan and instructions, the form switches subscriptions on', on === true && sql(`select instructions from premium_config`).includes('<b>bold</b>') && /\n/.test(sql(`select instructions from premium_config`)), `${on} ${sql(`select row_to_json(c) from premium_config c`)}`);
    if (sql(`select enabled::text from premium_config`) !== 'true') await rpc(adaTok, 'admin_save_premium_config', { p_enabled: true, p_instructions: INSTRUCTIONS, p_whatsapp: WHATSAPP });
  });

  // ── 3. a free member: what is locked, and what is not ──
  await part('a free member', async () => {
    const s = await state(mira.tok);
    ref = String(s.reference || '');
    check('once on, a member who has not paid is not premium', s.enabled === true && s.premium === false && !s.pending, JSON.stringify(s));
    check('the admin can read the premium overview', (await state(adaTok)).enabled === true && (await rpc(adaTok, 'admin_premium_overview', {})).status < 300);
    check('the premium page shows them as free', (await status(mira.page)) === 'free');
    await mira.page.goto(B + '/profile'); await mira.page.waitForSelector('[data-premium-card]', { timeout: 15000 }).catch(() => undefined);
    check('the profile now has a premium card', (await mira.page.locator('[data-premium-card]').count()) === 1);

    await mira.page.goto(B + '/coach'); await mira.page.waitForSelector('[data-attach]');
    check('the paperclip is locked, and so is the talk button', (await mira.page.locator('[data-attach][data-locked="true"]').count()) === 1 && (await mira.page.locator('[data-talk-start]').count()) === (await mira.page.locator('[data-talk-start][data-locked="true"]').count()), `talk buttons: ${await mira.page.locator('[data-talk-start]').count()}`);
    await mira.page.locator('[data-attach]').first().click({ timeout: 5000 }).catch(() => undefined);
    await mira.page.waitForSelector('[data-premium-note-lock]', { timeout: 5000 }).catch(() => undefined);
    check('pressing it explains, with a way to the premium page', (await mira.page.locator('[data-premium-note-lock] a[href="/premium"]').count()) >= 1);

    let c = await chat(mira, TEXT_FILE);
    check('the server refuses an attachment from a free member', c.status === 403 && typeof c.json?.error === 'string', `${c.status} ${JSON.stringify(c.json).slice(0, 120)}`);
    const beforeReport = requests(mira.id);
    const rep = await mira.context.request.post(B + '/api/coach/report', { data: { kind: 'weekly', period: 'current' }, timeout: 120000 });
    const repJson = await rep.json().catch(() => null);
    check('a free member’s report is the built-in one', rep.status() === 200 && repJson?.fallback === true && sql(`select source from ai_reports where user_id='${mira.id}' and kind='weekly'`) === 'library', `${rep.status()} ${JSON.stringify(repJson)} requests ${beforeReport} -> ${requests(mira.id)}`);

    // ten a day: the AI stand-in never answers, so "asked the AI" is read from ai_requests (a row is written only inside the allowance)
    const have = requests(mira.id);
    if (have < 10) psql(`insert into ai_requests (user_id, kind) select '${mira.id}', 'coach' from generate_series(1, ${10 - have})`);
    else if (have > 10) psql(`delete from ai_requests where id in (select id from ai_requests where user_id='${mira.id}' order by created_at desc limit ${have - 10})`);
    c = await chat(mira);
    check('after ten messages in a day the built-in coach answers a free member', c.status === 200 && c.json?.fallback === true && c.json?.messages?.[1]?.source === 'library' && requests(mira.id) === 10, `${c.status} fallback ${c.json?.fallback} requests ${requests(mira.id)}`);
    psql(`delete from ai_requests where id in (select id from ai_requests where user_id='${mira.id}' order by created_at desc limit 1)`);
    c = await chat(mira);
    check('the tenth message of the day is still inside the allowance', c.status === 200 && requests(mira.id) === 10, String(requests(mira.id)));

    // five books of one's own, and no sixth (as in 24-library: the rows by hand, the sixth the real way)
    psql(`insert into user_books (id, user_id, title, format, chapters, length, text_path) select g.id, '${mira.id}', 'Book ' || g.n, 'txt', 1, 10, '${mira.id}/' || g.id || '/text.json' from (select gen_random_uuid() as id, n from generate_series(1, 5) n) g`);
    const nid = crypto.randomUUID();
    const up = await store(mira.tok, 'POST', `object/books/${mira.id}/${nid}/text.json`, JSON.stringify({ v: 1, chapters: [{ title: 'One', blocks: [{ kind: 'paragraph', text: 'Only a line.' }] }] }), { 'Content-Type': 'application/json' });
    const x = await rpc(mira.tok, 'add_user_book', { p_id: nid, p_title: 'Sixth', p_author: null, p_language: null, p_format: 'txt', p_chapters: 1, p_length: 12, p_text_path: `${mira.id}/${nid}/text.json`, p_cover_path: null });
    let said = x.status >= 400 ? x.text : '';
    if (!/premium/i.test(said)) {
      // The limit may live in the app's own step rather than in the database: then the dialog must say it.
      if (x.status < 300) psql(`delete from user_books where id='${nid}'`);
      said = await (async () => {
        await mira.page.goto(B + '/library'); await mira.page.waitForSelector('[data-my-books] .lib-shelf', { timeout: 20000 });
        await mira.page.click('[data-add-book]'); await mira.page.waitForSelector('[data-upload-dialog] [role=dialog]');
        const opened = await mira.page.locator('[data-upload-dialog]').innerText();
        if (/premium/i.test(opened)) return opened;
        const para = 'The gulls were up before the boats that morning, and Tomasz counted them twice before he went down to the quay. ';
        await mira.page.setInputFiles('[data-upload-input]', { name: 'sixth.txt', mimeType: 'text/plain', buffer: Buffer.from(`THE SIXTH BOOK\r\n\r\nCHAPTER I\r\n\r\n${para.repeat(6)}\r\n\r\n${para.repeat(6)}\r\n\r\nCHAPTER II\r\n\r\n${para.repeat(6)}\r\n\r\n${para.repeat(6)}\r\n`) });
        await mira.page.waitForSelector('[data-upload-confirm], [data-upload-error]', { timeout: 30000 });
        if (!(await mira.page.locator('[data-upload-error]').count())) { await mira.page.click('[data-upload-save]'); await mira.page.waitForFunction(() => !document.querySelector('[data-upload-dialog]') || document.querySelector('[data-upload-error]'), null, { timeout: 60000 }); }
        return (await mira.page.locator('[data-upload-error]').count()) ? mira.page.locator('[data-upload-error]').innerText() : 'the dialog closed without a word';
      })().catch((e) => 'THREW ' + first(e));
      await mira.page.keyboard.press('Escape').catch(() => undefined);
    }
    check('a free member’s sixth book is refused, with a sentence about premium', /premium/i.test(said) && sql(`select count(*) from user_books where user_id='${mira.id}'`) === '5', `upload ${up.status}, rpc ${x.status}: ${said}`);
  });

  // ── 4. the premium page: plan, instructions, reference, sending a receipt ──
  await part('sending a receipt', async () => {
    const p = mira.page;
    check('still free before anything is sent', (await status(p)) === 'free');
    const plan = await p.locator(`[data-premium-plan="${planId}"]`).first().innerText().catch(() => '');
    check('the plan is offered with its price', /Monthly/.test(plan) && /9[.,]99/.test(plan), plan.replace(/\n+/g, ' / '));
    check('a plan that is not offered is not shown', (await p.locator('[data-premium-plan]').count()) === 1 && !/Yearly \(old\)/.test(await p.locator('body').innerText()), String(await p.locator('[data-premium-plan]').count()));
    const ins = await p.locator('[data-premium-instructions]').first().evaluate((e) => ({ text: e.textContent, shown: e.innerText, bold: e.querySelectorAll('b, strong, script').length })).catch(() => ({ text: '', shown: '', bold: -1 }));
    check('the instructions are shown as written: markup stays text', ins.bold === 0 && ins.text.includes('<b>bold</b>'), JSON.stringify(ins));
    check('and a line break in them is kept', /0000\.\s*\n\s*Write your reference/.test(ins.shown), JSON.stringify(ins.shown));
    const shown = ((await p.locator('[data-premium-reference]').first().textContent().catch(() => '')) || '').trim();
    check('the member’s payment reference is shown, and is the one the database gives', /^ASC-[0-9A-F]{6}$/.test(shown) && shown === ref, `${shown} / ${ref}`);
    if (!ref) ref = shown;
    check('the reference is made from the account, not chosen', ref === 'ASC-' + crypto.createHash('md5').update(mira.id + 'ascend-ref').digest('hex').slice(0, 6).toUpperCase(), ref);
    await p.screenshot({ path: process.env.E2E_OUT + '/26-premium-member.png', fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(B + '/premium'); await p.waitForSelector('[data-premium-status]');
    check('at 390px the premium page is no wider than the screen', (await overflow(p)) <= 0, String(await overflow(p)));
    await p.setViewportSize({ width: 1280, height: 900 });

    P1 = await sendReceipt(mira, 'Sent this morning from my own account.').catch((e) => 'THREW ' + first(e));
    check('a receipt is sent from the page, and the page says it is waiting', /^[0-9a-f-]{36}$/.test(P1) && (await p.locator('[data-premium-status="pending"]').count()) === 1, P1);
    if (!/^[0-9a-f-]{36}$/.test(P1)) { const sent = await sendByRpc(mira); P1 = sql(`select id from premium_payments where id='${sent.id}'`); }
    const saved = sql(`select status || '|' || plan_id || '|' || plan_name || '|' || months || '|' || amount || '|' || currency || '|' || reference || '|' || coalesce(note, '') from premium_payments where user_id='${mira.id}'`);
    check('one payment is recorded, waiting, with the plan as it was that day', saved === `pending|${planId}|Monthly|1|9.99|EUR|${ref}|Sent this morning from my own account.`, saved);
    const path = sql(`select receipt_path from premium_payments where id='${P1}'`);
    check('the receipt is stored in the member’s own folder of the private bucket', new RegExp(`^${mira.id}/${P1}/receipt\\.(jpg|png|webp|pdf)$`).test(path) && receipts(mira.id + '/') === 1 && sql(`select count(*) from storage.objects where bucket_id='receipts' and name='${path}'`) === '1' && sql(`select public::text from storage.buckets where id='receipts'`) === 'false', `${path} (${receipts(mira.id + '/')} objects)`);
    const s = await state(mira.tok);
    check('waiting is not premium yet', s.premium === false && Boolean(s.pending), JSON.stringify(s));
    const again = await sendByRpc(mira);
    check('a second receipt cannot be sent while one is waiting', again.r.status >= 400 && sql(`select count(*) from premium_payments where user_id='${mira.id}'`) === '1', `upload ${again.up}, rpc ${again.r.status} ${again.r.text}`);
    await store(mira.tok, 'DELETE', 'object/receipts', JSON.stringify({ prefixes: [again.path] }), { 'Content-Type': 'application/json' }).catch(() => undefined);
    await p.goto(B + '/premium'); await p.waitForSelector('[data-premium-status]');
    const href = (await p.locator('a[data-premium-whatsapp]').first().getAttribute('href').catch(() => '')) || '';
    check('the member can write to the team on WhatsApp, at the number the admin gave', /^https:\/\/wa\.me\/\d{6,}\?text=/.test(href) && href.startsWith('https://wa.me/351912345678?text='), href.slice(0, 120));
    check('a member can take a waiting receipt back', (await p.locator('[data-premium-withdraw]').count()) === 1);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(B + '/premium'); await p.waitForSelector('[data-premium-status]');
    check('at 390px the page with a waiting receipt is no wider than the screen', (await overflow(p)) <= 0, String(await overflow(p)));
    await p.setViewportSize({ width: 1280, height: 900 });
  });

  // ── 5. the WhatsApp alert: one message, no personal details ──
  await part('the WhatsApp alert', async () => {
    await until(async () => ((await wa('/__count'))?.count ?? 0) >= 1, 10000);
    await sleep(1000);
    const n = (await wa('/__count'))?.count, last = (await wa('/__last')) || {};
    check('one WhatsApp alert was sent for the receipt', n === 1, JSON.stringify(n));
    const text = String(last.text ?? '');
    check('it goes to the number the server is set up with, the way CallMeBot is asked', last.method === 'GET' && String(last.path).startsWith('/whatsapp.php') && /351900000000/.test(JSON.stringify(last.query ?? last.path)), JSON.stringify(last).slice(0, 200));
    check('it names the reference and the plan', text === `ASCEND: a new payment receipt is waiting for review. Reference ${ref}, plan Monthly. Open Admin → Payments.`, text);
    check('and nothing about the person or the amount', text.length > 0 && ![mira.name, mira.username, mira.email, '9.99', '9,99', mira.id].some((v) => text.toLowerCase().includes(String(v).toLowerCase())), text);
    const tg = (await wa('/__telegram')) || [];
    check('the same alert went once to Telegram, to the chat the server is set up with', tg.length === 1 && String(tg[0].chat) === '424242' && tg[0].text === text, JSON.stringify(tg).slice(0, 200));
  });

  // ── 6. the admin's side ──
  await part('the admin’s side', async () => {
    check('every admin is told a receipt is waiting', notes(ada.id, 'premium_receipt') === 1 && sql(`select link from notifications where user_id='${ada.id}' and type='premium_receipt'`) === '/admin/payments' && notes(mira.id, 'premium_receipt') + notes(ben.id, 'premium_receipt') === 0, sql(`select count(*) || ' ' || coalesce(max(link), 'no link') from notifications where type='premium_receipt'`));
    const x = await rpc(adaTok, 'admin_payments', { p_status: 'pending' });
    check('the list of waiting receipts is the admin’s to read', x.status < 300 && x.text.includes(P1), `${x.status} ${x.text}`);
    const r = await row(P1, 'pending');
    check('the receipt is on the payments page with its picture', await page.waitForFunction((id) => { const i = document.querySelector(`[data-payment="${id}"] img[data-receipt-image]`); return i && i.complete && i.naturalWidth > 0; }, P1, { timeout: 20000 }).then(() => true, () => false));
    const said = await r.innerText();
    check('with who sent it, the reference, the plan, and the buttons to decide', said.includes(ref) && /Monthly/.test(said) && (await r.locator('[data-approve]').count()) === 1 && (await r.locator('[data-reject]').count()) === 1, said.replace(/\n+/g, ' / '));
    await page.screenshot({ path: process.env.E2E_OUT + '/26-premium-admin.png', fullPage: true });
    await page.goto(B + '/admin'); await page.waitForSelector('h1:has-text("Overview")');
    check('the admin overview counts the receipts to review', /Receipts to review/.test(await page.locator('main').innerText()), (await page.locator('main').innerText()).slice(0, 300).replace(/\n+/g, ' / '));
  });

  // ── 7. private: nobody else, signed in or not ──
  await part('privacy', async () => {
    const path = sql(`select receipt_path from premium_payments where id='${P1}'`);
    const json = { 'Content-Type': 'application/json' };
    let x = await rest(ben.tok, 'GET', `premium_payments?select=id`);
    check('someone else cannot see the payment', (x.status === 200 && x.text === '[]') || x.status >= 400, `${x.status} ${x.text}`);
    x = await rest(mira.tok, 'GET', `premium_payments?select=id`);
    check('its owner can', x.status === 200 && x.text.includes(P1), `${x.status} ${x.text}`);
    x = await rest(ben.tok, 'GET', `premium_members?select=user_id`);
    const y = await rest(ben.tok, 'PATCH', `premium_payments?id=eq.${P1}`, { status: 'approved' });
    const z = await rest(ben.tok, 'POST', 'premium_members', { user_id: ben.id, until: '2099-01-01' });
    const own = await rest(mira.tok, 'PATCH', `premium_payments?id=eq.${P1}`, { status: 'approved' });
    check('nobody can write the tables directly, not even the owner of a row', ((x.status === 200 && x.text === '[]') || x.status >= 400) && sql(`select status from premium_payments where id='${P1}'`) === 'pending' && sql(`select count(*) from premium_members`) === '0', `${x.status} ${y.status} ${z.status} ${own.status}`);
    let s2 = await store(ben.tok, 'GET', `object/receipts/${path}`);
    let s3 = await store(ben.tok, 'POST', `object/sign/receipts/${path}`, JSON.stringify({ expiresIn: 60 }), json);
    let s4 = await store(ben.tok, 'POST', `object/sign/receipts`, JSON.stringify({ expiresIn: 60, paths: [path] }), json);
    const s4json = await s4.json().catch(() => null);
    check('someone else cannot fetch the receipt, nor get an address for it', s2.status >= 400 && s3.status >= 400 && !(await s3.text()).includes('token=') && Array.isArray(s4json) && !s4json[0].signedURL, `${s2.status} ${s3.status} ${JSON.stringify(s4json)}`);
    s2 = await store(ben.tok, 'POST', `object/receipts/${mira.id}/${P1}/planted.png`, PNG, { 'Content-Type': 'image/png' });
    s3 = await store(ben.tok, 'POST', `object/receipts/${path}`, PNG, { 'Content-Type': 'image/png', 'x-upsert': 'true' });
    s4 = await store(ben.tok, 'DELETE', `object/receipts`, JSON.stringify({ prefixes: [path] }), json);
    check('nor add to, replace or delete what is in that folder', s2.status >= 400 && s3.status >= 400 && receipts(mira.id + '/') === 1, `${s2.status} ${s3.status} ${s4.status} (${receipts(mira.id + '/')} objects)`);
    check('the owner and an admin can open the receipt', (await store(mira.tok, 'GET', `object/receipts/${path}`)).status === 200 && (await store(adaTok, 'POST', `object/sign/receipts/${path}`, JSON.stringify({ expiresIn: 60 }), json)).status === 200);
    s2 = await store(null, 'GET', `object/receipts/${path}`);
    s3 = await store(null, 'POST', `object/sign/receipts/${path}`, JSON.stringify({ expiresIn: 60 }), json);
    s4 = await store(null, 'POST', `object/receipts/${mira.id}/anon.png`, PNG, { 'Content-Type': 'image/png' });
    check('a visitor who is not signed in can read, sign or write nothing in the bucket', s2.status >= 400 && s3.status >= 400 && s4.status >= 400 && (await fetch(`${API}/storage/v1/object/public/receipts/${path}`)).status >= 400, `${s2.status} ${s3.status} ${s4.status}`);
    check('a payment that is not approved has no confirmation page, for its owner or anyone', (await missing(mira.page, '/premium/confirmation/' + P1)) && (await missing(ben.page, '/premium/confirmation/' + P1)));

    const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const admin = [
      ['admin_payments', { p_status: 'pending' }],
      ['admin_decide_payment', { p_id: P1, p_approve: true, p_reason: null, p_months: null }],
      ['admin_void_payment', { p_id: P1, p_reason: 'I would like this gone.' }],
      ['admin_set_premium', { p_user: ben.id, p_until: soon, p_reason: 'A present to myself.' }],
      ['admin_save_plan', { p_id: null, p_name: 'Free for ever', p_months: 120, p_price: 0, p_currency: 'EUR', p_active: true, p_sort: 0 }],
      ['admin_save_premium_config', { p_enabled: false, p_instructions: 'Send it to me instead.', p_whatsapp: null }],
      ['admin_premium_overview', {}],
      ['premium_reminders', {}],
    ];
    const untouched = () => sql(`select (select status from premium_payments where id='${P1}') || '|' || (select count(*) from premium_members) || '|' || (select count(*) from premium_plans) || '|' || (select enabled from premium_config) || '|' || (select count(*) from notifications where type in ('premium_ending', 'premium_ended', 'premium_changed'))`);
    const asItWas = untouched();
    for (const [fn, args] of admin) {
      x = await rpc(ben.tok, fn, args);
      check('an ordinary member is refused: ' + fn, x.status >= 400 && untouched() === asItWas && asItWas.startsWith('pending|0|'), `${x.status} ${x.text} ${untouched()}`);
    }
    const anon = [];
    for (const [fn, args] of [['premium_state', {}], ['submit_payment', { p_id: crypto.randomUUID(), p_plan: planId, p_receipt_path: `${mira.id}/x/receipt.png`, p_note: null }], ['cancel_payment', { p_id: P1 }], ...admin]) anon.push(`${fn} ${(await rpc(null, fn, args)).status}`);
    check('a visitor who is not signed in can call none of the functions', anon.every((a) => Number(a.split(' ')[1]) >= 400) && untouched() === asItWas, anon.join(', '));
    x = await rest(null, 'GET', 'premium_payments?select=id');
    check('nor read a payment', x.status >= 400 || x.text === '[]', `${x.status} ${x.text}`);
    x = await rpc(ben.tok, 'cancel_payment', { p_id: P1 });
    check('a member cannot take back someone else’s receipt', sql(`select status from premium_payments where id='${P1}'`) === 'pending' && receipts(mira.id + '/') === 1, `${x.status} ${x.text}`);
    x = await rpc(ben.tok, 'submit_payment', { p_id: crypto.randomUUID(), p_plan: planId, p_receipt_path: path, p_note: null });
    check('nor claim someone else’s receipt as their own payment', x.status >= 400 && sql(`select count(*) from premium_payments where user_id='${ben.id}'`) === '0', `${x.status} ${x.text}`);
  });

  // ── 8. rejected, with a reason; and sent again ──
  await part('a rejected receipt', async () => {
    let x = await rpc(adaTok, 'admin_decide_payment', { p_id: P1, p_approve: false, p_reason: '', p_months: null });
    const y = await rpc(adaTok, 'admin_decide_payment', { p_id: P1, p_approve: false, p_reason: 'no', p_months: null });
    check('a receipt cannot be rejected without a reason', x.status >= 400 && y.status >= 400 && sql(`select status from premium_payments where id='${P1}'`) === 'pending', `${x.status} ${x.text} / ${y.status} ${y.text}`);
    const done = await (async () => {
      const r = await row(P1, 'pending');
      await r.locator('[data-reject]').first().click({ timeout: 10000 });
      const inRow = await until(async () => (await r.locator('[data-reason]').count()) > 0, 3000);
      await fillIn(inRow ? r.locator('[data-reason]') : page.locator('[data-reason]'), REJECT_REASON);
      await confirm(r);
      return until(() => sql(`select status from premium_payments where id='${P1}'`) === 'rejected', 15000);
    })().catch((e) => 'THREW ' + first(e));
    check('an admin rejects it on the page, giving the reason', done === true && sql(`select reason || '|' || decided_by || '|' || (decided_at is not null) from premium_payments where id='${P1}'`) === `${REJECT_REASON}|${ada.id}|true`, `${done} ${sql(`select row_to_json(p) from premium_payments p where id='${P1}'`)}`);
    if (sql(`select status from premium_payments where id='${P1}'`) !== 'rejected') await rpc(adaTok, 'admin_decide_payment', { p_id: P1, p_approve: false, p_reason: REJECT_REASON, p_months: null });
    check('the member is told', notes(mira.id, 'premium_rejected') === 1, sql(`select string_agg(type || ':' || title, ' ; ') from notifications where user_id='${mira.id}' and type like 'premium%'`));
    check('and sees it on the premium page, with the reason', (await status(mira.page)) === 'rejected' && ((await mira.page.locator('[data-premium-reason]').first().innerText().catch(() => '')) || '').includes(REJECT_REASON), await mira.page.locator('[data-premium-reason]').first().innerText().catch(() => 'no reason shown'));
    check('the rejected payment is in their history', (await mira.page.locator(`[data-payment="${P1}"][data-status="rejected"]`).count()) === 1);
    check('rejected is not premium', (await state(mira.tok)).premium === false && sql(`select count(*) from premium_members where user_id='${mira.id}'`) === '0');
    x = await rpc(adaTok, 'admin_decide_payment', { p_id: P1, p_approve: true, p_reason: null, p_months: null });
    check('a decision already made cannot be made again', x.status >= 400 && sql(`select status from premium_payments where id='${P1}'`) === 'rejected', `${x.status} ${x.text}`);

    P2 = await sendReceipt(mira, '').catch((e) => 'THREW ' + first(e));
    check('the member sends a better receipt, as a new payment', /^[0-9a-f-]{36}$/.test(P2) && P2 !== P1 && sql(`select string_agg(status, ',' order by created_at) from premium_payments where user_id='${mira.id}'`) === 'rejected,pending', `${P2} ${sql(`select string_agg(status, ',' order by created_at) from premium_payments where user_id='${mira.id}'`)}`);
    if (!/^[0-9a-f-]{36}$/.test(P2)) { const sent = await sendByRpc(mira); P2 = sql(`select id from premium_payments where id='${sent.id}'`); }
    check('waiting comes before rejected on the page', (await status(mira.page)) === 'pending');
  });

  // ── 9. approved: premium until a date, a confirmation to print, and a second month on top ──
  await part('an approved receipt', async () => {
    const done = await (async () => {
      const r = await row(P2, 'pending');
      await r.locator('[data-approve]').first().click({ timeout: 10000 });
      const months = (await r.locator('input[data-months]').count()) ? await r.locator('input[data-months]').first().inputValue() : 'none';
      await confirm(r);
      return (await until(() => sql(`select status from premium_payments where id='${P2}'`) === 'approved', 15000)) ? months : 'not approved';
    })().catch((e) => 'THREW ' + first(e));
    check('an admin approves it on the page, for the plan’s one month', ['1', 'none'].includes(done), done);
    if (sql(`select status from premium_payments where id='${P2}'`) !== 'approved') await rpc(adaTok, 'admin_decide_payment', { p_id: P2, p_approve: true, p_reason: null, p_months: null });
    let left = daysLeft(mira.id);
    check('the member is premium for one month from today', left > 27 && left < 32.5, String(left));
    const paid = sql(`select status || '|' || decided_by || '|' || (abs(extract(epoch from (period_start::timestamptz - now()))) < 129600) || '|' || (abs(extract(epoch from (period_end::timestamptz - (select until from premium_members where user_id='${mira.id}')::timestamptz))) < 129600) || '|' || months from premium_payments where id='${P2}'`);
    check('the payment is approved, with the period it paid for', paid === `approved|${ada.id}|true|true|1`, paid + ' ' + sql(`select period_start || ' -> ' || period_end from premium_payments where id='${P2}'`));
    check('the member is told, with a link to the confirmation', notes(mira.id, 'premium_approved') === 1 && sql(`select link from notifications where user_id='${mira.id}' and type='premium_approved'`) === `/premium/confirmation/${P2}`, sql(`select link from notifications where user_id='${mira.id}' and type='premium_approved'`));
    const s = await state(mira.tok);
    check('they are premium now', s.premium === true && Boolean(s.until) && !s.pending && sql(`select public.is_premium('${mira.id}')::text`) === 'true', JSON.stringify(s));
    check('the premium page shows them as active, with both payments in the history', (await status(mira.page)) === 'active' && (await mira.page.locator(`[data-payment="${P2}"][data-status="approved"]`).count()) === 1 && (await mira.page.locator(`[data-payment="${P1}"][data-status="rejected"]`).count()) === 1);
    await mira.page.goto(B + '/coach'); await mira.page.waitForSelector('[data-attach]');
    check('nothing is locked for them', (await mira.page.locator('[data-locked="true"]').count()) === 0 && (await mira.page.locator('[data-premium-note-lock]').count()) === 0);
    const before = requests(mira.id);
    const c = await chat(mira, TEXT_FILE);
    check('the coach takes their attachment, inside the full daily allowance', c.status === 200 && Array.isArray(c.json?.messages) && before >= 10 && requests(mira.id) === before + 1, `${c.status} requests ${before} -> ${requests(mira.id)}`);
    const nid = crypto.randomUUID();
    await store(mira.tok, 'POST', `object/books/${mira.id}/${nid}/text.json`, JSON.stringify({ v: 1, chapters: [{ title: 'One', blocks: [{ kind: 'paragraph', text: 'Only a line.' }] }] }), { 'Content-Type': 'application/json' });
    const x = await rpc(mira.tok, 'add_user_book', { p_id: nid, p_title: 'Sixth', p_author: null, p_language: null, p_format: 'txt', p_chapters: 1, p_length: 12, p_text_path: `${mira.id}/${nid}/text.json`, p_cover_path: null });
    check('and a sixth book', x.status < 300 && sql(`select count(*) from user_books where user_id='${mira.id}'`) === '6', `${x.status} ${x.text}`);
    if (sql(`select count(*) from user_books where user_id='${mira.id}'`) !== '6') psql(`insert into user_books (id, user_id, title, format, chapters, length, text_path) values ('${nid}', '${mira.id}', 'Sixth', 'txt', 1, 12, '${mira.id}/${nid}/text.json') on conflict do nothing`);

    // the confirmation
    const p = mira.page;
    await p.goto(B + '/premium/confirmation/' + P2); await p.waitForSelector('[data-confirmation]', { timeout: 20000 });
    const number = ((await p.locator('[data-confirmation-number]').first().getAttribute('data-confirmation-number')) || '').trim();
    check('the confirmation has a number of its own', /^ASC-\d{4}-\d{6}$/.test(number) && number.endsWith('-' + sql(`select lpad(number::text, 6, '0') from premium_payments where id='${P2}'`)) && number.slice(4, 8) === sql(`select extract(year from now())::int`), number);
    const conf = await p.locator('[data-confirmation]').first().innerText();
    check('it names the member, the plan and the amount', conf.includes('Mirabel') && /Monthly/.test(conf) && /9[.,]99/.test(conf), conf.replace(/\n+/g, ' / '));
    check('it can be printed', await p.locator('[data-print]').first().isVisible());
    await p.screenshot({ path: process.env.E2E_OUT + '/26-premium-confirmation.png', fullPage: true });
    const wide = await p.locator('aside.fixed').first().isVisible();
    await p.emulateMedia({ media: 'print' });
    check('on paper there is no sidebar and no print button, only the confirmation', wide && !(await p.locator('aside.fixed').first().isVisible()) && !(await p.locator('[data-print]').first().isVisible()) && (await p.locator('[data-confirmation]').first().isVisible()), `sidebar on screen: ${wide}`);
    await p.emulateMedia({ media: null });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(B + '/premium/confirmation/' + P2); await p.waitForSelector('[data-confirmation]');
    const narrow = (await p.locator('header.sticky').first().isVisible()) && (await p.locator('nav.fixed.bottom-0').first().isVisible());
    check('at 390px the confirmation is no wider than the screen', (await overflow(p)) <= 0, String(await overflow(p)));
    await p.emulateMedia({ media: 'print' });
    check('on paper from a phone there is no top bar and no bottom tabs', narrow && !(await p.locator('header.sticky').first().isVisible()) && !(await p.locator('nav.fixed.bottom-0').first().isVisible()) && (await p.locator('[data-confirmation]').first().isVisible()), `bars on screen: ${narrow}`);
    await p.emulateMedia({ media: null });
    await p.setViewportSize({ width: 1280, height: 900 });
    check('someone else gets "not found" for the confirmation', await missing(ben.page, '/premium/confirmation/' + P2));
    await page.goto(B + '/premium/confirmation/' + P2); await page.waitForSelector('[data-confirmation]', { timeout: 15000 }).catch(() => undefined);
    check('an admin can open it', (await page.locator('[data-confirmation]').count()) === 1);
    check('an id that is no payment gets "not found" too', (await missing(p, '/premium/confirmation/00000000-0000-4000-8000-000000000000')) && (await missing(p, '/premium/confirmation/not-an-id')));

    // a second month, paid before the first has run out
    until1 = sql(`select until from premium_members where user_id='${mira.id}'`);
    const sent = await sendByRpc(mira);
    P3 = sql(`select id from premium_payments where id='${sent.id}'`);
    check('a premium member can pay for more', /^[0-9a-f-]{36}$/.test(P3) && sql(`select status from premium_payments where id='${P3}'`) === 'pending' && (await status(p)) === 'pending', `upload ${sent.up}, rpc ${sent.r.status} ${sent.r.text}`);
    check('and stays premium while that waits', (await state(mira.tok)).premium === true);
    const y = await rpc(adaTok, 'admin_decide_payment', { p_id: P3, p_approve: true, p_reason: null, p_months: null });
    left = daysLeft(mira.id);
    check('the new month starts where the paid time ends', y.status < 300 && sql(`select (abs(extract(epoch from (period_start::timestamptz - '${until1}'::timestamptz))) < 129600)::text from premium_payments where id='${P3}'`) === 'true' && left > 57.5 && left < 63.5, `${y.status} ${y.text} ${sql(`select period_start || ' -> ' || period_end from premium_payments where id='${P3}'`)} (was ${until1}; ${left} days left)`);
  });

  // ── 10. voided: the time it paid for is taken back ──
  await part('a voided payment', async () => {
    let x = await rpc(adaTok, 'admin_void_payment', { p_id: P3, p_reason: '' });
    check('a payment cannot be voided without a reason', x.status >= 400 && sql(`select status from premium_payments where id='${P3}'`) === 'approved', `${x.status} ${x.text}`);
    const r = await row(P3, 'approved').catch(() => null);
    check('an approved payment is on the page under "approved", with a way to void it', Boolean(r) && (await r.locator('[data-void]').count()) === 1);
    x = await rpc(adaTok, 'admin_void_payment', { p_id: P3, p_reason: 'The bank returned this transfer.' });
    const left = daysLeft(mira.id);
    check('voiding it takes its month back and leaves the other', x.status < 300 && sql(`select status from premium_payments where id='${P3}'`) === 'voided' && sql(`select status from premium_payments where id='${P2}'`) === 'approved' && left > 27 && left < 32.5 && sql(`select (abs(extract(epoch from (until::timestamptz - '${until1}'::timestamptz))) < 129600)::text from premium_members where user_id='${mira.id}'`) === 'true', `${x.status} ${x.text} ${left} days left`);
    check('the member is told', notes(mira.id, 'premium_voided') === 1);
    check('a voided payment has no confirmation page any more', (await missing(mira.page, '/premium/confirmation/' + P3)) && (await missing(page, '/premium/confirmation/' + P3)));
    const listed = await row(P3, 'voided').then((l) => l.getAttribute('data-payment'), () => null);
    check('it is on the page under "voided"', listed === P3);
    check('still premium, and the page says active', (await state(mira.tok)).premium === true && (await status(mira.page)) === 'active' && (await mira.page.locator(`[data-payment="${P3}"][data-status="voided"]`).count()) === 1);
    const logged = sql(`select count(*) || ' ' || coalesce(string_agg(action, ',' order by created_at), '') from admin_actions where admin_id='${ada.id}' and created_at >= '${started}'`);
    await page.goto(B + '/admin/system'); await page.waitForSelector('h1:has-text("System")');
    const log = await page.locator('main').last().innerText();
    check('the decisions are in the admin activity log', Number(logged.split(' ')[0]) >= 3 && /payment|premium|receipt/i.test(log) && /Ada/.test(log), logged + ' :: ' + (log.match(/[^\n]*(payment|premium|receipt)[^\n]*/i) || ['nothing about payments on the page'])[0]);
  });

  // ── 11. premium given by hand, and the reminders before it ends ──
  await part('by hand, and reminders', async () => {
    const day = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    let x = await rpc(adaTok, 'admin_set_premium', { p_user: ben.id, p_until: day, p_reason: 'Paid in cash at the meetup.' });
    let left = daysLeft(ben.id);
    check('an admin can give premium by hand, until a date', x.status < 300 && left > 8.9 && left < 11.1 && (await state(ben.tok)).premium === true, `${x.status} ${x.text} ${left} days left`);
    check('the member is told it changed', notes(ben.id, 'premium_changed') === 1, sql(`select string_agg(type || ':' || title, ' ; ') from notifications where user_id='${ben.id}' and type like 'premium%'`));
    check('premium by hand is no payment, and has no receipt', sql(`select count(*) from premium_payments where user_id='${ben.id}'`) === '0');

    // Assumed: the first reminder goes out once seven days or fewer are left. If the function looks at whole days instead, one of the other values is the one it takes.
    let took = 'none';
    for (const when of [`now() + interval '7 days' - interval '1 hour'`, `now() + interval '7 days'`, `now() + interval '6 days 12 hours'`]) {
      psql(`update premium_members set until = ${when} where user_id='${ben.id}'`);
      const ran = sql(`select public.premium_reminders()`);
      if (ran.startsWith('ERR')) { took = ran; break; }
      if (notes(ben.id, 'premium_ending') > 0) { took = when; break; }
    }
    check('a week before it ends, the member is reminded', notes(ben.id, 'premium_ending') === 1, took);
    sql(`select public.premium_reminders()`);
    check('once, however often the reminders run', notes(ben.id, 'premium_ending') === 1 && notes(ben.id, 'premium_ended') === 0, String(notes(ben.id, 'premium_ending')));
    check('nobody else is reminded of anything', sql(`select count(*) from notifications where type in ('premium_ending', 'premium_ended') and user_id <> '${ben.id}'`) === '0');
    took = 'none';
    for (const when of [`now() + interval '1 day' - interval '1 hour'`, `now() + interval '1 day'`, `now() + interval '12 hours'`]) {
      psql(`update premium_members set until = ${when} where user_id='${ben.id}'`);
      sql(`select public.premium_reminders()`);
      if (notes(ben.id, 'premium_ending') > 1) { took = when; break; }
    }
    sql(`select public.premium_reminders()`);
    check('and once more the day before', notes(ben.id, 'premium_ending') === 2 && notes(ben.id, 'premium_ended') === 0, `${notes(ben.id, 'premium_ending')} with ${took}`);
  });

  // ── 12. when it ends: locked again, and nothing taken away ──
  await part('when premium ends', async () => {
    const books = sql(`select count(*) from user_books where user_id='${mira.id}'`);
    psql(`update premium_members set until = now() - interval '1 hour' where user_id in ('${mira.id}', '${ben.id}')`);
    const s = await state(mira.tok);
    check('after the date the member is no longer premium', s.premium === false && sql(`select public.is_premium('${mira.id}')::text`) === 'false', JSON.stringify(s));
    check('the premium page no longer says active', (await status(mira.page)) !== 'active', await mira.page.locator('[data-premium-status]').first().getAttribute('data-premium-status'));
    const c = await chat(mira, TEXT_FILE);
    check('the coach refuses their attachments again', c.status === 403 && typeof c.json?.error === 'string', `${c.status} ${JSON.stringify(c.json).slice(0, 120)}`);
    check('every book they added is still theirs, the sixth too', books === '6' && sql(`select count(*) from user_books where user_id='${mira.id}'`) === '6', sql(`select count(*) from user_books where user_id='${mira.id}'`));
    const lib = await mira.context.request.get(B + '/library');
    check('and the library still opens', lib.status() === 200, String(lib.status()));
    check('an approved payment keeps its confirmation after the time has run out', !(await missing(mira.page, '/premium/confirmation/' + P2)));
    const ran = sql(`select public.premium_reminders()`);
    check('each member is told once that premium has ended', !ran.startsWith('ERR') && notes(mira.id, 'premium_ended') === 1 && notes(ben.id, 'premium_ended') === 1, `${ran} ${notes(mira.id, 'premium_ended')} ${notes(ben.id, 'premium_ended')}`);
    sql(`select public.premium_reminders()`);
    check('and not again', notes(mira.id, 'premium_ended') === 1 && notes(ben.id, 'premium_ended') === 1 && sql(`select count(*) from notifications where type='premium_ended'`) === '2', sql(`select count(*) from notifications where type='premium_ended'`));
  });

  // ── 13. taking a receipt back; 14. deleting the account ──
  await part('withdrawing, and deleting the account', async () => {
    const dee = await signUp('Dee');
    let D1 = await sendReceipt(dee, 'Sent by mistake.').catch((e) => 'THREW ' + first(e));
    check('another member sends a receipt', /^[0-9a-f-]{36}$/.test(D1) && receipts(dee.id + '/') === 1, D1);
    if (!/^[0-9a-f-]{36}$/.test(D1)) D1 = (await sendByRpc(dee)).id;
    const gone = await (async () => {
      await dee.page.goto(B + '/premium'); await dee.page.waitForSelector('[data-premium-withdraw]', { timeout: 15000 });
      await dee.page.click('[data-premium-withdraw]');
      // If the page asks first, the same button (or a browser dialog, accepted above) is the answer.
      if (!(await until(() => sql(`select count(*) from premium_payments where user_id='${dee.id}' and status='pending'`) === '0', 4000)) && (await dee.page.locator('[data-premium-withdraw]').count())) await dee.page.locator('[data-premium-withdraw]').last().click({ timeout: 5000 }).catch(() => undefined);
      return until(() => sql(`select count(*) from premium_payments where user_id='${dee.id}' and status='pending'`) === '0', 15000);
    })().catch((e) => 'THREW ' + first(e));
    check('and takes it back: nothing is waiting, and the picture is gone', gone === true && receipts(dee.id + '/') === 0 && (await until(async () => (await dee.page.locator('[data-premium-status="free"]').count()) === 1, 10000)), `${gone} (${receipts(dee.id + '/')} objects, ${sql(`select coalesce(string_agg(status, ','), 'no rows') from premium_payments where user_id='${dee.id}'`)})`);
    check('a receipt that was decided cannot be taken back', (await rpc(mira.tok, 'cancel_payment', { p_id: P2 })).status >= 400 && sql(`select status from premium_payments where id='${P2}'`) === 'approved' && receipts(`${mira.id}/${P2}/`) === 1);

    if (sql(`select count(*) from premium_payments where user_id='${dee.id}' and status='pending'`) === '0') await sendByRpc(dee);
    check('before the account is deleted its receipt and payment are there', receipts(dee.id + '/') >= 1 && Number(sql(`select count(*) from premium_payments where user_id='${dee.id}'`)) >= 1, `${receipts(dee.id + '/')} objects, ${sql(`select count(*) from premium_payments where user_id='${dee.id}'`)} payments`);
    const others = receipts(mira.id + '/');
    await dee.page.goto(B + '/profile#delete'); await dee.page.waitForSelector('#delete');
    await dee.page.click('button:has-text("Delete my account")'); await dee.page.fill('#delete-confirm', 'DELETE');
    await dee.page.click('button:has-text("Delete everything")');
    await dee.page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 30000 });
    check('deleting an account leaves no payment and no receipt of theirs', sql(`select count(*) from auth.users where id='${dee.id}'`) === '0' && sql(`select count(*) from premium_payments where user_id='${dee.id}'`) === '0' && sql(`select count(*) from premium_members where user_id='${dee.id}'`) === '0' && receipts(dee.id + '/') === 0, `${receipts(dee.id + '/')} objects left, ${sql(`select count(*) from premium_payments where user_id='${dee.id}'`)} payments`);
    check('and nobody else’s', receipts(mira.id + '/') === others && sql(`select count(*) from premium_payments where user_id='${mira.id}'`) === '3', `${receipts(mira.id + '/')} objects, ${sql(`select count(*) from premium_payments where user_id='${mira.id}'`)} payments`);
    await dee.context.close();
  });

  // ── 16. off again: everything is open to everybody, as before ──
  await part('off again', async () => {
    const x = await rpc(adaTok, 'admin_save_premium_config', { p_enabled: false, p_instructions: INSTRUCTIONS, p_whatsapp: WHATSAPP });
    check('an admin can switch subscriptions off again', x.status < 300 && sql(`select enabled::text from premium_config`) === 'false', `${x.status} ${x.text}`);
    const a = await state(mira.tok), b = await state(ben.tok);
    check('then nobody is locked out of anything', a.enabled === false && a.premium === true && b.premium === true, JSON.stringify(a) + JSON.stringify(b));
    check('the premium page says it is off', (await status(mira.page)) === 'off');
    await mira.page.goto(B + '/coach'); await mira.page.waitForSelector('[data-attach]');
    check('the coach is unlocked', (await mira.page.locator('[data-locked="true"]').count()) === 0);
    const before = requests(mira.id);
    const c = await chat(mira, TEXT_FILE);
    check('and takes an attachment again, inside the full allowance', c.status === 200 && before >= 10 && requests(mira.id) === before + 1, `${c.status} requests ${before} -> ${requests(mira.id)}`);
    check('what was paid stays on record', sql(`select string_agg(status, ',' order by created_at) from premium_payments where user_id='${mira.id}'`) === 'rejected,approved,voided');
  });

  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 4).join(' ')); process.exit(1); });
