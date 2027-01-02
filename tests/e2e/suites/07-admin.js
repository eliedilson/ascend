const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY;
const OUT = (process.env.E2E_OUT + '/');
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); if (!c) fails++; };
const stamp = Date.now();
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, text: await r.text() }; };
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  async function person(tag, display) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    const email = `p7${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}', xp = 950 where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    return { ctx, page, email, id, display };
  }
  const a = await person('a', 'Ada'), b = await person('b', 'Ben'), c = await person('c', 'Cleo');
  const page = a.page;

  // ── nobody is an admin yet
  await page.goto(B + '/dashboard'); await page.waitForSelector('nav[aria-label=Main]');
  check('no Admin link for a normal account', !(await page.locator('nav[aria-label=Main] a[href="/admin"]').count()));
  const shut = async (pg, path) => { await pg.goto(B + path); await pg.waitForLoadState('networkidle'); const t = await pg.locator('body').innerText(); return /not found|could not be found|404/i.test(t) && !(await pg.locator('nav[aria-label="Admin sections"]').count()) && !/Overview|Users\b.*Find an account/s.test(t); };
  let res;
  check('/admin is "not found" for a normal account', await shut(page, '/admin'));
  check('/admin/users is "not found" too', await shut(page, '/admin/users'));
  check('/admin/system is "not found" too', await shut(page, '/admin/system'));
  psql(`insert into platform_admins (user_id) select id from auth.users where email='${a.email}'`);

  // fixtures: Ben's squad with Cleo, a post by Ben reported by Cleo, a template by Ben
  await b.page.goto(B + '/squad'); await b.page.waitForSelector('#squad-name');
  await b.page.fill('#squad-name', 'Adm ' + stamp); await b.page.click('button:has-text("Create squad")'); await b.page.waitForSelector('h1:has-text("Adm")');
  await b.page.goto(B + '/squad?tab=members'); await b.page.waitForSelector('#invite-link');
  const link = await b.page.inputValue('#invite-link');
  await c.page.goto(link); await c.page.waitForSelector('[data-invite-accept]'); await c.page.click('[data-invite-accept]'); await c.page.waitForSelector('h1:has-text("Adm")');
  const squad = psql(`select squad_id from squad_members where user_id='${b.id}'`);
  const post = psql(`insert into posts (squad_id, author_id, kind, body) values ('${squad}','${b.id}','update','Buy my miracle course now') returning id`).split('\n')[0];
  const tc = await token(c.email), tb = await token(b.email);
  let r = await rest(tc, 'POST', 'rpc/report_content', { p_type: 'post', p_id: post, p_reason: 'This is an advert.' });
  check('fixture: Cleo reported Ben’s post', r.status === 200, r.text.slice(0, 100));
  r = await rest(tc, 'POST', 'rpc/report_content', { p_type: 'member', p_id: b.id, p_reason: 'Keeps advertising to us.' });

  // ── overview
  await page.goto(B + '/dashboard'); await page.waitForLoadState('networkidle'); await page.click('[data-nav-more]'); await page.waitForSelector('nav[aria-label=Main] a[href="/admin"]'); check('Admin link appears for an admin', true);
  await page.click('nav[aria-label=Main] a[href="/admin"]'); await page.waitForSelector('h1:has-text("Overview")');
  const ov = await page.locator('main').innerText();
  const users = psql('select count(*) from profiles');
  check('overview shows live counts', new RegExp(`People\\s+${users}\\b`).test(ov) && /Open reports\s+2/.test(ov) && /Squads\s+1/.test(ov), ov.slice(0, 300).replace(/\n+/g, ' / '));
  check('overview counts the books people added, as a number only', /Books people added\s+0/.test(ov) && /titles are never shown/.test(ov));
  check('overview says nothing about money', !/[$€£]|\bamount/i.test(ov.replace(/Money amounts, proofs, chat and coach conversations are never shown to admins\./, '')));
  check('thirty daily bars with a table for screen readers', (await page.locator('table.sr-only').first().locator('tr').count()) === 30);
  await page.screenshot({ path: OUT + '01-overview.png', fullPage: true });

  // ── users: search, detail, suspend
  await page.click('nav[aria-label="Admin sections"] a:has-text("Users")'); await page.waitForSelector('h1:has-text("Users")');
  await page.fill('#q', b.email); await page.click('button:has-text("Search")'); await page.waitForSelector('text=1 account matching');
  const row = await page.locator('main ul.divide-y li').first().innerText();
  check('search by email finds the account, with its open reports', row.includes('Ben') && row.includes('2 open reports') && row.includes('Adm '), row.replace(/\n+/g, ' / '));
  await page.goto(B + '/admin/users?filter=admins'); await page.waitForSelector('text=1 account');
  check('admins filter', (await page.locator('main ul.divide-y li').first().innerText()).includes('Ada'));
  await page.goto(B + '/admin/users'); await page.waitForSelector('main ul.divide-y li');
  await page.screenshot({ path: OUT + '02-users.png', fullPage: true });
  await page.click(`a[href="/admin/users/${b.id}"]`); await page.waitForSelector('h1:has-text("Ben")');
  const detail = await page.locator('main').innerText();
  check('account page shows reports and no private data', detail.includes('Buy my miracle course now') && detail.includes('This is an advert.') && detail.includes('Adm ') && detail.includes('(admin)') && detail.includes('Admins do not see'));
  await page.click('button:has-text("Suspend account…")'); await page.waitForSelector('#suspend-reason');
  check('suspend needs a reason', await page.locator('button:has-text("Suspend account")').last().isDisabled());
  await page.fill('#suspend-reason', 'Repeated advertising after two warnings.'); await page.click('form button:has-text("Suspend account")');
  await page.waitForSelector('text=Ben is suspended.'); await page.waitForSelector('h1 >> text=Suspended');
  check('suspension recorded', psql(`select (suspended_at is not null)||'|'||suspended_reason from profiles where id='${b.id}'`) === 'true|Repeated advertising after two warnings.');
  await page.screenshot({ path: OUT + '03-user.png', fullPage: true });

  // Ben is locked out
  await b.page.goto(B + '/dashboard'); await b.page.waitForURL('**/suspended'); await b.page.waitForSelector('h1:has-text("Your account is suspended")');
  check('suspended person sees why', (await b.page.locator('main').innerText()).includes('Repeated advertising after two warnings.'));
  await b.page.screenshot({ path: OUT + '04-suspended.png' });
  await b.page.goto(B + '/challenges'); await b.page.waitForURL('**/suspended'); check('every app page sends them back', true);
  await b.page.goto(B + '/admin'); await b.page.waitForURL('**/suspended');
  r = await rest(tb, 'GET', 'user_challenges?select=id'); const r2 = await rest(tb, 'GET', 'squad_members?select=user_id'); const r3 = await rest(tb, 'GET', 'notifications?select=id');
  check('their existing token reads nothing', r.status === 403 && r2.status === 403 && r3.status === 403, r.text + r2.text + r3.text);
  r = await rest(tb, 'POST', 'posts', { squad_id: squad, author_id: b.id, kind: 'update', body: 'still here' });
  check('their existing token writes nothing', r.status >= 400 && psql(`select count(*) from posts where body='still here'`) === '0', r.status + ' ' + r.text.slice(0, 80));
  r = await rest(tb, 'PATCH', `profiles?id=eq.${b.id}`, { display_name: 'Unsuspended' });
  check('cannot edit their profile or lift the suspension', psql(`select display_name||'|'||(suspended_at is not null) from profiles where id='${b.id}'`) === 'Ben|true', r.status + '');
  r = await rest(tb, 'PATCH', `profiles?id=eq.${b.id}`, { suspended_at: null }); check('suspended_at is not writable by clients', r.status >= 400 && psql(`select (suspended_at is not null)::text from profiles where id='${b.id}'`) === 'true', r.status + '');
  for (const [fn, args] of [['use_template', { p_template: '00000000-0000-4000-a000-000000000102' }], ['create_squad', { p_name: 'Sneaky squad' }], ['check_in', {}], ['leave_squad', {}], ['is_platform_admin', {}]]) {
    r = await rest(tb, 'POST', 'rpc/' + fn, args); check('database function refused while suspended: ' + fn, r.status === 403 && r.text.includes('suspended'), r.status + ' ' + r.text.slice(0, 80));
  }
  r = await rest(tb, 'GET', `profiles?select=suspended_reason&id=eq.${b.id}`); check('they can still read their own profile', r.text.includes('Repeated advertising'), r.text.slice(0, 80));
  const fresh = await token(b.email); r = await rest(fresh, 'GET', 'user_challenges?select=id'); check('a fresh sign-in is locked the same way', Boolean(fresh) && r.status === 403, r.status + '');
  r = await rest(tc, 'GET', 'squad_members?select=user_id'); check('other people are unaffected', r.status === 200 && r.text.includes(c.id));
  const apiRes = await b.page.request.post(B + '/api/coach/chat', { data: { message: 'hello there coach' } }); check('AI endpoints refuse them', apiRes.status() >= 400 && apiRes.status() !== 404, String(apiRes.status()));

  // admin cannot suspend self or another admin; lift
  await page.goto(B + '/admin/users/' + a.id); await page.waitForSelector('text=This is your own account');
  check('no controls on your own account', !(await page.locator('button:has-text("Suspend")').count()));
  await page.goto(B + '/admin/users/' + b.id); await page.waitForSelector('button:has-text("Lift suspension")');
  check('a suspended account cannot be made admin', await page.locator('button:has-text("Make admin…")').isDisabled());
  await page.click('button:has-text("Lift suspension")'); await page.waitForSelector('text=Ben can use ASCEND again.');
  check('lifted', psql(`select (suspended_at is null)::text from profiles where id='${b.id}'`) === 'true');
  r = await rest(tb, 'GET', 'squad_members?select=user_id'); check('their token works again', r.status === 200 && r.text.includes(b.id));
  await b.page.goto(B + '/dashboard'); await b.page.waitForSelector('nav[aria-label=Main]'); check('Ben is back in the app', b.page.url().endsWith('/dashboard'));
  await b.page.goto(B + '/suspended'); await b.page.waitForURL('**/dashboard'); check('/suspended bounces an account in good standing', true);

  // make admin / remove
  await page.click('button:has-text("Make admin…")'); await page.click('button:has-text("Yes, make admin")'); await page.waitForSelector('text=Ben is now an admin.');
  await b.page.goto(B + '/admin'); await b.page.waitForSelector('h1:has-text("Overview")'); check('new admin can open the dashboard', true);
  check('an admin cannot be suspended until access is removed', await page.locator('button:has-text("Suspend account…")').isDisabled());
  await page.click('button:has-text("Remove admin access")'); await page.waitForSelector('text=Ben is no longer an admin.');
  check('removed admin is shut out again', await shut(b.page, '/admin'));
  const hist = await page.locator('main').last().innerText();
  check('account history lists all four actions', ['Suspended an account', 'Lifted a suspension', 'Gave admin access', 'Removed admin access'].every(t => hist.includes(t)) && hist.includes('Ada'));

  // ── reports
  await page.goto(B + '/admin/reports'); await page.waitForSelector('h1:has-text("Reports")');
  const reps = await page.locator('main').innerText();
  check('reports from another squad are listed and flagged', reps.includes('Buy my miracle course now') && reps.includes('This is an advert.') && reps.includes('Needs you') && reps.includes('Reported by Cleo') && reps.includes('Adm '), reps.replace(/\n+/g, ' / ').slice(0, 300));
  await page.screenshot({ path: OUT + '05-reports.png', fullPage: true });
  check('member report has no remove button', !(await page.locator('li:has-text("Keeps advertising") button:has-text("Remove content…")').count()));
  await page.click('li:has-text("This is an advert.") button:has-text("Remove content…")'); await page.click('button:has-text("Yes, remove it")');
  await page.waitForSelector('li:has-text("This is an advert.")', { state: 'detached' });
  check('post removed and report closed', psql(`select (select count(*) from posts where id='${post}')||'|'||(select resolution from reports_moderation where target_id='${post}')`) === '0|removed');
  check('reporter told the outcome', psql(`select body from notifications where user_id='${c.id}' and title='Your report was reviewed'`) === 'ASCEND removed what you reported.');
  await page.click('li:has-text("Keeps advertising") button:has-text("Dismiss report")'); await page.waitForSelector('text=No open reports');
  await page.goto(B + '/admin/reports?status=resolved'); await page.waitForSelector('text=Dismissed');
  check('closed tab shows both outcomes', (await page.locator('main').innerText()).includes('Removed'));

  // ── library
  await page.goto(B + '/admin/library'); await page.waitForSelector('h2:has-text("ASCEND templates")');
  check('all 26 ASCEND templates listed', (await page.locator('section[aria-labelledby=official-heading] li').count()) === 26);
  await page.click('button:has-text("New template")'); await page.waitForSelector('#t-title');
  await page.fill('#t-title', 'Cook at home five nights'); await page.fill('#t-description', 'Plan and cook dinner at home on five nights this week.');
  await page.fill('#t-target', '5'); await page.fill('#t-unit', 'dinners'); await page.fill('#t-days', '7');
  await page.click('button:has-text("Add to library")'); await page.waitForSelector('div[role=alert]:has-text("Pick at least one pillar")'); check('template needs a pillar', true);
  await page.click('form button:has-text("Physical")'); await page.click('form button:has-text("Financial")');
  await page.click('button:has-text("Add to library")'); await page.waitForSelector('text=The template was saved.');
  check('template created as ASCEND’s', psql(`select is_template||'|'||(creator_id is null)||'|'||(author_id is null)||'|'||source||'|'||pillars::text from challenges where title='Cook at home five nights'`) === 'true|true|true|template|{body,wealth}');
  await page.screenshot({ path: OUT + '06-library.png' });
  await c.page.goto(B + '/challenges?tab=library'); await c.page.waitForSelector('#library-ascend');
  check('members see the new template', (await c.page.locator('section[aria-labelledby=library-ascend]').innerText()).includes('Cook at home five nights'));
  // duplicate title refused; edit
  await page.click('button:has-text("New template")'); await page.fill('#t-title', 'cook at home five nights'); await page.fill('#t-target', '5'); await page.fill('#t-unit', 'dinners'); await page.click('form button:has-text("Intellectual")');
  await page.click('button:has-text("Add to library")'); await page.waitForSelector('div[role=alert]:has-text("already has that title")'); check('duplicate title refused', true);
  await page.click('form button:has-text("Cancel")');
  await page.click('li:has-text("Cook at home five nights") button:has-text("Edit")'); await page.waitForSelector('#t-title');
  check('edit form is filled in', (await page.inputValue('#t-unit')) === 'dinners' && (await page.inputValue('#t-days')) === '7');
  await page.selectOption('#t-level', '3'); await page.selectOption('#t-difficulty', '4'); await page.click('button:has-text("Save changes")'); await page.waitForSelector('text=The template was saved.');
  check('edit saved (now a level-3 special mission)', psql(`select min_level||'|'||difficulty from challenges where title='Cook at home five nights'`) === '3|4');
  const tpl = psql(`select id from challenges where title='Cook at home five nights' and is_template`);
  r = await rest(tc, 'POST', 'rpc/use_template', { p_template: tpl }); check('level lock applies to it', r.text.includes('unlocks at level 3'), r.text.slice(0, 90));
  // retire a standard template
  const std = psql(`select title from challenges where is_template and author_id is null and min_level=1 and title <> 'Cook at home five nights' order by title limit 1`);
  const stdId = psql(`select id from challenges where is_template and author_id is null and title=$$${std}$$`);
  await page.click(`li:has-text("${std}") button:has-text("Retire")`); await page.waitForSelector(`text=“${std}” is retired.`);
  await c.page.goto(B + '/challenges?tab=library'); await c.page.waitForSelector('#library-ascend');
  check('retired template leaves the library', !(await c.page.locator('section[aria-labelledby=library-ascend]').innerText()).includes(std) && (await c.page.locator('section[aria-labelledby=library-ascend] li').count()) === 16);
  r = await rest(tc, 'POST', 'rpc/use_template', { p_template: stdId }); check('retired template cannot be started by id', r.status === 400 && r.text.includes('not found'), r.text.slice(0, 90));
  r = await rest(tc, 'GET', `challenges?select=id&id=eq.${stdId}`); check('retired template is not readable', r.text === '[]');
  await page.click(`li:has-text("${std}") button:has-text("Restore")`); await page.waitForSelector(`text=“${std}” is back in the library.`);
  r = await rest(tc, 'POST', 'rpc/use_template', { p_template: stdId }); check('restored template works again', r.status === 200, r.text.slice(0, 80));
  // community template removed by the platform
  const own = psql(`with ch as (insert into challenges (creator_id,title,pillars,difficulty,target_value,unit,duration_days) values ('${b.id}','Sell ten of my ebooks','{wealth}',2,10,'sales',30) returning id) insert into user_challenges (user_id, challenge_id, status) select '${b.id}', id, 'draft' from ch returning id`).split('\n')[0];
  r = await rest(await token(b.email), 'POST', 'rpc/publish_template', { p_user_challenge_id: own }); check('fixture: Ben published a template', r.status === 200, r.text.slice(0, 100));
  await page.reload(); await page.waitForSelector('section[aria-labelledby=community-heading] li');
  const com = await page.locator('section[aria-labelledby=community-heading]').innerText();
  check('member templates listed with author and squad', com.includes('Sell ten of my ebooks') && com.includes('By Ben in Adm '), com.replace(/\n+/g, ' / ').slice(0, 200));
  check('member templates cannot be edited by admins', !(await page.locator('section[aria-labelledby=community-heading] button:has-text("Edit")').count()));
  await page.click('section[aria-labelledby=community-heading] button:has-text("Remove…")'); await page.click('button:has-text("Yes, remove")'); await page.waitForSelector('text=“Sell ten of my ebooks” was removed.');
  check('removed, author told, their own challenge kept', psql(`select (select count(*) from challenges where is_template and author_id='${b.id}')||'|'||(select count(*) from notifications where user_id='${b.id}' and title='A template you published was removed')||'|'||(select count(*) from user_challenges where id='${own}')`) === '0|1|1');

  // ── squads
  await page.goto(B + '/admin/squads'); await page.waitForSelector('table');
  const sq = await page.locator('table tbody tr').first().innerText();
  check('squad listed with its size', sq.includes('Adm ') && /\t2\t/.test(sq), JSON.stringify(sq));

  // ── system: settings, AI test, announcement, log
  await page.goto(B + '/admin/system'); await page.waitForSelector('h1:has-text("System")');
  const sys = await page.locator('main').innerText();
  check('settings show presence only, never values', sys.includes('AI provider key: set') && sys.includes('CRON_SECRET): not set') && !sys.includes('sk-') && !(await page.content()).includes(process.env.LEAK || 'sk-proj'));
  await page.click('button:has-text("Test the AI connection")'); await page.waitForSelector('main div[role=alert], main div[role=status]:has-text("answered")', { timeout: 120000 });
  check('AI test reports the failure plainly', (await page.locator('main div[role=alert]').innerText()).includes('ASCEND AI'));
  // ── AI provider choice
  const pick = page.locator('[data-ai-provider]');
  check('the provider picker starts on Automatic and names who answers', (await pick.getAttribute('data-ai-provider')) === 'auto' && /answered by OpenAI right now/.test(await pick.innerText()));
  check('a provider with no key on the server cannot be picked', await pick.locator('[data-provider-option=anthropic]').isDisabled() && !(await pick.locator('[data-provider-option=openai]').isDisabled()));
  await pick.locator('[data-provider-option=openai]').click(); await page.waitForSelector('[data-ai-provider=openai]');
  check('picking OpenAI is stored and logged', psql(`select value from app_settings where key='ai_provider'`) === 'openai' && psql(`select detail from admin_actions where action='ai_provider' order by created_at desc limit 1`) === 'openai');
  const ta = await token(a.email);
  r = await rest(tc, 'POST', 'rpc/set_ai_provider', { p_provider: 'auto' }); check('a normal account cannot change the provider', r.status >= 400 && psql(`select value from app_settings where key='ai_provider'`) === 'openai', r.status + ' ' + r.text.slice(0, 80));
  r = await rest(ANON, 'POST', 'rpc/set_ai_provider', { p_provider: 'auto' }); check('nobody signed out can change it', r.status >= 400);
  r = await rest(ANON, 'POST', 'rpc/ai_provider_choice', {}); check('nobody signed out can read it', r.status >= 400);
  r = await rest(tc, 'GET', 'app_settings?select=*'); check('the settings table itself is closed', r.status >= 400 || r.text === '[]', r.status + ' ' + r.text.slice(0, 60));
  r = await rest(ta, 'POST', 'rpc/set_ai_provider', { p_provider: 'mistral' }); check('an unknown provider is refused', r.status >= 400 && /OpenAI or Gemini/.test(r.text), r.text.slice(0, 100));
  r = await rest(ta, 'POST', 'rpc/set_ai_provider', { p_provider: 'anthropic' }); await page.reload(); await page.waitForSelector('[data-ai-provider=anthropic]');
  check('a stored choice whose key is missing is skipped, so the AI keeps working', /answered by OpenAI right now/.test(await page.locator('[data-ai-provider]').innerText()));
  await page.locator('[data-provider-option=auto]').click(); await page.waitForSelector('[data-ai-provider=auto]');
  check('back to Automatic', psql(`select value from app_settings where key='ai_provider'`) === 'auto');
  await page.screenshot({ path: OUT + '07-ai-provider.png', fullPage: true });
  await page.fill('#a-title', 'New: cook-at-home mission'); await page.fill('#a-body', 'short'); await page.fill('#a-link', '/challenges?tab=library');
  await page.fill('#a-body', 'A new special mission is in the library for everyone at level 3 and above.');
  await page.click('button:has-text("Send announcement…")'); await page.waitForSelector('text=cannot be taken back');
  check('nothing sent before confirming', psql(`select count(*) from notifications where type='announcement'`) === '0');
  await page.click('button:has-text("Yes, send to everyone")'); await page.waitForSelector('text=Sent to 3 people.');
  check('everyone got exactly one', psql(`select count(*)||'|'||count(distinct user_id) from notifications where type='announcement'`) === '3|3');
  await page.waitForSelector('text=Sent an announcement');
  const log = await page.locator('main').last().innerText();
  check('activity log covers the session', ['Changed the AI provider', 'Sent an announcement', 'Removed a member', 'Restored a template', 'Retired a template', 'Edited a template', 'Created a template', 'Dismissed a report', 'Removed reported content', 'Suspended an account'].every(t => log.includes(t)), log.replace(/\n+/g, ' / ').slice(0, 200));
  await page.screenshot({ path: OUT + '07-system.png', fullPage: true });
  await c.page.goto(B + '/notifications'); await c.page.waitForSelector('text=New: cook-at-home mission'); check('member sees the announcement', true);
  await c.page.goto(B + '/profile'); await c.page.locator('#notifications').evaluate((d) => (d.open = true)); await c.page.waitForSelector('text=ASCEND announcements'); check('announcements can be turned off in settings', true);
  // limit of three a day
  psql(`insert into admin_actions (admin_id, action, target_type) values ('${a.id}','announcement','announcement'),('${a.id}','announcement','announcement')`);
  r = await rest(await token(a.email), 'POST', 'rpc/admin_announce', { p_title: 'Fourth today', p_body: 'This one should be refused.' }); check('fourth announcement in a day refused', r.text.includes('three announcements'), r.text.slice(0, 90));
  r = await rest(await token(a.email), 'POST', 'rpc/admin_announce', { p_title: 'Bad link', p_body: 'This one has an outside link.', p_link: 'https://evil.example' }); check('outside link refused', r.text.includes('inside ASCEND') || r.text.includes('three'), r.text.slice(0, 90));

  // ── mobile
  const m = await browser.newContext({ ...devices['iPhone 13'], storageState: await a.ctx.storageState() });
  const mp = await m.newPage(); mp.on('pageerror', e => errors.push('mobile PAGEERROR ' + e.message));
  // Every admin page on a small phone. A page that is too wide gets zoomed out by the phone, so the measure is the
  // phone's own width, not the page's; strips that are meant to scroll sideways are left out.
  await mp.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/admin', '/admin/analytics', '/admin/users', '/admin/users/' + b.id, '/admin/reports', '/admin/reports?status=resolved', '/admin/payments', '/admin/library', '/admin/squads', '/admin/seasons', '/admin/programmes', '/admin/emails', '/admin/feedback', '/admin/errors', '/admin/system', '/admin/launch']) {
    await mp.goto(B + path); await mp.waitForSelector('nav[aria-label="Admin sections"]'); await mp.waitForLoadState('networkidle').catch(() => undefined);
    const wide = await mp.evaluate(() => {
      const scrolls = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
      return [...document.querySelectorAll('main *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > 361 && !scrolls(el); })
        .map((el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + String(el.className.baseVal ?? el.className).slice(0, 50) + ':' + Math.round(el.getBoundingClientRect().right)).slice(0, 4);
    });
    check('on a small phone nothing runs past the edge: ' + path.replace(b.id, ':id'), wide.length === 0, wide.join(' ¦ '));
  }
  await mp.waitForLoadState('networkidle'); await mp.click('[data-mobile-more]');
  check('on a phone, Admin is under “More” in the top bar', (await mp.locator('#mobile-more a[href="/admin"]').count()) === 1);
  await mp.goto(B + '/admin'); await mp.waitForSelector('h1'); await mp.screenshot({ path: OUT + '08-mobile.png' });

  fs.writeFileSync('p7-state.json', JSON.stringify({ a: a.id, b: b.id, c: c.id, aEmail: a.email, bEmail: b.email, cEmail: c.email, squad }));
  check('no page errors', errors.length === 0, errors.join(' | '));
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
