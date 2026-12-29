// The money log. A person writes down what they spend, what comes in and what they set aside; the month
// shows totals, where it went, a budget and a report. Every row is private to its owner. On a running
// budget challenge measured in days, a day that was recorded counts as one day, and nothing here gives XP.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
const sql = (statement) => { try { return psql(statement); } catch (e) { return 'ERR ' + (String(e.stderr || e.message).split('\n').find((l) => /ERROR/.test(l)) || ''); } };
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && x !== undefined && x !== null ? ' :: ' + String(x).slice(0, 500) : '')); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { let v = false; try { v = await fn(); } catch {} if (v) return v; if (Date.now() > end) return false; await sleep(250); } };
const first = (e) => String((e && e.message) || e).split('\n')[0];
const part = async (name, fn) => { try { await fn(); } catch (e) { check(name + ': every step ran', false, first(e)); } };
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, p, body) => { const r = await fetch(`${API}/rest/v1/${p}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, text, json }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const ok = (r) => r.status >= 200 && r.status < 300;
const stamp = String(Date.now()).slice(-7);
const iso = (d) => d.toISOString().slice(0, 10);
const TODAY = iso(new Date());
const day = (offset) => iso(new Date(Date.now() + offset * 86400000));
const MONTH = TODAY.slice(0, 7);
const shift = (m, d) => { const [y, mo] = m.split('-').map(Number); const x = new Date(Date.UTC(y, mo - 1 + d, 1)); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
const PREV = shift(MONTH, -1);
// Digits only, so "Kz 1,500", "1 500 Kz" and "$1,500.00" can all be compared.
const digits = (s) => String(s).replace(/[^\d]/g, '');

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (locale = 'en-US', extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale, ...extra });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
    return { ctx, page };
  };
  const person = async (tag, name, locale = 'en-US') => {
    const { ctx, page } = await open(locale);
    const email = `${tag}30${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding', { timeout: 60000 });
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', locale='${locale.slice(0, 2)}' where id='${id}'`);
    return { ctx, page, email, id, name, tok: await token(email) };
  };
  const ana = await person('ana', 'Ana');
  const eve = await person('eve', 'Eve');
  const p = ana.page;
  const total = async (id) => digits(await p.locator(`[data-money-total="${id}"] dd`).innerText());
  const add = async (pg, { kind = 'expense', amount, category, note, date, method }) => {
    const form = pg.locator('[data-money-form=new]');
    await form.locator(`[data-money-kind=${kind}]`).click();
    await form.locator('#new-amount').fill(String(amount));
    if (category) await form.locator(`[data-money-category=${category}]`).click();
    if (date) await form.locator('#new-date').fill(date);
    if (method) await form.locator('#new-method').selectOption(method);
    await form.locator('#new-note').fill(note || '');
    await form.locator('[data-money-save]').click();
  };
  const xp = (id) => psql(`select xp || '/' || (select count(*) from xp_events where user_id='${id}') from profiles where id='${id}'`);
  const xpBefore = xp(ana.id);

  // ───────────────────────────── the page, empty ─────────────────────────────
  await part('the empty page', async () => {
    await p.goto(B + '/dashboard'); await p.waitForLoadState('networkidle'); await p.click('[data-nav-more]'); await p.waitForSelector('nav[aria-label=Main] a[href="/money"]');
    await p.click('nav[aria-label=Main] a[href="/money"]'); await p.waitForSelector('[data-money-page]');
    check('Money is in the menu and opens on this month', (await p.locator('[data-money-page]').getAttribute('data-money-page')) === MONTH && /Money/.test(await p.locator('h1').innerText()));
    check('an empty month says so', /Nothing written down this month/.test(await p.locator('[data-money-days]').innerText()) && /0 days recorded/.test(await p.locator('[data-money-facts]').innerText()));
    check('the page says who can see it', /Only you can see this/.test(await p.locator('[data-money-private]').innerText()) && /never used for a ranking/.test(await p.locator('[data-money-private]').innerText()));
    check('there is no way forward to a month that has not come', (await p.locator('[data-money-next]').count()) === 0 && (await p.locator('[data-money-prev]').count()) === 1);
    await p.goto(B + '/money?m=2999-01'); await p.waitForSelector('[data-money-page]');
    check('a month in the future shows this month instead', (await p.locator('[data-money-page]').getAttribute('data-money-page')) === MONTH);
    await p.goto(B + '/money');
  });

  // ───────────────────────────── writing things down ─────────────────────────────
  await part('entries', async () => {
    const form = p.locator('[data-money-form=new]');
    await form.locator('#new-amount').fill('abc'); await form.locator('[data-money-save]').click();
    await form.locator('[role=alert]').waitFor();
    check('something that is not an amount is refused', /amount greater than zero/.test(await form.locator('[role=alert]').innerText()) && psql(`select count(*) from money_entries`) === '0');
    await form.locator('#new-amount').fill('1.5');
    check('the form shows how it read the amount', digits(await form.locator('text=/Read as/').innerText()) === '150');
    await add(p, { amount: '1,500', category: 'food', note: 'Lunch with =SUM(A1)' });
    await p.locator('[data-money-entry=expense]').first().waitFor();
    check('an expense is saved and listed', psql(`select amount || ' ' || category || ' ' || method || ' ' || spent_on from money_entries where user_id='${ana.id}'`) === `1500.00 food cash ${TODAY}` && /Food/.test(await p.locator('[data-money-entry=expense]').first().innerText()) && /Lunch/.test(await p.locator('[data-money-entry=expense]').first().innerText()));
    check('the form is ready for the next one', (await form.locator('#new-amount').inputValue()) === '' && (await form.locator('[data-money-saved]').count()) === 1);
    await add(p, { kind: 'income', amount: '100000', category: 'salary' });
    await until(async () => (await total('income')) === '100000');
    await add(p, { kind: 'saving', amount: '10000' });
    await until(async () => (await total('saved')) === '10000');
    await add(p, { amount: '2500.50', category: 'transport', method: 'card', note: 'Taxi' });
    await until(async () => (await total('spent')) === '400050');
    check('the month adds up: spent, came in, set aside, left over', (await total('spent')) === '400050' && (await total('income')) === '100000' && (await total('saved')) === '10000' && (await total('left')) === '8599950', [await total('spent'), await total('income'), await total('saved'), await total('left')].join());
    check('where it went lists each kind of spending with its part', /Food/.test(await p.locator('[data-money-category-line=food]').innerText()) && /37%/.test(await p.locator('[data-money-category-line=food]').innerText()) && /63%/.test(await p.locator('[data-money-category-line=transport]').innerText()), await p.locator('[data-money-categories]').innerText());
    check('saving and income are stored without a way of paying', psql(`select string_agg(distinct method, ',') from money_entries where kind <> 'expense'`) === 'cash' && psql(`select method from money_entries where category='transport'`) === 'card');
    // Change one, delete one.
    await p.locator('[data-money-entry=expense]', { hasText: 'Taxi' }).locator('[data-money-edit]').click();
    const edit = p.locator('[data-money-form=edit]'); await edit.waitFor();
    await edit.locator('input[inputmode=decimal]').fill('3000'); await edit.locator('[data-money-save]').click();
    await until(async () => (await total('spent')) === '4500');
    check('an entry can be changed', psql(`select amount from money_entries where category='transport'`) === '3000.00' && (await total('spent')) === '4500');
    const created = psql(`select created_at from money_entries where category='transport'`);
    psql(`update money_entries set amount = 3000 where category='transport'`);
    check('when it was first written down never changes', psql(`select created_at from money_entries where category='transport'`) === created);
    await p.locator('[data-money-entry=expense]', { hasText: 'Taxi' }).locator('[data-money-delete]').click();
    await until(async () => (await total('spent')) === '1500');
    check('an entry can be deleted', psql(`select count(*) from money_entries where category='transport'`) === '0' && (await total('spent')) === '1500');
    await p.screenshot({ path: OUT + '30-money.png', fullPage: true });
  });

  // ───────────────────────────── only the owner ─────────────────────────────
  await part('privacy', async () => {
    const mine = await rest(ana.tok, 'GET', 'money_entries?select=id,amount');
    const theirs = await rest(eve.tok, 'GET', 'money_entries?select=id,amount');
    const nobody = await rest(null, 'GET', 'money_entries?select=id,amount');
    check('a person reads their own entries and nobody else’s', mine.json.length === 3 && Array.isArray(theirs.json) && theirs.json.length === 0 && (nobody.status >= 400 || nobody.json.length === 0), `${mine.status} ${theirs.status} ${nobody.status}`);
    const id = mine.json[0].id;
    const forge = await rest(eve.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 5, category: 'food', spent_on: TODAY });
    const change = await rest(eve.tok, 'PATCH', `money_entries?id=eq.${id}`, { amount: 1 });
    const remove = await rest(eve.tok, 'DELETE', `money_entries?id=eq.${id}`);
    check('another member cannot write, change or delete in someone’s log', forge.status >= 400 && psql(`select count(*) from money_entries where user_id='${ana.id}'`) === '3' && psql(`select amount from money_entries where id='${id}'`) === String(Number(mine.json[0].amount).toFixed(2)), `${forge.status} ${change.status} ${remove.status}`);
    const other = ['money_settings', 'money_category_budgets', 'money_quiet_days', 'money_day_links'];
    const reads = await Promise.all(other.map((t) => rest(eve.tok, 'GET', `${t}?select=*`)));
    check('the budget, the quiet days and the links are closed the same way', reads.every((r) => r.status >= 400 || r.json.length === 0), reads.map((r) => r.status).join());
    psql(`insert into platform_admins (user_id) values ('${eve.id}') on conflict do nothing`);
    const admin = await rest(await token(eve.email), 'GET', 'money_entries?select=id');
    check('an admin cannot read it either', Array.isArray(admin.json) && admin.json.length === 0, admin.status);
    check('no admin function reads the money log', psql(`select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'admin%' and prosrc ~ 'money_'`) === '0');
    psql(`delete from platform_admins where user_id='${eve.id}'`);
    const sync = await rpc(ana.tok, 'sync_money_challenges', { p_user: ana.id }); const notices = await rpc(ana.tok, 'money_report_notices', {});
    check('the functions behind it cannot be called by a member', sync.status >= 400 && notices.status >= 400, `${sync.status} ${notices.status}`);
    const future = await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 5, category: 'food', spent_on: day(3) });
    const zero = await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 0, category: 'food', spent_on: TODAY });
    const wrong = await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'income', amount: 5, category: 'food', spent_on: TODAY });
    check('a day that has not come, a zero and a category of the wrong kind are refused', [future, zero, wrong].every((r) => r.status >= 400) && psql(`select count(*) from money_entries where user_id='${ana.id}'`) === '3', [future, zero, wrong].map((r) => r.status).join());
  });

  // ───────────────────────────── a day with nothing spent ─────────────────────────────
  await part('quiet days', async () => {
    await p.goto(B + '/money'); await p.waitForSelector('[data-money-page]');
    check('with spending today there is nothing to mark', (await p.locator('[data-money-quiet]').count()) === 0);
    psql(`delete from money_entries where user_id='${ana.id}' and kind='expense'`);
    await p.reload(); await p.locator('[data-money-quiet]').click();
    await p.locator('[data-money-quiet-day]').waitFor();
    check('“I spent nothing today” is recorded', psql(`select day from money_quiet_days where user_id='${ana.id}'`) === TODAY && /Nothing spent/.test(await p.locator('[data-money-quiet-day]').innerText()) && /1 day recorded/.test(await p.locator('[data-money-facts]').innerText()));
    await add(p, { amount: '1500', category: 'food', note: 'Lunch with =SUM(A1)' });
    await until(async () => (await total('spent')) === '1500');
    check('spending written on that day replaces the mark', psql(`select count(*) from money_quiet_days where user_id='${ana.id}'`) === '0' && (await p.locator('[data-money-quiet-day]').count()) === 0);
    const again = await rest(ana.tok, 'POST', 'money_quiet_days', { user_id: ana.id, day: TODAY });
    check('a day with spending cannot be marked as quiet', again.status === 400 && /already wrote down spending/.test(again.text), again.text);
  });

  // ───────────────────────────── budget ─────────────────────────────
  await part('the budget', async () => {
    await p.goto(B + '/money'); await p.locator('[data-money-budget-open]').click();
    await p.fill('#money-budget', '-5'); await p.locator('[data-money-budget-save]').click();
    await p.locator('[data-money-budget-form] [role=alert]').waitFor();
    check('a limit that is not an amount is refused', psql(`select count(*) from money_settings`) === '0');
    await p.fill('#money-budget', '50000'); await p.locator('[data-money-budget-form] summary').click(); await p.fill('#money-limit-food', '1000');
    await p.locator('[data-money-budget-save]').click(); await p.locator('[data-money-budget]').waitFor();
    check('a budget for the month is saved', psql(`select month_budget || ' ' || currency from money_settings where user_id='${ana.id}'`) === '50000.00 AOA' && psql(`select amount from money_category_budgets where user_id='${ana.id}' and category='food'`) === '1000.00');
    const left = await p.locator('[data-money-budget-left]').innerText();
    check('the page says what is left and what that is per day', (await p.locator('[data-money-budget]').getAttribute('data-money-budget')) === 'within' && digits(left).startsWith('48500') && /a day until the month ends/.test(left), left);
    check('a kind of spending past its limit says by how much', /500 over this limit/.test((await p.locator('[data-money-category-line=food]').innerText()).replace(/[^\dA-Za-z ]/g, '')), await p.locator('[data-money-category-line=food]').innerText());
    await p.locator('[data-money-budget-open]').click(); await p.fill('#money-budget', '1000'); await p.locator('[data-money-budget-form] summary').click(); await p.fill('#money-limit-food', ''); await p.selectOption('#money-currency', 'USD');
    await p.locator('[data-money-budget-save]').click();
    await until(async () => (await p.locator('[data-money-budget]').getAttribute('data-money-budget')) === 'over');
    const over = await p.locator('[data-money-budget-left]').innerText();
    check('over the budget is said plainly, without blame', /\$500 over the budget\./.test(over) && !/!|fail|bad|shame|careful/i.test(over), over);
    check('an emptied limit is removed, and the currency only changes how amounts are written', psql(`select count(*) from money_category_budgets where user_id='${ana.id}'`) === '0' && /\$1,500/.test(await p.locator('[data-money-total=spent]').innerText()) && psql(`select amount from money_entries where user_id='${ana.id}' and kind='expense'`) === '1500.00');
    await p.locator('[data-money-budget-open]').click(); await p.fill('#money-budget', '50000'); await p.selectOption('#money-currency', 'AOA'); await p.locator('[data-money-budget-save]').click();
    await until(async () => (await p.locator('[data-money-budget]').getAttribute('data-money-budget')) === 'within');
  });

  // ───────────────────────────── the link to budget challenges ─────────────────────────────
  let track = null;
  const progress = (uc) => psql(`select progress::int || ' ' || (select count(*) from progress_logs where user_challenge_id='${uc}' and source='money') from user_challenges where id='${uc}'`);
  await part('challenges', async () => {
    await p.goto(B + '/money'); await p.locator('[data-money-starter=track]').waitFor();
    check('two challenges the log can count are offered', (await p.locator('[data-money-starter]').count()) === 2 && /counts as one day/.test(await p.locator('[data-money-challenges]').innerText()));
    await p.locator('[data-money-starter=track] button').click(); await p.waitForURL('**/challenges/*', { timeout: 30000 });
    track = p.url().split('/').pop();
    check('starting one makes a private Financial challenge that counts toward following a budget', psql(`select c.tag || ' ' || c.unit || ' ' || c.pillars::text || ' ' || uc.visibility || ' ' || uc.status || ' ' || c.target_value::int from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.id='${track}'`) === 'budget days tracked {wealth} private active 14');
    await p.locator('[data-money-auto]').waitFor();
    check('the challenge says the money log counts it', /Your money log counts this for you/.test(await p.locator('[data-money-auto]').innerText()) && (await p.locator('[data-money-auto]').getAttribute('data-money-auto')) === 'on');
    check('today was already written down, so it counts at once', progress(track) === '1 1' && /from your money log/.test(await p.locator('[data-source=money]').first().innerText()), progress(track));
    await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 200, category: 'phone', spent_on: TODAY });
    check('a second entry on the same day is still one day', progress(track) === '1 1', progress(track));
    // The challenge started five days ago, so earlier days are inside it.
    psql(`set session_replication_role = replica; update user_challenges set start_date = current_date - 5 where id='${track}'; set session_replication_role = origin;`);
    await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 300, category: 'food', spent_on: day(-1), note: 'yesterday' });
    check('yesterday, written down today, counts', progress(track) === '2 2', progress(track));
    await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 300, category: 'food', spent_on: day(-4), note: 'late' });
    check('a day written down days later does not count', progress(track) === '2 2' && psql(`select count(*) from money_entries where note='late'`) === '1', progress(track));
    await rest(ana.tok, 'POST', 'money_quiet_days', { user_id: ana.id, day: day(-2) });
    check('a day with nothing spent counts as a recorded day', progress(track) === '3 3', progress(track));
    await rest(ana.tok, 'DELETE', `money_entries?note=eq.yesterday`);
    check('taking a day’s record away takes its day back', progress(track) === '2 2', progress(track));
    await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 300, category: 'food', spent_on: day(-1), note: 'yesterday' });
    check('and writing it again counts it again, once', progress(track) === '3 3' && psql(`select count(*) from (select logged_on from progress_logs where user_challenge_id='${track}' group by logged_on having count(*) > 1) x`) === '0', progress(track));
    // Removed by hand on the challenge: it stays removed.
    psql(`delete from progress_logs where user_challenge_id='${track}' and logged_on = current_date - 2`);
    await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 50, category: 'other', spent_on: TODAY, note: 'gum' });
    check('a day removed by hand on the challenge is not put back', progress(track) === '2 2', progress(track));
    // Switched off from the Money page.
    await p.goto(B + '/money'); await p.locator('[data-money-linked] input[type=checkbox]').waitFor();
    check('the Money page lists the challenge it counts on', /Track every expense for 14 days/.test(await p.locator('[data-money-linked]').innerText()) && /2 \/ 14 days tracked/.test(await p.locator('[data-money-linked]').innerText()) && (await p.locator('[data-money-starter=track]').count()) === 0, await p.locator('[data-money-linked]').innerText());
    await p.locator('[data-money-linked] input[type=checkbox]').uncheck();
    await until(() => psql(`select auto_import from user_challenges where id='${track}'`) === 'f');
    await rest(ana.tok, 'DELETE', `money_entries?note=eq.yesterday`);
    check('switched off, the log stops changing the challenge', progress(track) === '2 2', progress(track));
    await p.locator('[data-money-linked] input[type=checkbox]').check();
    await until(() => progress(track) === '1 1');
    check('switched back on, the challenge follows the log again', progress(track) === '1 1', progress(track));
    // Waiting for verification: the record is frozen.
    psql(`update user_challenges set verification_requested_at = now() where id='${track}'`);
    await rest(ana.tok, 'DELETE', `money_entries?spent_on=eq.${TODAY}`);
    check('once verification is requested, the log no longer touches it', progress(track) === '1 1', progress(track));
    psql(`update user_challenges set verification_requested_at = null where id='${track}'`);
    await rest(ana.tok, 'POST', 'money_entries', { user_id: ana.id, kind: 'expense', amount: 1500, category: 'food', spent_on: TODAY, note: 'Lunch with =SUM(A1)' });
    check('nothing in the money log gave XP', xp(ana.id) === xpBefore, `${xpBefore} → ${xp(ana.id)}`);
    const made = await rest(ana.tok, 'POST', 'challenges', { creator_id: ana.id, title: 'Registar todas as despesas do mês', pillars: ['wealth'], difficulty: 1, target_value: 30, unit: 'dias', duration_days: 30 });
    check('a challenge written in Portuguese counts toward following a budget too', ok(made) && made.json[0].tag === 'budget', made.text.slice(0, 200));
  });

  await part('days on budget', async () => {
    // This month so far: 1,500 spent today. The budget is 50,000.
    await p.goto(B + '/money'); await p.locator('[data-money-starter=budget] button').click(); await p.waitForURL('**/challenges/*', { timeout: 30000 });
    const uc = p.url().split('/').pop();
    check('“days on budget” says the month has to fit the budget', /still inside your budget/.test(await p.locator('[data-money-auto]').innerText()));
    check('a recorded day inside the budget counts', progress(uc) === '1 1', progress(uc));
    await rest(ana.tok, 'PATCH', `money_settings?user_id=eq.${ana.id}`, { month_budget: 1000 });
    check('once the month is over the budget, the day no longer counts', progress(uc) === '0 0', progress(uc));
    await rest(ana.tok, 'PATCH', `money_settings?user_id=eq.${ana.id}`, { month_budget: 50000 });
    check('and with a budget that fits again, it does', progress(uc) === '1 1', progress(uc));
    await rest(ana.tok, 'DELETE', `money_settings?user_id=eq.${ana.id}`);
    check('without a budget there is nothing to stay inside', progress(uc) === '0 0', progress(uc));
    await p.goto(B + '/money'); await p.waitForSelector('[data-money-page]');
    await rest(ana.tok, 'POST', 'money_settings', { user_id: ana.id, month_budget: 50000 });
    check('the tracking challenge was not affected by the budget', progress(track) === '1 1', progress(track));
  });

  // ───────────────────────────── last month, and the report ─────────────────────────────
  await part('the report', async () => {
    psql(`insert into money_entries (user_id, kind, amount, category, method, spent_on) values
      ('${ana.id}', 'expense', 2000, 'food', 'cash', '${PREV}-03'), ('${ana.id}', 'expense', 1000, 'transport', 'card', '${PREV}-10'), ('${ana.id}', 'income', 90000, 'salary', 'cash', '${PREV}-01');
      update money_entries set created_at = spent_on + interval '12 hours' where user_id='${ana.id}' and spent_on < date '${MONTH}-01';`);
    await p.goto(B + '/money'); await p.waitForSelector('[data-money-facts]');
    check('this month is compared with the last one', new RegExp(`${Math.abs(Math.round(((Number(psql(`select sum(amount) from money_entries where user_id='${ana.id}' and kind='expense' and spent_on >= '${MONTH}-01'`)) - 3000) / 3000) * 100))}% (less|more) than last month`).test(await p.locator('[data-money-facts]').innerText()), await p.locator('[data-money-facts]').innerText());
    await p.locator('[data-money-prev]').click(); await p.waitForURL(`**/money?m=${PREV}`);
    check('last month can be opened, with its own numbers', (await total('spent')) === '3000' && (await total('income')) === '90000' && (await p.locator('[data-money-next]').count()) === 1 && /can still add it/.test(await p.locator('[data-money-add]').innerText()));
    await p.locator('[data-money-report-link]').click(); await p.waitForSelector(`[data-money-report="${PREV}"]`);
    const report = await p.locator('[data-money-report]').innerText();
    check('the report gives the totals of the month', digits(await p.locator('[data-report-total=spent] dd').first().innerText()) === '3000' && digits(await p.locator('[data-report-total=left] dd').first().innerText()) === '87000' && /The whole month/.test(report));
    check('it says the month in words', /you spent Kz\s?3,000 and Kz\s?90,000 came in/.test(report) && /Food was the largest part of your spending: 67% of it/.test(report) && /You kept a record on 3 of \d\d days/.test(report), (await p.locator('[data-report-words]').innerText()));
    check('it has where it went, how it was paid, week by week and the largest expenses', /Transport/.test(await p.locator('[data-report-categories]').innerText()) && /Card/.test(await p.locator('[data-report-methods]').innerText()) && /Days 1 to 7/.test(await p.locator('[data-report-weeks]').innerText()) && /Food/.test(await p.locator('[data-report-biggest]').innerText()));
    check('it says it is private and not advice', /private to you/.test(report) && /not financial advice/.test(report));
    const share = await p.locator('[data-report-share-text]').innerText();
    check('the summary for a challenge carries no amounts', /I kept a record of my money on 3 of/.test(share) && /Food \(67%\), then Transport \(33%\)/.test(share) && !/Kz|\$|3,000|2,000|1,000|90,000/.test(share), share);
    await p.emulateMedia({ media: 'print' });
    check('printed, the report stands alone', !(await p.locator('aside[data-app-chrome]').isVisible()) && !(await p.locator('[data-money-print]').isVisible()) && !(await p.locator('[data-report-share]').isVisible()) && (await p.locator('[data-money-report] h1').isVisible()));
    await p.emulateMedia({ media: 'screen' });
    await p.screenshot({ path: OUT + '30-report.png', fullPage: true });
    // This month's report, and the file.
    await p.goto(B + `/money/report/${MONTH}`); await p.waitForSelector(`[data-money-report="${MONTH}"]`);
    check('this month’s report says it is the month so far and compares with the last', /The month so far/.test(await p.locator('[data-money-report]').innerText()) && /Month before: Kz\s?3,000/.test(await p.locator('[data-report-total=spent]').innerText()) && /within your budget/.test(await p.locator('[data-report-words]').innerText()), await p.locator('[data-report-words]').innerText());
    const file = await p.request.get(B + `/money/export?m=${MONTH}`);
    const text = await file.text();
    check('the month downloads as a spreadsheet file', file.status() === 200 && /text\/csv/.test(file.headers()['content-type']) && /attachment; filename="ascend-money-/.test(file.headers()['content-disposition']) && text.charCodeAt(0) === 0xfeff && /Date,Kind,Category,Paid with,Amount,Note/.test(text) && new RegExp(`${TODAY},Spent,Food,Cash,1500.00,`).test(text), text.slice(0, 300));
    check('a note that looks like a formula is written as plain text', /,'?Lunch with =SUM\(A1\)/.test(text) && !/,=SUM/.test(text) && !/^=|,=|,\+|,@/m.test(text.replace(/Lunch with =SUM\(A1\)/g, '')), text);
    psql(`update money_entries set note = '=HYPERLINK("http://x")' where user_id='${ana.id}' and spent_on='${TODAY}' and category='food'`);
    const risky = await (await p.request.get(B + `/money/export?m=${MONTH}`)).text();
    check('a note that starts like a formula cannot run when the file is opened', /"'=HYPERLINK\(""http:\/\/x""\)"/.test(risky), risky.slice(-200));
    const theirs = await (await eve.page.request.get(B + `/money/export?m=${MONTH}`)).text();
    const anon = await (await browser.newContext()).request.get(B + `/money/export?m=${MONTH}`, { maxRedirects: 0 }).catch((e) => ({ status: () => 0, text: async () => String(e) }));
    check('the file holds the person’s own lines only', !/Lunch|1500/.test(theirs) && theirs.trim().split('\n').length === 1 && anon.status() !== 200, `${anon.status()}`);
    for (const bad of ['2999-01', 'nope', '1999-12']) { await p.goto(B + `/money/report/${bad}`); await p.waitForLoadState('networkidle'); check(`there is no report for ${bad}`, (await p.locator('[data-money-report]').count()) === 0 && !/Kz/.test(await p.locator('main').innerText())); }
    await eve.page.goto(B + `/money/report/${PREV}`); await eve.page.waitForSelector('[data-money-report]');
    check('another member’s report of the same month is empty', /Nothing was written down/.test(await eve.page.locator('[data-report-words]').innerText()) && !/3,000|90,000/.test(await eve.page.locator('[data-money-report]').innerText()));
  });

  // ───────────────────────────── elsewhere in the app ─────────────────────────────
  await part('around the app', async () => {
    await p.goto(B + '/journey/wealth'); await p.waitForSelector('[data-pillar-money]');
    check('the Financial pillar shows the money log, to its owner', /spent, \d+ days? recorded\. Only you can see this/.test(await p.locator('[data-pillar-money]').innerText()), await p.locator('[data-pillar-money]').innerText());
    await p.goto(B + '/journey/body'); await p.waitForSelector('[data-pillar-page]');
    check('the other pillars do not', (await p.locator('[data-pillar-money]').count()) === 0);
    await p.goto(B + '/community'); await p.waitForLoadState('networkidle');
    const feed = await rest(eve.tok, 'GET', `user_challenges?select=id&user_id=eq.${ana.id}`);
    check('the tracking challenge is private: another member cannot see it', Array.isArray(feed.json) && feed.json.length === 0);
    // The monthly notice.
    check('outside the first week of a month nothing is announced', sql(`select public.money_report_notices(date '${MONTH}-09')`) === '0');
    check('in the first week, whoever kept a record last month is told once', sql(`select public.money_report_notices(date '${MONTH}-02')`) === '1' && sql(`select public.money_report_notices(date '${MONTH}-03')`) === '0' && psql(`select count(*) from notifications where dedupe_key='money-report:${PREV}'`) === '1');
    const n = psql(`select type || '|' || title || '|' || link || '|' || body from notifications where dedupe_key='money-report:${PREV}'`);
    check('the notice opens that month’s report and carries no amounts', n.startsWith(`report_ready|Your monthly money report is ready|/money/report/${PREV}|Your report for `) && !/\d{3,}[.,]\d|Kz/.test(n.split('|')[3].replace(/\d{4}/, '')), n);
  });

  // ───────────────────────────── in Portuguese, on a phone ─────────────────────────────
  await part('Portuguese on a phone', async () => {
    const rui = await person('rui', 'Rui', 'pt-PT');
    const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-PT', storageState: await rui.ctx.storageState() });
    const ph = await ctx.newPage(); ph.on('pageerror', (e) => errors.push(`PHONE ${e.message}`));
    const wide = () => ph.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await ph.goto(B + '/dashboard'); await ph.waitForSelector('[data-mobile-more]'); await ph.waitForLoadState('networkidle'); await ph.click('[data-mobile-more]');
    check('on a phone, Money is under “More” in the top bar', (await ph.locator('#mobile-more a[href="/money"]').isVisible()) && (await wide()) <= 0, await wide());
    await ph.locator('#mobile-more a[href="/money"]').click(); await ph.waitForSelector('[data-money-page]');
    const text = await ph.locator('main').innerText();
    check('the page is in Portuguese', /Dinheiro/.test(await ph.locator('h1').innerText()) && /Regista/.test(text) && /Só tu vês isto/.test(text) && /Alimentação/.test(text) && /Numerário/.test(text) && !/Write it down|Where it went|Day by day|Only you can see/.test(text));
    const form = ph.locator('[data-money-form=new]');
    await form.locator('#new-amount').fill('1.500');
    check('“1.500” is one thousand five hundred in Portuguese', digits(await form.locator('text=/Lido como/').innerText()) === '1500', await form.locator('text=/Lido como/').innerText());
    await form.locator('[data-money-category=giving]').click(); await form.locator('[data-money-save]').click();
    await until(async () => digits(await ph.locator('[data-money-total=spent] dd').innerText()) === '1500');
    check('the amount is written the Portuguese way', /1[\s\u00a0\u202f.]500\s?Kz/.test(await ph.locator('[data-money-total=spent] dd').innerText()) && psql(`select amount || ' ' || category from money_entries where user_id='${rui.id}'`) === '1500.00 giving', await ph.locator('[data-money-total=spent] dd').innerText());
    check('the page fits the phone', (await wide()) <= 0, await wide());
    await ph.screenshot({ path: OUT + '30-money-phone.png', fullPage: true });
    await ph.goto(B + `/money/report/${MONTH}`); await ph.waitForSelector('[data-money-report]');
    const report = await ph.locator('main').innerText();
    check('the report is in Portuguese and fits the phone', /Relatório de dinheiro/.test(report) && /Dízimo e ofertas foi a maior parte dos teus gastos: 100%/.test(report) && /não é aconselhamento financeiro/.test(report) && (await wide()) <= 0, `${await wide()}`);
    const csv = await ph.evaluate(async (u) => (await fetch(u)).text(), `/money/export?m=${MONTH}`);
    check('the Portuguese file uses semicolons and a decimal comma', /Data;Tipo;Categoria;Pago com;Valor;Nota/.test(csv) && /;Gasto;Dízimo e ofertas;Numerário;1500,00;/.test(csv), JSON.stringify(csv));
    psql(`insert into money_entries (user_id, kind, amount, category, spent_on) select '${rui.id}', 'expense', 100, 'food', ('${PREV}-0' || g)::date from generate_series(1, 3) g`);
    sql(`select public.money_report_notices(date '${MONTH}-01')`);
    await ph.goto(B + '/notifications'); await ph.waitForLoadState('networkidle');
    const notes = await ph.locator('main').innerText();
    check('the monthly notice reads in Portuguese, with the month by name', /O teu relatório mensal de dinheiro está pronto/.test(notes) && /O teu relatório de [a-zç]+ de \d{4} está pronto: o que entrou, o que saiu e para onde foi\./.test(notes), notes.slice(0, 300));
    // An admin has one more button in the top bar.
    psql(`insert into platform_admins (user_id) values ('${rui.id}') on conflict do nothing`);
    await ph.goto(B + '/money'); await ph.waitForSelector('[data-money-page]');
    check('the top bar still fits for an admin', (await wide()) <= 0, await wide());
  });

  check('from first to last, the money log gave nobody XP', psql(`select count(*) from xp_events`) === '0' || xp(ana.id) === xpBefore, xp(ana.id));
  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
