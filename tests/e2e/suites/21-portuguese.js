// Portuguese: the language follows the browser, can be switched, and no member-facing screen is left in English.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 700) : '')); if (!c) fails++; };
const stamp = Date.now();

// Words that are unmistakably English and are not Portuguese words. One of them on a Portuguese screen is a leftover.
const CORE = /\b(the|your|you|with|this|that|are|have|will|what|when|and|their|they|were|which|there|every|each|yet)\b/gi;
// Short labels that have none of those words: a text that is exactly one of these is a leftover too.
const LABELS = ['Save', 'Cancel', 'Edit', 'Delete', 'Remove', 'Back', 'Continue', 'Close', 'Done', 'Add', 'Next', 'Start', 'Join', 'Leave', 'Share', 'Post', 'Send', 'Copy', 'Copied', 'Settings',
  'Profile', 'Search', 'Loading…', 'Yes', 'Private', 'Public', 'Active', 'Completed', 'Draft', 'Drafts', 'Library', 'Members', 'Missions', 'Duels', 'Leaderboard', 'Partner', 'Today', 'Verified',
  'Locked', 'Challenges', 'Dreams', 'Squad', 'Community', 'Notifications', 'Level', 'Streak', 'Proof', 'Badges', 'Title', 'Description', 'Target', 'Unit', 'Difficulty', 'Deadline', 'Reports',
  'Weekly', 'Monthly', 'Daily', 'Home', 'Skills', 'Pillars', 'Levels', 'Achievements', 'Timeline', 'History', 'Balance', 'Analytics', 'Sign out', 'Sign in', 'Language', 'Report', 'Comment',
  'Follow', 'Following', 'Unfollow', 'Block', 'Accept', 'Decline', 'Submit', 'Update', 'Upload', 'Download', 'Install', 'Connect', 'Disconnect', 'Connected', 'Pause', 'Resume', 'Archive', 'Restore'];

async function leftovers(pg, scope = 'body') {
  return pg.evaluate(({ scope, core, labels }) => {
    const re = new RegExp(core, 'gi');
    const root = document.querySelector(scope) || document.body;
    const out = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('script,style,noscript,[data-user-content],[data-keep-language],code,pre,textarea')) continue;
      const text = n.textContent.replace(/\s+/g, ' ').trim();
      if (text.length < 2) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (re.test(text) || labels.includes(text)) out.push(text.slice(0, 120));
      re.lastIndex = 0;
    }
    for (const el of root.querySelectorAll('[placeholder],[aria-label],[title],[alt]')) {
      if (el.closest('[data-user-content],[data-keep-language]')) continue;
      for (const a of ['placeholder', 'aria-label', 'title', 'alt']) { const v = el.getAttribute(a); if (v && (re.test(v) || labels.includes(v))) out.push(`[${a}] ${v.slice(0, 100)}`); re.lastIndex = 0; }
    }
    return [...new Set(out)];
  }, { scope, core: CORE.source, labels: LABELS });
}

(async () => {
  const browser = await chromium.launch();
  const handler = async (pg) => { await pg.addLocatorHandler(pg.locator('dialog[open] button:has-text("Continuar a subir"), dialog[open] button:has-text("Keep climbing")'), async (b) => { await b.click(); }); return pg; };

  // ───────────── an English browser still gets English
  const en = await handler(await (await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 900 } })).newPage());
  await en.goto(B + '/');
  check('an English browser gets English', (await en.locator('html').getAttribute('lang')) === 'en' && /Become everything you are capable of becoming/.test(await en.locator('body').innerText()));

  // ───────────── a Portuguese browser gets Portuguese without choosing anything
  const ctx = await browser.newContext({ locale: 'pt-PT', viewport: { width: 1280, height: 900 } });
  const p = await handler(await ctx.newPage());
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(B + '/');
  check('a Portuguese browser gets Portuguese', (await p.locator('html').getAttribute('lang')) === 'pt-PT' && /Torna-te tudo aquilo que és capaz de ser/.test(await p.locator('body').innerText()));
  check('the page title is Portuguese', /Plataforma do Potencial Humano/.test(await p.title()), await p.title());
  let left = await leftovers(p);
  check('landing page: nothing left in English', left.length === 0, left.join(' ¦ '));
  await p.screenshot({ path: OUT + '21-landing.png', fullPage: true });

  // the switch
  const top = p.locator('header [data-language-switch-compact] button');
  check('the page header has a language switch too', (await top.allInnerTexts()).join('|') === 'EN|PT' && (await top.nth(1).getAttribute('aria-pressed')) === 'true' && (await top.nth(0).getAttribute('aria-label')) === 'English');
  await top.nth(0).click();
  await p.waitForFunction(() => document.documentElement.lang === 'en');
  check('the header switch changes the language', /Become everything/.test(await p.locator('body').innerText()));
  await p.locator('header [data-language-switch-compact] button').nth(1).click();
  await p.waitForFunction(() => document.documentElement.lang === 'pt-PT');
  check('the language switch names each language in its own language', (await p.locator('[data-language-switch] button').allInnerTexts()).join('|') === 'English|Português');
  await p.locator('[data-language-switch] button:has-text("English")').first().click();
  await p.waitForFunction(() => document.documentElement.lang === 'en');
  check('switching to English works and is remembered', /Become everything/.test(await p.locator('body').innerText()) && (await ctx.cookies()).some((c) => c.name === 'ascend_locale' && c.value === 'en'));
  await p.reload();
  check('the choice survives a reload, over the browser’s own language', (await p.locator('html').getAttribute('lang')) === 'en');
  await p.locator('[data-language-switch] button:has-text("Português")').first().click();
  await p.waitForFunction(() => document.documentElement.lang === 'pt-PT');

  for (const path of ['/login', '/signup', '/privacy', '/terms']) {
    await p.goto(B + path); await p.waitForLoadState('networkidle');
    left = await leftovers(p);
    check(`${path}: nothing left in English`, left.length === 0, left.join(' ¦ '));
  }

  // ───────────── sign up and go through onboarding in Portuguese
  const email = `pt_${stamp}@example.com`;
  await p.goto(B + '/signup'); await p.fill('#email', email); await p.fill('#password', 'correct-horse-9'); await p.click('button[type=submit]');
  await p.waitForURL('**/onboarding');
  const U = psql(`select id from auth.users where email='${email}'`);
  await p.waitForSelector('[data-onboarding-intro]');
  left = await leftovers(p);
  check('onboarding intro: nothing left in English', left.length === 0, left.join(' ¦ '));
  await p.locator('[data-onboarding-intro] button').last().click();
  const answers = ['Tenho 26 anos e trabalho em logística.', 'Um fundador disciplinado, presente para a família.', 'Seis meses de despesas guardadas.', 'Abrir uma pequena marca de roupa.'];
  for (const a of answers) { await p.waitForSelector('textarea'); await p.waitForTimeout(500); left = await leftovers(p); if (left.length) check('onboarding question: nothing left in English', false, left.join(' ¦ ')); await p.fill('textarea', a); await p.click('button[type=submit]'); await p.waitForTimeout(800); }
  await p.waitForSelector('button[aria-pressed]');
  left = await leftovers(p);
  check('onboarding ideas: nothing left in English', left.length === 0, left.join(' ¦ '));
  await p.locator('button[aria-pressed]').first().click();
  const idea = await p.inputValue('textarea');
  check('a tapped idea goes into the answer in Portuguese', idea.length > 2 && !/Public speaking|Sales/.test(idea), idea);
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  await p.waitForSelector('button[aria-pressed]'); await p.locator('button[aria-pressed]').first().click(); await p.click('button[type=submit]');
  await p.waitForSelector('#rating_body'); left = await leftovers(p); check('onboarding ratings: nothing left in English', left.length === 0, left.join(' ¦ '));
  await p.click('button[type=submit]'); await p.waitForSelector('#hours'); left = await leftovers(p); check('onboarding hours: nothing left in English', left.length === 0, left.join(' ¦ '));
  await p.click('button[type=submit]'); await p.waitForTimeout(800);
  await p.waitForSelector('button[aria-pressed]'); await p.locator('button[aria-pressed]').first().click(); await p.click('button[type=submit]');
  await p.waitForSelector('ul.space-y-3 > li h3', { timeout: 60000 });
  left = await leftovers(p);
  check('the draft plan is Portuguese, challenges included', left.length === 0, left.join(' ¦ '));
  await p.screenshot({ path: OUT + '21-plan.png', fullPage: true });
  await p.locator('main button').last().click();
  await p.waitForURL('**/dashboard**', { timeout: 30000 });
  check('the account remembers the language', psql(`select locale from profiles where id='${U}'`) === 'pt', psql(`select locale from profiles where id='${U}'`));
  check('the challenges that were started are in Portuguese', !CORE.test(psql(`select string_agg(c.title || ' ' || c.description, ' ') from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.user_id='${U}'`)), psql(`select string_agg(c.title, ' | ') from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.user_id='${U}'`));
  psql(`update profiles set display_name='Tiago' where id='${U}'`);

  // ───────────── every member screen
  const uc = psql(`select id from user_challenges where user_id='${U}' and status='active' order by created_at limit 1`);
  psql(`insert into dreams (user_id, title, description) values ('${U}', 'Abrir um pequeno estúdio', 'Um espaço meu para trabalhar.')`);
  const dream = psql(`select id from dreams where user_id='${U}' limit 1`);
  psql(`insert into progress_logs (user_challenge_id, user_id, amount, note) values ('${uc}', '${U}', 1, 'Primeiro passo dado.')`);
  const routes = ['/dashboard', '/challenges', '/challenges?tab=library', '/challenges?tab=drafts', '/challenges/new', '/challenges/suggest', '/challenges/' + uc, '/dreams', '/dreams/new', '/dreams/' + dream,
    '/coach', '/coach?tab=reports', '/squad', '/community', '/community?tab=leaderboard', '/journey', '/journey/body', '/journey/wealth', '/profile', '/profile/integrations', '/notifications'];
  for (const path of routes) {
    await p.goto(B + path); await p.waitForLoadState('networkidle'); await p.waitForTimeout(300);
    left = await leftovers(p);
    check(`${path}: nothing left in English`, left.length === 0, left.join(' ¦ '));
  }
  await p.goto(B + '/dashboard'); await p.waitForSelector('[data-today]');
  check('navigation is Portuguese', /Centro de Missão/.test(await p.locator('nav[aria-label]').first().innerText()) && /Desafios/.test(await p.locator('nav').first().innerText()));
  await p.screenshot({ path: OUT + '21-dashboard.png', fullPage: true });
  await p.goto(B + '/journey'); await p.waitForSelector('h1');
  const journey = await p.locator('main').innerText();
  check('pillars, levels and badges are Portuguese', /Financeiro/.test(journey) && /Estilo de Vida e Liberdade/.test(journey) && /Explorador/.test(journey) && !/First Step|Momentum|Unbroken/.test(journey), journey.slice(0, 200));
  await p.screenshot({ path: OUT + '21-journey.png', fullPage: true });
  await p.goto(B + '/journey/body'); await p.waitForSelector('h1');
  check('the skill tree is Portuguese', !/Daily Mover|Mindful Eater|Sleep Keeper/.test(await p.locator('main').innerText()));

  // squad: create one, then walk its tabs
  await p.goto(B + '/squad'); await p.waitForSelector('#squad-name');
  await p.fill('#squad-name', 'Equipa Lisboa'); await p.locator('form:has(#squad-name) button[type=submit], button:near(#squad-name)').first().click();
  await p.waitForSelector('h1:has-text("Equipa Lisboa")');
  for (const tab of ['feed', 'chat', 'missions', 'duels', 'leaderboard', 'partner', 'members']) {
    await p.goto(B + '/squad?tab=' + tab); await p.waitForLoadState('networkidle'); await p.waitForTimeout(300);
    left = await leftovers(p);
    check(`/squad?tab=${tab}: nothing left in English`, left.length === 0, left.join(' ¦ '));
  }
  await p.screenshot({ path: OUT + '21-squad.png', fullPage: true });

  // ───────────── dates and numbers
  await p.goto(B + '/challenges/' + uc); await p.waitForSelector('h1');
  const detail = await p.locator('main').innerText();
  check('dates are written the Portuguese way', /\d{1,2} (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\.? \d{4}/i.test(detail) && !/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{4}/.test(detail), detail.slice(0, 300));

  // ───────────── a rule from the database is explained in Portuguese
  await p.goto(B + '/profile'); await p.waitForSelector('h1');
  const tok = (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
  const setLoc = async (loc) => (await fetch(`${API}/rest/v1/rpc/set_locale`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_locale: loc }) })).status;
  check('an unknown language is refused', (await setLoc('xx')) >= 400 && psql(`select locale from profiles where id='${U}'`) === 'pt');
  check('nobody signed out can set a language', (await fetch(`${API}/rest/v1/rpc/set_locale`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_locale: 'pt' }) })).status >= 400);
  check('the list of recipients’ languages is closed to members', (await fetch(`${API}/rest/v1/rpc/notification_locales`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_ids: [] }) })).status >= 400);

  // ───────────── notifications written by the database are shown in Portuguese
  psql(`select public.notify('${U}', 'deadline', 'Due tomorrow: Correr 5 km', 'Log your progress and add your proof before the deadline.', '/challenges/${uc}', 'pt-test-1');
        select public.notify('${U}', 'partner', 'Marta missed yesterday’s check-in', 'A short message from you can make the difference.', '/squad?tab=partner', 'pt-test-2');
        select public.notify('${U}', 'achievement', 'Badge earned: First Step', 'Verified your first challenge.', '/journey#achievements', 'pt-test-3');
        select public.notify('${U}', 'announcement', 'Manutenção no sábado', 'A ASCEND estará indisponível durante uma hora.', '/dashboard', 'pt-test-4');`);
  await p.goto(B + '/notifications'); await p.waitForLoadState('networkidle');
  const notes = await p.locator('main').innerText();
  check('a deadline reminder is Portuguese, keeping the challenge’s own title', /Termina amanhã: Correr 5 km/.test(notes) && /Regista o teu progresso/.test(notes), notes.slice(0, 300));
  check('a sentence with a name keeps the name', /Marta não fez o check-in de ontem/.test(notes));
  check('a badge notification names the badge in Portuguese', /Emblema conquistado: /.test(notes) && !/First Step/.test(notes));
  check('an announcement someone wrote is left exactly as written', /Manutenção no sábado/.test(notes) && /A ASCEND estará indisponível durante uma hora\./.test(notes));
  left = await leftovers(p);
  check('/notifications with items: nothing left in English', left.length === 0, left.join(' ¦ '));
  await p.screenshot({ path: OUT + '21-notifications.png', fullPage: true });

  // ───────────── switching in Profile changes the app and the account
  await p.goto(B + '/profile'); await p.waitForSelector('[data-language-switch]');
  await p.locator('[data-language-switch] button:has-text("English")').first().click();
  await p.waitForFunction(() => document.documentElement.lang === 'en');
  await p.waitForFunction(() => /Profile & Settings/.test(document.body.innerText));
  check('switching in Profile turns the app English', true);
  await p.waitForTimeout(500);
  check('and the account follows', psql(`select locale from profiles where id='${U}'`) === 'en');
  await p.goto(B + '/notifications'); await p.waitForLoadState('networkidle');
  check('in English the same notifications read as before', /Due tomorrow: Correr 5 km/.test(await p.locator('main').innerText()) && /Badge earned: First Step/.test(await p.locator('main').innerText()));
  await p.goto(B + '/profile'); await p.waitForSelector('[data-language-switch]');
  await p.locator('[data-language-switch] button:has-text("Português")').first().click();
  await p.waitForFunction(() => document.documentElement.lang === 'pt-PT');
  await p.waitForTimeout(500);
  check('switching back is saved too', psql(`select locale from profiles where id='${U}'`) === 'pt');

  // ───────────── the admin area stays English, by decision
  psql(`insert into platform_admins (user_id) values ('${U}')`);
  await p.goto(B + '/admin'); await p.waitForSelector('nav[aria-label="Admin sections"]');
  check('the admin area stays in English', /Overview/.test(await p.locator('main, body').first().innerText()));
  psql(`delete from platform_admins where user_id='${U}'`);

  // ───────────── phone
  const ph = await handler(await (await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-PT', storageState: await ctx.storageState() })).newPage());
  for (const path of ['/dashboard', '/challenges', '/journey', '/squad', '/profile']) {
    await ph.goto(B + path); await ph.waitForLoadState('networkidle');
    const over = await ph.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`phone ${path}: Portuguese text does not push the page sideways`, over <= 0, over);
  }
  await ph.goto(B + '/dashboard'); await ph.waitForLoadState('networkidle');
  await ph.screenshot({ path: OUT + '21-dashboard-phone.png', fullPage: true });
  const nav = await ph.locator('nav').last().innerText();
  check('the phone tab bar is Portuguese', /Início|Desafios/.test(nav), nav.replace(/\n/g, ' '));

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
