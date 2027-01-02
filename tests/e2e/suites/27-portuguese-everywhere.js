// Portuguese everywhere: one member with a full account (library challenges in every state, a dream,
// a squad, a duel, a season, notifications, a coach conversation, a book, premium) walks every
// member-facing screen, tab, dialog and state, and nothing on any of them may be left in English.
// Suite 21 covers the language switch and a handful of pages; this one goes where the data is.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, SERVICE = process.env.E2E_SERVICE_KEY, OUT = process.env.E2E_OUT + '/';
const ROOT = path.resolve(__dirname, '../../..');
const run = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
// A statement that fails says why, in one line.
const psql = (sql) => { try { return run(sql); } catch (e) { throw new Error('psql: ' + (String(e.stderr || e.message).split('\n').find((l) => /ERROR/.test(l)) || first(e)) + ' in: ' + sql.trim().slice(0, 90)); } };
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' ? ' :: ' + String(x).slice(0, 1500) : '')); if (!c) fails++; };
const stamp = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const first = (e) => String((e && e.message) || e).split('\n')[0];
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, p, body) => { const r = await fetch(`${API}/rest/v1/${p}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, text: await r.text() }; };
const rpc = (tok, fn, args) => rest(tok, 'POST', 'rpc/' + fn, args);
// A call that has to work for the data to be what the screens need: a refusal is a failed check, with the reason.
const must = async (what, call) => { const r = await call; if (r.status >= 300) check(`data: ${what}`, false, `${r.status} ${r.text}`); return r; };
const q = (s) => String(s).replace(/'/g, "''");

// ───────────────────────────── the detector ─────────────────────────────
// Words that are English and are not Portuguese words. One of them in a text on a Portuguese screen is a leftover.
// Words spelled the same in both languages (a, as, no, do, me, se, for, use, come, data, base, total, final, set, mar, chat, link, email, premium…) are left out.
const WORDS = `xp the your yours you with this that these those are have has had will what when where and their they them were was been which there every each yet
 to of in on is it its not by from or at an be can cannot more all new old day days week weeks weekly month months monthly year years hour hours minute minutes page pages
 book books step steps my we our his her if but so up about into over after before here how why who any one two three four five ten first last next back
 get got go goes make made take see keep start started add added save saved try need needs want time times today tomorrow yesterday now never always only just also than then too very
 most other another same own still again between through without until while because would could should must may might let lets like show hide open close read write
 log logged logs left right done finish finished complete completed active paused draft drafts failed abandoned due deadline progress target unit units
 challenge challenges dream dreams mission missions milestone milestones roadmap squad squads team teams member members partner mate mates duel duels leaderboard
 level levels badge badges streak streaks proof proofs pillar pillars skill skills points point earned earn unlock unlocked locked reward rewards
 body mind wealth spirit heart freedom physical financial lifestyle spiritual emotional mental
 reflection photo screenshot document summary summaries quiz question questions answer answers
 workout workouts session sessions entries entry nights night conversations conversation interviews talk plan plans piece pieces published customer paying initiative launched shipped thing taught mentoring balanced acts service
 notification notifications setting settings profile account password sign signed delete deleted removed edit cancel close submit send sent upload uploaded download share shared copy copied
 search loading error wrong something nothing anything everything someone anyone everyone people person friend friends follow following followers
 library shelf reader chapter chapters author title description
 welcome hello thanks thank please sorry yes ok okay
 does did doing don't doesn't can't won't isn't aren't didn't it's you're you've you'll that's there's let's i'm i've
 free paid payment payments receipt receipts price
 report reports pattern patterns insight insights
 season seasons community comment comments reply respect
 great good better best small smaller big bigger easy hard medium low high
 daily life long-term quarter quarterly annual
 pending approved rejected verified verify verification review reviewed
 work rest break breaks quiet rhythm`.split(/\s+/).filter(Boolean);
// Short labels: a text that is exactly one of these is a leftover whatever its words.
const LABELS = ['Save', 'Cancel', 'Edit', 'Delete', 'Remove', 'Back', 'Continue', 'Close', 'Done', 'Add', 'Next', 'Start', 'Join', 'Leave', 'Share', 'Post', 'Send', 'Copy', 'Copied', 'Settings',
  'Profile', 'Search', 'Loading…', 'Yes', 'Private', 'Public', 'Active', 'Completed', 'Draft', 'Drafts', 'Library', 'Members', 'Missions', 'Duels', 'Leaderboard', 'Partner', 'Today', 'Verified',
  'Locked', 'Challenges', 'Dreams', 'Squad', 'Community', 'Notifications', 'Level', 'Streak', 'Proof', 'Badges', 'Title', 'Description', 'Target', 'Unit', 'Difficulty', 'Deadline', 'Reports',
  'Weekly', 'Monthly', 'Daily', 'Home', 'Skills', 'Pillars', 'Levels', 'Achievements', 'Timeline', 'History', 'Balance', 'Analytics', 'Sign out', 'Sign in', 'Language', 'Report', 'Comment',
  'Follow', 'Following', 'Unfollow', 'Block', 'Accept', 'Decline', 'Submit', 'Update', 'Upload', 'Download', 'Install', 'Connect', 'Disconnect', 'Connected', 'Pause', 'Resume', 'Archive', 'Restore',
  'People', 'Patterns', 'Journey', 'Premium member', 'Note', 'Notes', 'Amount', 'Date', 'Link', 'File', 'Photo', 'Document', 'Screenshot', 'Quiz', 'Easy', 'Hard', 'Medium', 'Self', 'Peer',
  'Type', 'Reward', 'Status', 'Name', 'Email', 'Password', 'Username', 'Bio', 'Theme', 'Light', 'Dark', 'System', 'Admin', 'Member', 'Owner', 'Invite', 'Message', 'Reply', 'Respect', 'More', 'Less',
  'Menu', 'Help', 'Contact', 'Privacy', 'Terms', 'Open', 'Read', 'Finished', 'Pending', 'Approved', 'Rejected', 'Free', 'Plan', 'Plans', 'Price', 'Total', 'Retry', 'Refresh', 'Skip', 'Optional'].filter((l) => !['Premium member', 'Total', 'Email', 'Link', 'Quiz', 'Menu', 'Bio', 'Status'].includes(l));
// Proper names that stay as they are, wherever they appear.
const NAMES = ['ASCEND AI', 'Already read', 'Settings → Privacy', 'Open Library', 'Project Gutenberg', 'Internet Archive', 'Standard Ebooks', 'App Store', 'Google Play', 'Mission Control'];
// The books the built-in coach recommends are published titles: they keep their names.
{
  const source = fs.readFileSync(path.join(ROOT, 'src/lib/ai/coach.ts'), 'utf8');
  const books = source.slice(source.indexOf('const BOOKS'), source.indexOf('};', source.indexOf('const BOOKS')));
  for (const m of books.matchAll(/"([^"]+?) \(/g)) NAMES.push(m[1]);
}
// Brazilian forms: this site is written in European Portuguese, informal "tu".
const BRAZIL = /(?<![\p{L}-])(você|equipe|equipes|usuário|usuários|senha|senhas|arquivo|arquivos|tela|telas|celular|aplicativo|cadastr\p{L}+|deletar|salvar|salvo|salva|baixar|planej\p{L}+|esporte|esportes|contato|contatos|seção|registro|registros|registrar|registrado|registrada|ônibus|gênero|econômic\p{L}+|acadêmic\p{L}+|gerenciar|compartilh\p{L}+|acessar|curtir|(?:estou|estás|está|estamos|estão|estava|estavas)\s+\p{L}{2,}(?:ando|endo|indo))(?![\p{L}-])/iu;
const NOT_GERUND = /\b(quando|segundo|mundo|fundo|lindo|linda|vindo|bem-vindo|bem-vinda|comando|contendo|sendo|tendo)\b/i;

// The dictionary, and the English text the database was seeded with: a text that is exactly an English
// sentence the app has a translation for was shown without it.
function dictionary() {
  const ts = require('typescript');
  const dir = path.join(ROOT, 'src/lib/i18n/pt');
  const all = {};
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.ts') && f !== 'index.ts')) {
    const js = ts.transpileModule(fs.readFileSync(path.join(dir, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const mod = { exports: {} };
    new Function('module', 'exports', 'require', js)(mod, mod.exports, () => ({}));
    Object.assign(all, mod.exports.default || mod.exports.legacy || {});
  }
  return all;
}
const DICT = dictionary();
const KNOWN = Object.keys(DICT).filter((k) => DICT[k] !== k && !/[{<]/.test(k) && k.trim().length > 2);
const SEEDED = () => psql(`select distinct s from (
    select title as s from challenges where is_template and author_id is null union select description from challenges where is_template and author_id is null union select unit from challenges where is_template and author_id is null
    union select name from badges where id not like 'season_%' union select description from badges where id not like 'season_%' union select title from levels union select name from skills union select description from skills) x where length(s) > 2`)
  .split('\n').map((s) => s.trim()).filter((s) => s.length > 2 && DICT[s] !== s);

let seeded = [];
const DETECT = { words: WORDS, labels: LABELS, names: NAMES, known: KNOWN, brazil: BRAZIL.source, notGerund: NOT_GERUND.source };
/** English left on the page: text, form hints and labels read aloud, the tab title and the description. */
async function leftovers(pg, scope = 'body') {
  return pg.evaluate(({ scope, d, seeded }) => {
    const words = new Set(d.words), labels = new Set(d.labels), known = new Set(d.known), exact = new Set(seeded);
    const long = seeded.filter((s) => s.length >= 16);
    const brazil = new RegExp(d.brazil, 'iu'), notGerund = new RegExp(d.notGerund, 'i');
    const judge = (raw) => {
      const text = raw.replace(/\s+/g, ' ').trim();
      if (text.length < 2) return null;
      if (labels.has(text) || known.has(text) || exact.has(text)) return text;
      if (long.some((s) => text.includes(s))) return text;
      let rest = text.replace(/\b[\w.-]+\.(?:org|com|pt|net|app|example)(?:\/\S*)?/g, ' ');
      for (const name of d.names) rest = rest.split(name).join(' ');
      rest = rest.replace(/\bASC-[0-9A-F]{6}\b/g, ' '); // a payment reference is random letters and digits, not words
      const found = new Set();
      for (const token of rest.toLowerCase().match(/[a-zà-ÿ]+(?:[-'’][a-zà-ÿ]+)*/g) || []) {
        if (token === 'to' && /[ãõçáéíóúâêôà]/i.test(text)) continue; // "sem que to peçam": te + o
        if (words.has(token.replace(/’/g, "'"))) found.add(token);
        else if (token.includes('-') && !/^(check-ins?|e-mail|pop-up|bem-vind[oa]s?)$/.test(token) && !/-(te|me|se|o|a|os|as|lo|la|los|las|lhe|lhes|nos|vos|no|na|nos|nas|á|ás|ei|ia|emos|ão)$/.test(token)) for (const part of token.split('-')) if (words.has(part)) found.add(part);
      }
      if (found.size) return text;
      const br = brazil.exec(text);
      if (br && !notGerund.test(br[0])) return `(pt-BR "${br[0]}") ${text}`;
      return null;
    };
    const root = document.querySelector(scope) || document.body;
    const out = [];
    // data-keep-language marks what stays as it was written (a book's title, its text); with the value "label" only the element's own label is exempt, not what is inside it.
    const kept = '[data-user-content],[data-keep-language]:not([data-keep-language="label"])';
    const skip = 'script,style,noscript,template,code,pre,textarea,nextjs-portal,next-route-announcer,' + kept;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest(skip)) continue;
      const hit = judge(n.textContent);
      if (hit) out.push(hit.slice(0, 160));
    }
    const attrs = ['placeholder', 'aria-label', 'title', 'alt', 'aria-description', 'aria-valuetext', 'aria-roledescription', 'label', 'data-tooltip'];
    for (const el of root.querySelectorAll(attrs.map((a) => `[${a}]`).join(',') + ',input[type=submit],input[type=button]')) {
      if (el.hasAttribute('data-keep-language') || el.closest(kept + ',nextjs-portal')) continue;
      for (const a of attrs) { const v = el.getAttribute(a); const hit = v && judge(v); if (hit) out.push(`[${a}] ${hit.slice(0, 140)}`); }
      if (el.tagName === 'INPUT' && /submit|button/.test(el.type)) { const hit = judge(el.value); if (hit) out.push(`[value] ${hit}`); }
    }
    // A form filled in by the app (a library challenge being edited) is read too; what a person typed is theirs.
    for (const el of root.querySelectorAll('input:not([type=hidden]):not([type=password]):not([type=email]), textarea')) {
      const v = (el.value || '').replace(/\s+/g, ' ').trim();
      if (v && !el.closest(kept) && (exact.has(v) || known.has(v) || long.some((s) => v.includes(s)))) out.push(`[value of ${el.id || el.name || el.tagName.toLowerCase()}] ${v.slice(0, 140)}`);
    }
    if (scope === 'body') {
      const title = judge(document.title); if (title) out.push(`<title> ${title}`);
      for (const m of document.querySelectorAll('meta[name=description],meta[property="og:title"],meta[property="og:description"],meta[name="twitter:title"],meta[name="twitter:description"],meta[name="apple-mobile-web-app-title"]')) {
        const hit = judge(m.getAttribute('content') || ''); if (hit) out.push(`<meta ${m.getAttribute('name') || m.getAttribute('property')}> ${hit.slice(0, 140)}`);
      }
    }
    return [...new Set(out)];
  }, { scope, d: DETECT, seeded });
}

// Every screen and state that was looked at, with what was found on it.
const seen = [];
async function scan(pg, name, scope = 'body') {
  let hits;
  try { hits = await leftovers(pg, scope); } catch (e) { hits = ['COULD NOT READ THE PAGE: ' + first(e)]; }
  seen.push({ name, hits });
  return hits;
}
const settle = async (pg, ms = 350) => { await pg.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => undefined); await pg.waitForTimeout(ms); };
async function visit(pg, route, name = route) {
  const resp = await pg.goto(B + route, { waitUntil: 'domcontentloaded' });
  await settle(pg);
  // Folded panels hide their wording from a reader of the screen, so they are opened first.
  if (await pg.evaluate(() => { const shut = [...document.querySelectorAll('main details:not([open])')]; shut.forEach((d) => { d.open = true; }); return shut.length; }).catch(() => 0)) await sleep(250);
  const hits = await scan(pg, name);
  return { resp, hits };
}
// One part of the walk. If a step in it throws, that is one failed check and the next part still runs.
const part = async (name, fn) => { try { await fn(); } catch (e) { check(name + ': every step ran', false, String((e && e.message) || e).split('\n').slice(0, 4).join(' / ')); } };
const click = async (loc, ms = 500) => { await loc.first().click({ timeout: 8000 }); await sleep(ms); };

// Presses every button, tab and disclosure on a screen, one at a time, and reads the screen after each:
// menus, inline forms, confirmations and messages that only show once something is pressed.
// A label is pressed once per screen; `never` holds back what would leave the account or the language.
const NEVER = /^(English|EN|PT|Português)$|Next\.js|Terminar sessão|Sair da conta|Eliminar a minha conta para sempre|Sim, elimin|Instalar/i;
async function pressEverything(pg, route, name, { scope = 'main', never = NEVER, limit = 45 } = {}) {
  await pg.goto(B + route, { waitUntil: 'domcontentloaded' }); await settle(pg);
  const done = new Set();
  let pressed = 0;
  for (let round = 0; round < limit; round++) {
    const buttons = pg.locator(`${scope} button:not([disabled]):not([type=submit]), ${scope} summary, ${scope} [role=tab], ${scope} [role=switch]`);
    const labels = await buttons.evaluateAll((els) => els.map((e) => ((e.innerText || '').replace(/\s+/g, ' ').trim() || e.getAttribute('aria-label') || e.getAttribute('title') || '').slice(0, 60)));
    const i = labels.findIndex((l, n) => l && !done.has(l) && !never.test(l) && n < 400);
    if (i < 0) break;
    done.add(labels[i]);
    const b = buttons.nth(i);
    if (!(await b.isVisible().catch(() => false))) continue;
    const before = pg.url();
    await b.click({ timeout: 3000 }).catch(() => undefined);
    await sleep(450);
    pressed++;
    if (pg.url() !== before) { await pg.goto(B + route, { waitUntil: 'domcontentloaded' }); await settle(pg); continue; }
    await scan(pg, `${name}: after pressing “${labels[i]}”`);
  }
  return pressed;
}
/** Texts that are not on a page (the words of a browser prompt, a response to a request) read by the same detector. */
async function judgeTexts(browser, texts) {
  const blank = await browser.newPage();
  await blank.setContent('<body>' + texts.map((t) => `<p>${String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('') + '</body>');
  const hits = await leftovers(blank, 'p');
  const all = [];
  for (const el of await blank.locator('p').all()) void el;
  const found = await blank.evaluate(() => [...document.querySelectorAll('p')].map((e) => e.textContent));
  await blank.close();
  void all; void found;
  return hits;
}

(async () => {
  const browser = await chromium.launch();
  const day = (n) => psql(`select (current_date + ${n})::text`);
  seeded = SEEDED();
  check('the detector knows the dictionary and the seeded text', KNOWN.length > 1500 && seeded.length > 80, `${KNOWN.length} sentences, ${seeded.length} seeded texts`);

  // ───────────────────────────── people ─────────────────────────────
  const signUp = async (name, extra = {}) => {
    const context = await browser.newContext({ locale: 'pt-PT', viewport: { width: 1280, height: 900 }, ...extra });
    const page = await context.newPage();
    page.on('dialog', (d) => d.accept().catch(() => undefined));
    const email = `pt27_${name.toLowerCase()}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding', { timeout: 60000 });
    const id = psql(`select id from auth.users where email='${email}'`);
    return { context, page, email, id, name };
  };
  const finishOnboarding = async (who) => {
    psql(`update profiles set onboarding_completed_at = now(), display_name='${who.name}', locale='pt' where id='${who.id}'`);
    who.username = psql(`select username from profiles where id='${who.id}'`);
    who.tok = await token(who.email);
  };

  // ───────────────────────────── signed out ─────────────────────────────
  const out = await (await browser.newContext({ locale: 'pt-PT', viewport: { width: 1280, height: 900 } })).newPage();
  const outErrors = []; out.on('pageerror', (e) => outErrors.push(e.message));
  await part('signed-out pages', async () => {
    for (const route of ['/', '/login', '/signup', '/privacy', '/terms', '/contact', '/offline.html', '/login?error=auth', '/login?next=%2Fdashboard']) await visit(out, route);
    await visit(out, '/this-page-does-not-exist', 'a page that does not exist, signed out');
    // forms that refuse what was typed
    await out.goto(B + '/login'); await out.fill('#email', 'ninguem@example.com'); await out.fill('#password', 'errada-errada-1'); await out.click('button[type=submit]'); await settle(out, 1200);
    await scan(out, '/login: wrong password');
    await out.goto(B + '/signup'); await out.fill('#email', 'curta@example.com'); await out.fill('#password', 'abc'); await out.evaluate(() => document.querySelector('form').setAttribute('novalidate', '')); await out.click('button[type=submit]'); await settle(out, 1200);
    await scan(out, '/signup: password too short');
    for (const text of ['Esqueci', 'Esqueceste', 'palavra-passe?']) {
      const link = out.locator(`a:has-text("${text}"), button:has-text("${text}")`);
      await out.goto(B + '/login');
      if (await link.count()) { await click(link, 800); await scan(out, '/login: forgotten password'); const send = out.locator('button[type=submit]'); if (await send.count()) { await out.fill('#email', 'ninguem@example.com').catch(() => undefined); await click(send, 1200); await scan(out, '/login: reset link sent'); } break; }
    }
    const manifest = await (await fetch(B + '/manifest.webmanifest', { headers: { 'Accept-Language': 'pt-PT' } })).json();
    const words = new Set(WORDS);
    const english = [manifest.name, manifest.short_name, manifest.description, ...(manifest.shortcuts || []).flatMap((s) => [s.name, s.description])].filter((v) => v && (LABELS.includes(v) || (v.toLowerCase().match(/[a-zà-ÿ]+/g) || []).some((w) => words.has(w)) && !NAMES.some((n) => v === n)));
    check('the installed app’s name and description are Portuguese', english.length === 0, english.join(' ¦ '));
    const phone = await (await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-PT' })).newPage();
    for (const route of ['/', '/login', '/signup', '/contact']) await visit(phone, route, `phone ${route}`);
    const menu = phone.locator('header button[aria-expanded], header button[aria-haspopup]');
    await phone.goto(B + '/'); if (await menu.count()) { await click(menu); await scan(phone, 'phone /: menu open'); }
    await phone.context().close();
  });

  // ───────────────────────────── a member, in Portuguese ─────────────────────────────
  const tiago = await signUp('Tiago');
  const p = tiago.page, U = tiago.id;
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  // A celebration can open over any screen: it is read, then closed, wherever it appears.
  let celebrations = 0;
  await p.addLocatorHandler(p.locator('dialog[open] button:has-text("Continuar a subir")'), async (button) => { await scan(p, `a celebration (${++celebrations})`, 'dialog[open]'); await p.screenshot({ path: OUT + `27-celebration-${celebrations}.png` }).catch(() => undefined); await button.click(); });
  // The celebration dialogs are part of what is read: each is read once, then closed.
  const celebrate = async (name) => { const d = p.locator('dialog[open]'); if (await d.count()) { await scan(p, name, 'dialog[open]'); await d.locator('button').last().click().catch(() => undefined); await sleep(400); return true; } return false; };

  await part('onboarding', async () => {
    await p.waitForSelector('[data-onboarding-intro]');
    await scan(p, '/onboarding: welcome');
    await p.locator('[data-onboarding-intro] button').last().click();
    await p.waitForSelector('button[aria-pressed]');
    await scan(p, '/onboarding: question 1 of 9');
    await p.locator('button[aria-pressed]').first().click(); await p.locator('button[aria-pressed]').nth(2).click();
    const idea = await p.inputValue('textarea');
    check('a tapped idea goes into the answer in Portuguese', idea.length > 4 && !/Start my own business|Travel more/.test(idea), idea);
    await p.click('button[type=submit]'); await sleep(800);
    await p.waitForSelector('#rating_body'); await scan(p, '/onboarding: question 2 of 9');
    await p.click('button[type=submit]'); await p.waitForSelector('#hours'); await scan(p, '/onboarding: question 3 of 9');
    await p.click('button[type=submit]');
    await p.waitForSelector('[data-more-questions]', { timeout: 90000 });
    await scan(p, '/onboarding: the draft plan');
    await p.screenshot({ path: OUT + '27-plan.png', fullPage: true });
    // the six optional questions, each read, one answered by tapping an idea
    await p.click('[data-more-questions] button');
    await p.waitForSelector('[data-optional]');
    for (let n = 4; n <= 9; n++) {
      await p.waitForFunction((n) => new RegExp(`0${n} / 09`).test(document.querySelector('[data-step-count]')?.textContent || ''), n, { timeout: 15000 });
      await scan(p, `/onboarding: question ${n} of 9`);
      const ideas = p.locator('button[aria-pressed]');
      if (await ideas.count()) await ideas.first().click();
      else if (n === 4) await p.locator('textarea').first().fill('Sou pai, trabalho em logística e gosto de correr.');
      await p.click('button[type=submit]'); await sleep(900);
    }
    await p.waitForSelector('[data-more-questions]', { timeout: 90000 });
    await scan(p, '/onboarding: the plan drafted again with every answer');
    // a challenge of the plan opened for editing, and "edit my answers"
    const editOne = p.locator('ul.space-y-3 > li button').first();
    if (await editOne.count()) { await editOne.click(); await sleep(400); await scan(p, '/onboarding: a challenge of the plan being edited'); await p.locator('ul.space-y-3 > li:has(select) button').last().click(); await sleep(300); }
    await p.locator('main button.h-12, main button').filter({ hasText: /ascensão|Adicionar estes/ }).last().click();
    await p.waitForURL('**/dashboard**', { timeout: 40000 });
    await settle(p, 800);
    await scan(p, '/dashboard: first visit after onboarding');
    await celebrate('/dashboard: welcome dialog');
  });
  await finishOnboarding(tiago);
  const tok = tiago.tok;
  psql(`update profiles set bio='Corredor de fim de semana, pai de dois.', mission_statement = coalesce(nullif(mission_statement, ''), 'Viver com saúde, aprender todos os dias e deixar a minha família em segurança.') where id='${U}';
        update pillar_scores set score = 34 where user_id='${U}';`);

  // A second member with nothing: the empty states.
  const nova = await signUp('Nova');
  await finishOnboarding(nova);
  await part('empty states', async () => {
    const n = nova.page;
    for (const route of ['/dashboard', '/challenges', '/challenges?tab=drafts', '/challenges?tab=history', '/challenges?tab=library', '/dreams', '/coach', '/coach?tab=reports', '/coach?tab=patterns', '/squad', '/community', '/community?tab=people',
      '/community?tab=leaderboard', '/journey', '/journey/body', '/recap', '/notifications', '/library', '/challenges?tab=programmes', '/programmes/know_your_money', '/money', `/money/report/${new Date().toISOString().slice(0, 7)}`, '/premium', '/profile', '/profile/integrations', '/profile/translate']) await visit(n, route, `empty ${route}`);
    await n.goto(B + '/squad'); await settle(n);
    const join = n.locator('form').filter({ has: n.locator('input[name=code], #invite-code, #squad-code') });
    if (await join.count()) { await join.locator('input').first().fill('nao-existe'); await join.locator('button[type=submit]').click(); await settle(n, 900); await scan(n, 'empty /squad: a code that does not exist'); }
    await visit(n, '/squad/join/nao-existe-000', 'empty /squad/join: a code that does not exist');
    await visit(n, '/community/u/ninguem-aqui', 'a member who does not exist');
    await visit(n, '/challenges/00000000-0000-4000-8000-000000000000', 'a challenge that does not exist (the 404 page, signed in)');
  });

  // ───────────────────────────── the data ─────────────────────────────
  const marta = await signUp('Marta'), rui = await signUp('Rui');
  await finishOnboarding(marta); await finishOnboarding(rui);
  const tpl = (title) => psql(`select id from challenges where is_template and author_id is null and title='${q(title)}'`);
  const startFromLibrary = async (who, title, daysAgo = 2) => {
    const r = await must(`start “${title}” from the library`, rpc(who.tok, 'use_template', { p_template: tpl(title) }));
    const id = JSON.parse(r.text);
    psql(`update user_challenges uc set status='active', start_date=current_date - ${daysAgo}, deadline=current_date - ${daysAgo} + c.duration_days from challenges c where c.id = uc.challenge_id and uc.id='${id}'`);
    return id;
  };
  const log = (who, id, amount, note, ago = 0) => psql(`insert into progress_logs (user_challenge_id, user_id, amount, note, logged_on) values ('${id}', '${who.id}', ${amount}, ${note ? `'${q(note)}'` : 'null'}, current_date - ${ago})`);
  const C = {};
  await part('data: challenges', async () => {
    // from the library, across pillars and kinds of proof
    C.book = await startFromLibrary(tiago, 'Read one book this month');                       // book summary, quiz
    C.steps = await startFromLibrary(tiago, 'Walk 8,000 steps daily for 30 days', 6);          // screenshot
    C.workout = await startFromLibrary(tiago, 'Work out 4 times a week for 6 weeks', 9);       // photo
    C.budget = await startFromLibrary(tiago, 'Follow a budget for 30 days', 4);                // reflection
    C.customers = await startFromLibrary(tiago, 'Validate a business idea with 10 potential customers', 3); // document
    C.project = await startFromLibrary(tiago, 'Ship a personal project in 30 days', 3);        // link
    C.sleep = await startFromLibrary(tiago, 'Keep a consistent sleep schedule for 21 days', 5); // self-verified
    C.gratitude = await startFromLibrary(tiago, 'Write 3 things you are grateful for, 30 days', 31); // self-verified, will be completed
    C.journal = await startFromLibrary(tiago, 'Journal for 14 days', 20);                      // overdue
    C.talk = await startFromLibrary(tiago, 'Give a 5-minute talk to a real audience', 3);       // will be marked as not finished
    C.service = await startFromLibrary(tiago, 'Serve someone else four times this month', 2);   // will be paused
    C.draft = JSON.parse((await must('a draft from the library', rpc(tok, 'use_template', { p_template: tpl('Practise a new language for 30 days') }))).text);
    for (const [id, amount, note, ago] of [[C.book, 0, null, 0], [C.steps, 1, 'Caminhada à beira-rio.', 3], [C.steps, 1, 'Fui a pé para o trabalho.', 1], [C.workout, 1, 'Treino de força.', 5], [C.workout, 2, null, 2],
      [C.budget, 1, 'Dentro do orçamento.', 1], [C.customers, 3, 'Três entrevistas feitas.', 1], [C.sleep, 4, null, 1], [C.journal, 6, 'Escrevi de manhã.', 12], [C.talk, 0, null, 0], [C.service, 1, 'Ajudei um vizinho na mudança.', 1]]) if (amount) log(tiago, id, amount, note, ago);
    // custom ones: one written by the member, one with peer verification
    psql(`insert into challenges (creator_id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level, source)
            values ('${U}', 'Correr 5 km sem parar', 'Três corridas por semana até conseguir.', '{body}', 2, 'weekly', 12, 'corridas', 28, 'photo', 'proof', 'user'),
                   ('${U}', 'Poupar 300 euros', 'Pôr de lado todas as semanas.', '{wealth}', 4, 'monthly', 300, 'euros', 30, 'screenshot', 'peer', 'user'),
                   ('${U}', 'Meditar dez minutos', 'Todas as manhãs, antes do trabalho.', '{spirit}', 3, 'daily', 5, 'sessões', 14, 'reflection', 'peer', 'user'),
                   ('${U}', 'Ligar aos meus pais', 'Uma chamada sem pressa por semana.', '{heart}', 1, 'weekly', 4, 'chamadas', 28, 'reflection', 'self', 'ai');`);
    const own = (title, status = 'active') => psql(`insert into user_challenges (user_id, challenge_id, status, visibility, start_date, deadline, goal_link) select '${U}', id, '${status}', 'squad', ${status === 'draft' ? 'null, null' : 'current_date - 3, current_date - 3 + duration_days'}, 'Quero ter mais energia para os meus filhos.' from challenges where creator_id='${U}' and title='${title}' returning id`).split('\n')[0];
    C.run = own('Correr 5 km sem parar'); C.save = own('Poupar 300 euros'); C.meditate = own('Meditar dez minutos'); C.parents = own('Ligar aos meus pais', 'draft');
    log(tiago, C.run, 5, 'Parque da cidade.', 1); log(tiago, C.save, 300, 'Transferência feita.', 1); log(tiago, C.meditate, 5, null, 1);
    // proof of each kind
    psql(`insert into proofs (user_challenge_id, user_id, kind, body, lessons, link_url) values
            ('${C.budget}', '${U}', 'reflection', 'Percebi que gasto mais ao fim de semana e que preparar as refeições ajuda.', null, null),
            ('${C.project}', '${U}', 'link', 'A primeira versão está publicada.', null, 'https://example.com/o-meu-projeto'),
            ('${C.book}', '${U}', 'book_summary', 'O livro mostra como pequenos hábitos se acumulam ao longo do tempo e porque é que a constância vale mais do que a intensidade.', '{"Começar pequeno","Medir todas as semanas","Não falhar dois dias seguidos"}', null),
            ('${C.save}', '${U}', 'reflection', 'Poupei o que tinha planeado sem cortar no essencial, semana após semana.', null, null),
            ('${C.meditate}', '${U}', 'reflection', 'Dez minutos todas as manhãs durante cinco dias, sempre antes do trabalho.', null, null),
            ('${C.gratitude}', '${U}', 'reflection', 'Trinta noites a escrever três coisas boas que aconteceram em cada dia.', null, null);`);
  });

  await part('data: squad, verification, duel, season, community', async () => {
    await must('create a squad', rpc(tok, 'create_squad', { p_name: 'Equipa Lisboa', p_description: 'Subimos juntos, um passo de cada vez.' }));
    const code = psql(`select invite_code from squads where created_by='${U}'`);
    C.code = code;
    await must('Marta joins', rpc(marta.tok, 'join_squad', { p_code: code })); await must('Rui joins', rpc(rui.tok, 'join_squad', { p_code: code }));
    C.squad = psql(`select id from squads where created_by='${U}'`);
    psql(`update squad_members set joined_at = now() - interval '9 days' where squad_id='${C.squad}'`);
    // one challenge is with the squad, one was sent back, and Marta asks Tiago to verify hers
    await must('ask the squad to verify', rpc(tok, 'request_peer_verification', { p_user_challenge_id: C.save }));
    await must('Marta approves', rpc(marta.tok, 'review_peer_verification', { p_user_challenge_id: C.save, p_approve: true, p_note: null }));
    await must('ask the squad to verify the second', rpc(tok, 'request_peer_verification', { p_user_challenge_id: C.meditate }));
    await must('Rui sends it back', rpc(rui.tok, 'review_peer_verification', { p_user_challenge_id: C.meditate, p_approve: false, p_note: 'Falta dizer em que dias meditaste.' }));
    psql(`insert into challenges (creator_id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level, source)
            values ('${marta.id}', 'Ler vinte páginas por dia', 'Antes de dormir.', '{mind}', 3, 'daily', 2, 'dias', 14, 'reflection', 'peer', 'user');
          insert into user_challenges (user_id, challenge_id, status, visibility, start_date, deadline) select '${marta.id}', id, 'active', 'squad', current_date - 2, current_date + 12 from challenges where creator_id='${marta.id}' and title='Ler vinte páginas por dia';`);
    C.martas = psql(`select id from user_challenges where user_id='${marta.id}'`);
    log(marta, C.martas, 2, 'Dois dias seguidos.', 0);
    psql(`insert into proofs (user_challenge_id, user_id, kind, body) values ('${C.martas}', '${marta.id}', 'reflection', 'Li vinte páginas antes de dormir nos dois dias e dormi melhor.')`);
    await must('Marta asks for verification', rpc(marta.tok, 'request_peer_verification', { p_user_challenge_id: C.martas }));
    // finishing: a self-verified one (badge, XP, a level), one marked as not finished, one paused
    log(tiago, C.gratitude, 30, 'Trinta noites.', 1);
    await must('complete a challenge', rpc(tok, 'complete_challenge', { p_user_challenge_id: C.gratitude }));
    await must('mark one as not finished', rpc(tok, 'fail_challenge', { p_user_challenge_id: C.talk, p_note: 'Não consegui marcar a data.' }));
    await must('pause one', rpc(tok, 'pause_challenge', { p_user_challenge_id: C.service }));
    // squad life
    psql(`insert into posts (squad_id, author_id, kind, body) values ('${C.squad}', '${marta.id}', 'update', 'Boa semana a todos! Quem treina amanhã de manhã?'), ('${C.squad}', '${U}', 'update', 'Eu vou correr às sete.');
          insert into comments (post_id, author_id, body) select id, '${rui.id}', 'Conta comigo.' from posts where author_id='${marta.id}' and kind='update';
          insert into comments (post_id, author_id, body) select id, '${marta.id}', 'Boa, até amanhã!' from posts where author_id='${U}' and kind='update';
          insert into reactions (post_id, user_id) select id, '${U}' from posts where author_id='${marta.id}' and kind='update';
          insert into messages (squad_id, author_id, body) values ('${C.squad}', '${marta.id}', 'Alguém quer rever o meu desafio?'), ('${C.squad}', '${U}', 'Eu vejo hoje à noite.');
          insert into check_ins (user_id, day, note) values ('${U}', current_date, 'Treino feito, dia calmo.'), ('${marta.id}', current_date - 2, 'Dia difícil.');`);
    await must('a squad mission', rest(tok, 'POST', 'squad_missions', { squad_id: C.squad, created_by: U, title: 'Cem quilómetros juntos', description: 'Cada corrida e cada caminhada conta.', pillar: 'body', target_value: 100, unit: 'km', deadline: day(20) }));
    C.mission = psql(`select id from squad_missions where squad_id='${C.squad}'`);
    await must('a contribution', rest(marta.tok, 'POST', 'mission_contributions', { mission_id: C.mission, user_id: marta.id, amount: 12, note: 'Corrida de domingo.' }));
    await must('my contribution', rest(tok, 'POST', 'mission_contributions', { mission_id: C.mission, user_id: U, amount: 8, note: null }));
    // duels: one accepted and running (with the description the database writes), one waiting for an answer, one finished
    const duel = (from, to, title) => must(`duel “${title}”`, rpc(from.tok, 'create_duel', { p_opponent: to.id, p_title: title, p_description: '', p_pillar: 'body', p_target: 5, p_unit: 'treinos', p_days: 14, p_difficulty: 2 }));
    await duel(marta, tiago, 'Cinco treinos em duas semanas');
    await must('accept the duel', rpc(tok, 'respond_duel', { p_duel: psql(`select id from duels where title='Cinco treinos em duas semanas' and squad_id='${C.squad}'`), p_accept: true }));
    C.duelSide = psql(`select opponent_uc from duels where title='Cinco treinos em duas semanas' and squad_id='${C.squad}'`);
    await duel(tiago, rui, 'Sete dias sem açúcar');
    await must('Rui passes', rpc(rui.tok, 'respond_duel', { p_duel: psql(`select id from duels where title='Sete dias sem açúcar' and squad_id='${C.squad}'`), p_accept: false }));
    await duel(rui, tiago, 'Dez mil passos por dia');
    // partner
    await must('ask for a partner', rpc(marta.tok, 'request_partner', { p_user: U }));
    // community: everyone public, posts, comments, follows
    psql(`update profiles set profile_visibility='public' where id in ('${U}', '${marta.id}', '${rui.id}')`);
    for (const who of [tiago, marta, rui]) await must(`${who.name} joins the community`, rpc(who.tok, 'join_community', { p_join: true }));
    await must('a community post', rpc(marta.tok, 'community_post', { p_body: 'Primeira semana de treinos concluída. Devagar se vai ao longe.' }));
    await must('my community post', rpc(tok, 'community_post', { p_body: 'Hoje corri cinco quilómetros pela primeira vez.' }));
    const post = psql(`select id from community_posts where author_id='${U}' order by created_at desc limit 1`);
    await must('a comment', rpc(marta.tok, 'community_comment', { p_post: post, p_body: 'Parabéns, Tiago!' }));
    await must('Marta follows', rpc(marta.tok, 'set_follow', { p_user: U, p_follow: true })); await must('I follow Marta', rpc(tok, 'set_follow', { p_user: marta.id, p_follow: true }));
    await must('a respect', rpc(tok, 'toggle_community_respect', { p_post: psql(`select id from community_posts where author_id='${marta.id}' order by created_at desc limit 1`) }));
    // a template Tiago shares with his squad, and Marta uses it
    await must('share as a template', rpc(tok, 'publish_template', { p_user_challenge_id: C.run }));
    const shared = psql(`select id from challenges where is_template and author_id='${U}'`);
    if (/^[0-9a-f-]{36}$/.test(shared)) await must('Marta uses the template', rpc(marta.tok, 'use_template', { p_template: shared }));
    // a season, written by an admin in Portuguese; joined, with a contribution counted
    psql(`insert into platform_admins (user_id) values ('${rui.id}')`);
    await must('a season', rpc(rui.tok, 'admin_create_season', { p_title: 'Inverno em movimento', p_description: 'Cinquenta desafios verificados por toda a comunidade.', p_pillar: 'body', p_starts_on: day(-3), p_ends_on: day(27), p_target: 50 }));
    psql(`delete from platform_admins where user_id='${rui.id}'`);
    C.season = psql(`select id from seasons order by created_at desc limit 1`);
    await must('join the season', rpc(tok, 'join_season', { p_season: C.season })); await must('Marta joins the season', rpc(marta.tok, 'join_season', { p_season: C.season }));
  });

  await part('data: dream, coach, book, premium, notifications', async () => {
    // a dream, written through the form so the roadmap is the one ASCEND drafts
    await p.goto(B + '/dreams/new'); await settle(p);
    await scan(p, '/dreams/new');
    await p.locator('form button[type=submit]').first().click(); await sleep(700);
    await scan(p, '/dreams/new: left empty');
    await p.fill('#title, input[name=title]', 'Abrir um pequeno estúdio de cerâmica');
    const desc = p.locator('#description, textarea[name=description]'); if (await desc.count()) await desc.first().fill('Um espaço meu para trabalhar e dar aulas ao fim de semana.');
    const cost = p.locator('#estimated_cost, input[name=estimated_cost], #cost'); if (await cost.count()) await cost.first().fill('12000');
    const date = p.locator('#target_date, input[name=target_date]'); if (await date.count()) await date.first().fill(day(400));
    await p.locator('form button[type=submit]').first().click();
    await p.waitForURL(/\/dreams\/[0-9a-f-]{36}/, { timeout: 60000 });
    C.dream = p.url().split('/dreams/')[1].split(/[/?#]/)[0];
    await settle(p, 1500);
    // a coach conversation and both reports, answered by what ASCEND has built in (the AI stand-in has no credit)
    // (asked from the page itself, so the request carries the browser's language as a person's would)
    const ask = (url, data) => p.evaluate(async ({ url, data }) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); return { status: r.status, text: (await r.text()).slice(0, 300) }; }, { url, data });
    const chat = await ask('/api/coach/chat', { conversationId: null, message: 'Em que me devo concentrar esta semana?' });
    check('data: the coach answers', chat.status === 200, `${chat.status} ${chat.text}`);
    for (const kind of ['weekly', 'monthly']) for (const period of ['previous', 'current']) { const r = await ask('/api/coach/report', { kind, period }); if (r.status >= 300) check(`data: ${kind} report (${period})`, false, `${r.status} ${r.text}`); }
    // a book on the shelf
    await must('a book on the shelf', rpc(tok, 'save_reading_position', { p_book: 'gutenberg:1342', p_title: 'Pride and Prejudice', p_author: 'Jane Austen', p_cover: 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg', p_source: 'gutenberg', p_chapter: 1, p_offset: 4, p_percent: 12.3, p_finished: false }));
    // premium: switched on, with plans; one receipt confirmed, one refused
    psql(`insert into premium_plans (name, months, price, currency, active, sort) values ('Mensal', 1, 4.99, 'EUR', true, 1), ('Anual', 12, 49, 'EUR', true, 2);
          update premium_config set enabled = true, instructions = 'Paga por transferência para o IBAN PT50 0000 0000 0000 0000 0000 0 e envia o comprovativo.', whatsapp = '351900000000';`);
    // every kind of notification the database writes that the actions above did not already produce
    psql(`select public.notify('${U}', 'deadline', 'Due today: Read one book this month', 'Log your progress and add your proof before the deadline.', '/challenges/${C.book}', 'pt27-1');
          select public.notify('${U}', 'deadline', 'Due tomorrow: Correr 5 km sem parar', 'Log your progress and add your proof before the deadline.', '/challenges/${C.run}', 'pt27-2');
          select public.notify('${U}', 'deadline', 'Due in 3 days: Walk 8,000 steps daily for 30 days', 'Log your progress and add your proof before the deadline.', '/challenges/${C.steps}', 'pt27-3');
          select public.notify('${U}', 'streak_risk', 'Your 3-week streak is at risk', 'Verify one challenge before Sunday night to keep your XP bonus.', '/challenges', 'pt27-4');
          select public.notify('${U}', 'partner', 'Marta missed yesterday’s check-in', 'A short message from you can make the difference.', '/squad?tab=partner', 'pt27-5');
          select public.notify('${U}', 'partner', 'Marta missed a deadline', 'Ler vinte páginas por dia', '/squad?tab=partner', 'pt27-6');
          select public.notify('${U}', 'partner', 'Marta is now your accountability partner', 'You can see each other’s daily check-ins.', '/squad?tab=partner', 'pt27-7');
          select public.notify('${U}', 'report_ready', 'Your weekly report is ready', 'See what you completed last week and your three priorities for this one.', '/coach?tab=reports', 'pt27-8');
          select public.notify('${U}', 'report_ready', 'Your monthly report is ready', 'A pillar-by-pillar look at last month.', '/coach?tab=reports', 'pt27-9');
          select public.notify('${U}', 'achievement', 'Level 2 reached: Apprentice', 'Earned through verified work across every pillar.', '/journey', 'pt27-10');
          select public.notify('${U}', 'verification_result', 'Your squad verified your challenge', 'Poupar 300 euros', '/challenges/${C.save}', 'pt27-11');
          select public.notify('${U}', 'squad_activity', 'Rui accepted your duel', 'Sete dias sem açúcar', '/squad?tab=duels', 'pt27-12');
          select public.notify('${U}', 'squad_activity', 'Your duel ended in a draw', 'Cinco treinos em duas semanas', '/squad?tab=duels', 'pt27-13');
          select public.notify('${U}', 'squad_activity', 'You won your duel with Marta', 'Cinco treinos em duas semanas', '/squad?tab=duels', 'pt27-14');
          select public.notify('${U}', 'squad_activity', 'Marta won your duel', 'Cinco treinos em duas semanas', '/squad?tab=duels', 'pt27-15');
          select public.notify('${U}', 'squad_activity', 'Something was reported in your squad', 'A post was reported. Review it under Members.', '/squad?tab=members', 'pt27-16');
          select public.notify('${U}', 'squad_activity', 'Your report was reviewed', 'ASCEND removed what you reported.', '/squad', 'pt27-17');
          select public.notify('${U}', 'squad_activity', 'Your report was reviewed', 'ASCEND reviewed it and left it in place.', '/community', 'pt27-18');
          select public.notify('${U}', 'squad_activity', 'A template you published was removed', '“Correr 5 km sem parar” was removed from the library by ASCEND. Your own challenge is not affected.', '/challenges?tab=library', 'pt27-19');
          select public.notify('${U}', 'squad_activity', 'Your profile was removed from the community', 'An ASCEND admin removed your public profile: Linguagem imprópria. Your squad and your own progress are not affected.', '/profile', 'pt27-20');
          select public.notify('${U}', 'streak_risk', 'Your 3-week streak: one verified challenge keeps it going', 'Verify one challenge before Sunday night. A missed week lowers your XP bonus by one step; it never resets.', '/challenges', 'pt27-21');
          select public.notify('${U}', 'premium_approved', 'Your payment was confirmed', 'Premium is active until 2027-03-01. Your confirmation is ready.', '/premium', 'pt27-22');
          select public.notify('${U}', 'premium_rejected', 'Your payment receipt was not accepted', 'Reason: A imagem não se consegue ler.', '/premium', 'pt27-23');
          select public.notify('${U}', 'premium_voided', 'A payment confirmation was withdrawn', 'Reason: Transferência devolvida pelo banco.', '/premium', 'pt27-24');
          select public.notify('${U}', 'premium_changed', 'Your premium was updated', 'Premium is active until 2027-03-01.', '/premium', 'pt27-25');
          select public.notify('${U}', 'premium_changed', 'Your premium has ended', 'An ASCEND admin ended it. Everything you made is still here.', '/premium', 'pt27-26');
          select public.notify('${U}', 'premium_ended', 'Your premium has ended', 'Everything you made is still here, and the free features stay as they are.', '/premium', 'pt27-27');
          select public.notify('${U}', 'premium_ending', 'Your premium ends tomorrow', 'It ends on 2027-03-01 and does not renew by itself. Everything you made stays.', '/premium', 'pt27-28');
          select public.notify('${U}', 'premium_ending', 'Your premium ends in 7 days', 'It ends on 2027-03-01 and does not renew by itself. Everything you made stays.', '/premium', 'pt27-29');
          select public.notify('${U}', 'announcement', 'Manutenção no sábado', 'A ASCEND estará indisponível durante uma hora.', '/dashboard', 'pt27-30');
          select public.notify('${U}', 'squad_activity', 'New squad mission: Cem quilómetros juntos', '', '/squad?tab=missions', 'pt27-31');`);
    for (const thing of ['comment', 'message', 'mission', 'duel', 'member', 'profile', 'template']) psql(`select public.notify('${U}', 'squad_activity', 'Something was reported in your squad', 'A ${thing} was reported. Review it under Members.', '/squad?tab=members', 'pt27-r-${thing}')`);
    await rpc(tok, 'refresh_my_notifications', {});
  });
  // A book chosen for the reading challenge, part read, with suggestions beside it.
  psql(`insert into challenge_books (user_challenge_id, user_id, book_id, title, author, source) values ('${C.book}', '${U}', 'gutenberg:40409', 'Os Maias', 'Eça de Queirós', 'gutenberg') on conflict do nothing;
        insert into reading_positions (user_id, book_id, title, author, source, chapter, block_offset, percent) values ('${U}', 'gutenberg:40409', 'Os Maias', 'Eça de Queirós', 'gutenberg', 2, 0, 18) on conflict do nothing;`);
  // A money log with something in every part of the page and the report.
  psql(`insert into money_settings (user_id, month_budget) values ('${U}', 2000) on conflict (user_id) do update set month_budget = 2000;
        insert into money_category_budgets (user_id, category, amount) values ('${U}', 'food', 500) on conflict do nothing;
        insert into money_entries (user_id, kind, amount, category, method, note, spent_on) values
          ('${U}', 'expense', 1500, 'food', 'cash', 'Almoço', current_date), ('${U}', 'expense', 900, 'transport', 'mobile', null, current_date),
          ('${U}', 'expense', 300, 'giving', 'card', null, date_trunc('month', current_date)::date), ('${U}', 'expense', 200, 'bills', 'transfer', null, date_trunc('month', current_date)::date),
          ('${U}', 'income', 9000, 'salary', 'cash', null, date_trunc('month', current_date)::date), ('${U}', 'income', 100, 'side_work', 'cash', null, current_date), ('${U}', 'saving', 400, 'savings', 'cash', null, current_date),
          ('${U}', 'expense', 700, 'food', 'cash', null, (date_trunc('month', current_date) - interval '3 days')::date);
        select public.notify('${U}', 'report_ready', 'Your monthly money report is ready', 'Your report for November 2026 is ready: what came in, what went out and where it went.', '/money/report/2026-11', 'pt27-money');`);
  const kinds = psql(`select string_agg(distinct type, ',' order by type) from notifications where user_id='${U}'`);
  check('the member has notifications of every kind a member gets', ['achievement', 'ai_suggestion', 'announcement', 'deadline', 'partner', 'premium_approved', 'premium_changed', 'premium_ended', 'premium_ending', 'premium_rejected', 'premium_voided', 'report_ready', 'squad_activity', 'streak_risk', 'verification_request', 'verification_result'].every((k) => kinds.split(',').includes(k)), kinds);
  const states = psql(`select string_agg(status || ':' || n, ',' order by status) from (select status, count(*) n from user_challenges where user_id='${U}' group by 1) x`);
  check('the member has challenges in every state', /active:\d+/.test(states) && /completed:1/.test(states) && /draft:\d/.test(states) && /failed:1/.test(states), states);

  // ───────────────────────────── every screen ─────────────────────────────
  await part('the main screens', async () => {
    await p.goto(B + '/dashboard'); await settle(p, 900);
    await celebrate('/dashboard: a level or badge celebration');
    await celebrate('/dashboard: a second celebration');
    await celebrate('/dashboard: a third celebration');
    // A programme that is running, with its first week open.
    psql(`with up as (insert into user_programmes (user_id, programme_id, pace) values ('${U}', 'move_every_day', 'gentle') returning id) select public.programme_open_week(id) from up`);
    const routes = ['/dashboard', '/challenges', '/challenges?tab=drafts', '/challenges?tab=history', '/challenges?tab=library', '/challenges?tab=programmes', '/programmes/move_every_day', '/programmes/read_one_book', '/programmes/quiet_ten', '/programmes/closer_to_my_people', '/programmes/own_my_mornings', '/challenges/new', '/challenges/suggest', `/challenges/suggest?smaller=${C.talk}`,
      '/dreams', `/dreams/${C.dream}`, `/dreams/${C.dream}/edit`, '/coach', '/coach?tab=reports', '/coach?tab=patterns',
      '/squad', '/squad?tab=chat', '/squad?tab=missions', '/squad?tab=duels', '/squad?tab=leaderboard', '/squad?tab=leaderboard&period=month', '/squad?tab=leaderboard&period=all', '/squad?tab=partner', '/squad?tab=members',
      `/squad/review/${C.martas}`, `/squad/join/${C.code}`, `/join/${C.code}?by=${psql(`select username from profiles where id='${marta.id}'`)}`,
      '/community', '/community?tab=people', '/community?tab=people&sort=level', '/community?tab=people&q=marta', '/community?tab=leaderboard', '/community?tab=leaderboard&period=month', '/community?tab=leaderboard&period=all',
      `/community/u/${marta.username}`, `/community/u/${tiago.username}`,
      '/journey', '/journey/body', '/journey/mind', '/journey/wealth', '/journey/spirit', '/journey/heart', '/journey/freedom',
      '/library', '/library?q=pride', '/library?q=zzzzqqqq', '/money', `/money/report/${new Date().toISOString().slice(0, 7)}`, '/notifications', '/premium', '/profile', '/profile/translate', '/profile/integrations', '/profile/integrations?error=denied&app=strava', '/profile/integrations?connected=strava',
      '/onboarding', '/suspended', '/privacy', '/terms', '/contact'];
    for (const route of routes) { await visit(p, route); await celebrate(`${route}: celebration`); }
    await p.screenshot({ path: OUT + '27-last.png', fullPage: true });
  });

  await part('challenges in every state', async () => {
    const named = { book: 'active, a book from the library', steps: 'active, screenshot proof', workout: 'active, photo proof', budget: 'active, reflection given', customers: 'active, document proof', project: 'active, link given',
      sleep: 'active, self-verified', gratitude: 'completed', journal: 'past its deadline', talk: 'not finished', service: 'paused', draft: 'a draft from the library', run: 'my own, shared as a template', save: 'with the squad for verification',
      meditate: 'sent back by the squad', parents: 'a draft ASCEND AI wrote', duelSide: 'my side of a duel' };
    for (const [key, name] of Object.entries(named)) {
      if (!C[key]) { check(`data: the challenge “${name}” exists`, false); continue; }
      await visit(p, `/challenges/${C[key]}`, `/challenges/[id]: ${name}`);
      await celebrate(`/challenges/[id]: ${name}, celebration`);
    }
    await p.screenshot({ path: OUT + '27-challenge.png', fullPage: true });
    for (const key of ['parents', 'draft']) await visit(p, `/challenges/${C[key]}/edit`, `/challenges/[id]/edit: ${named[key]}`);
  });

  // ───────────────────────────── forms, flows and what the database answers ─────────────────────────────
  const noValidate = (pg) => pg.evaluate(() => document.querySelectorAll('form').forEach((f) => f.setAttribute('novalidate', '')));
  await part('a new challenge: what the form says when it refuses', async () => {
    await p.goto(B + '/challenges/new?full=1'); await settle(p); await noValidate(p);
    await p.locator('form button[type=submit]').last().click(); await sleep(800);
    await scan(p, '/challenges/new: sent empty');
    await p.fill('#title', 'ab'); await p.fill('#target_value', '-3'); await p.fill('#unit', ''); await p.fill('#duration_days', '99999');
    await p.locator('form button[type=submit]').last().click(); await sleep(800);
    await scan(p, '/challenges/new: impossible values');
    await p.fill('#title', 'Um título' + ' muito comprido'.repeat(9)); await p.fill('#target_value', '99999999999'); await p.fill('#unit', 'x'.repeat(41)); await p.fill('#duration_days', '30');
    await p.locator('form button[type=submit]').last().click(); await sleep(800);
    await scan(p, '/challenges/new: too long and too large');
    await p.fill('#title', 'Nadar duas vezes por semana'); await p.fill('#target_value', '8'); await p.fill('#unit', 'treinos');
    await p.locator('main button', { hasText: 'Físico' }).first().click();
    for (const id of ['cadence', 'difficulty', 'verification_level', 'proof_type', 'tag', 'visibility']) {
      const values = await p.locator(`#${id} option`).evaluateAll((os) => os.map((o) => o.value));
      for (const v of values) { await p.selectOption(`#${id}`, v).catch(() => undefined); await sleep(120); }
      await scan(p, `/challenges/new: every choice of “${id}”`);
    }
  });

  await part('progress, proof of every kind, the book quiz', async () => {
    await p.goto(B + `/challenges/${C.steps}`); await settle(p); await noValidate(p);
    for (const value of await p.locator('#proof-kind option').evaluateAll((os) => os.map((o) => o.value))) {
      await p.selectOption('#proof-kind', value); await sleep(250);
      await scan(p, `/challenges/[id]: the proof form for “${value}”`);
      await noValidate(p);
      await p.locator('form:has(#proof-kind) button[type=submit]').click(); await sleep(700);
      await scan(p, `/challenges/[id]: proof “${value}” sent empty`);
    }
    await p.selectOption('#proof-kind', 'link'); const link = p.locator('#proof-link, input[type=url]'); if (await link.count()) { await link.first().fill('exemplo'); await p.locator('form:has(#proof-kind) button[type=submit]').click(); await sleep(700); await scan(p, '/challenges/[id]: a link that is not a link'); }
    await p.fill('#log-amount', '0'); await p.locator('form:has(#log-amount) button[type=submit]').click(); await sleep(700);
    await scan(p, '/challenges/[id]: logging zero');
    await p.fill('#log-amount', '1'); await p.fill('#log-note', 'Passeio ao fim da tarde.'); await p.locator('form:has(#log-amount) button[type=submit]').click(); await settle(p, 900);
    await scan(p, '/challenges/[id]: progress logged');
    // the quiz: ASCEND AI cannot write one here, so the built-in recall quiz answers
    await p.goto(B + `/challenges/${C.book}`); await settle(p);
    await p.locator('main button', { hasText: 'questionário' }).first().click(); await sleep(400);
    await scan(p, '/challenges/[id]: the book quiz, opened');
    await noValidate(p);
    await p.locator('form:has(#quiz-book) button[type=submit]').click(); await sleep(700);
    await scan(p, '/challenges/[id]: the book quiz with no book named');
    await p.fill('#quiz-book', 'Hábitos Atómicos'); await p.fill('#quiz-author', 'James Clear');
    await p.locator('form:has(#quiz-book) button[type=submit]').click();
    await p.waitForSelector('#recall-0, [data-question]', { timeout: 90000 });
    await scan(p, '/challenges/[id]: the built-in recall quiz');
    await p.locator('form:has(#recall-0) button[type=submit]').click(); await sleep(900);
    await scan(p, '/challenges/[id]: the recall quiz sent empty');
    for (let i = 0; i < 5; i++) await p.fill(`#recall-${i}`, 'O livro defende que as mudanças pequenas e repetidas contam mais do que os grandes esforços isolados.');
    await p.locator('form:has(#recall-0) button[type=submit]').click(); await settle(p, 1500);
    await scan(p, '/challenges/[id]: the recall quiz accepted as proof');
    // completing: the moment itself, with XP, records and what comes next
    await p.goto(B + `/challenges/${C.sleep}`); await settle(p);
    await p.fill('#log-amount', '17'); await p.locator('form:has(#log-amount) button[type=submit]').click(); await settle(p, 1200);
    await p.locator('main button', { hasText: 'Marcar como concluído' }).first().click(); await settle(p, 2500);
    await scan(p, '/challenges/[id]: the moment of completion');
    await p.screenshot({ path: OUT + '27-completed.png', fullPage: true });
    await pressEverything(p, `/challenges/${C.parents}`, '/challenges/[id]: a draft');
  });

  await part('what the database answers when a rule stops an action', async () => {
    await visit(p, '/challenges?tab=library', '/challenges?tab=library: special missions and their locks');
    // a milestone with an unfinished challenge linked to it cannot be marked as reached
    psql(`insert into dream_milestone_challenges (milestone_id, user_challenge_id, user_id) select m.id, uc, '${U}' from dream_milestones m, unnest(array['${C.run}', '${C.steps}']::uuid[]) uc where m.dream_id='${C.dream}' and m.percent = 25 on conflict do nothing`);
    await visit(p, `/dreams/${C.dream}`, '/dreams/[id]: a library challenge and one of my own linked to a milestone');
    const reach = p.locator('main button', { hasText: 'Marcar como alcançado' }).first();
    if (await reach.count()) { await reach.click(); await settle(p, 900); await scan(p, '/dreams/[id]: a milestone that still has an unfinished challenge'); }
    const answers = [];
    for (const [fn, args] of [['start_break', { p_days: 99 }], ['set_quiet_hours', { p_start: 9, p_end: 9, p_timezone: 'Europe/Lisbon' }], ['extend_challenge', { p_user_challenge_id: C.gratitude, p_new_deadline: day(5) }], ['pause_challenge', { p_user_challenge_id: C.gratitude }],
      ['join_squad', { p_code: 'nao-existe' }], ['request_peer_verification', { p_user_challenge_id: C.run }], ['share_badge', { p_badge: 'nao-existe' }], ['unlock_skill', { p_skill: 'nao-existe' }], ['create_squad', { p_name: 'Outra equipa', p_description: '' }]]) {
      const r = await rpc(tok, fn, args);
      if (r.status >= 400) { try { const m = JSON.parse(r.text).message; if (m) answers.push(m); } catch { /* not a sentence */ } }
    }
    check('the database refused, in sentences', answers.length >= 5, answers.join(' | '));
    C.refusals = answers;
  });

  await part('suggestions, the coach and reports, answered by what ASCEND has built in', async () => {
    await p.goto(B + '/challenges/suggest'); await settle(p);
    await p.locator('main button', { hasText: 'Sugerir desafios' }).first().click();
    await p.waitForSelector('main article, main li h3, main h3', { timeout: 90000 }); await settle(p, 800);
    await scan(p, '/challenges/suggest: three suggestions');
    await p.screenshot({ path: OUT + '27-suggestions.png', fullPage: true });
    await p.goto(B + '/challenges/suggest'); await settle(p);
    await p.locator('main button', { hasText: 'Criar a minha missão' }).first().click(); await sleep(700);
    await scan(p, '/challenges/suggest: a mission with no goal written');
    await p.fill('#goal', 'Correr uma meia maratona em outubro');
    await p.locator('main button', { hasText: 'Criar a minha missão' }).first().click();
    await p.waitForFunction(() => document.querySelectorAll('main ol li, main article').length >= 3, null, { timeout: 90000 }).catch(() => undefined); await settle(p, 800);
    await scan(p, '/challenges/suggest: a mission built step by step');
    await p.goto(B + `/challenges/suggest?smaller=${C.talk}`); await settle(p);
    const smaller = p.locator('main button').filter({ hasText: /Sugerir|versão/ }).first();
    if (await smaller.count()) { await smaller.click(); await p.waitForSelector('main article, main li h3, main h3', { timeout: 90000 }).catch(() => undefined); await settle(p, 800); }
    await scan(p, '/challenges/suggest: a smaller version of a library challenge');
    // the coach: one question of each kind the built-in coach tells apart
    await p.goto(B + '/coach'); await settle(p);
    for (const [name, text] of [['focus', 'Em que me devo concentrar esta semana?'], ['obstacles', 'O que me tem impedido de terminar os desafios?'], ['money', 'Como vão as minhas poupanças e o dinheiro para o meu sonho?'], ['level', 'Quanto me falta para o próximo nível?'], ['books', 'Que livro me recomendas ler a seguir?'], ['anything', 'Olá!']]) {
      const count = await p.locator('[data-role=assistant]').count();
      await p.fill('#coach-message', text); await p.locator('#coach-message').press('Enter');
      await p.waitForFunction((n) => document.querySelectorAll('[data-role=assistant]').length > n, count, { timeout: 90000 }).catch(() => undefined); await sleep(900);
      await scan(p, `/coach: the built-in answer about ${name}`);
    }
    await p.screenshot({ path: OUT + '27-coach.png', fullPage: true });
    await pressEverything(p, '/coach', '/coach');
    await p.goto(B + '/coach?tab=reports'); await settle(p);
    const makers = p.locator('main button').filter({ hasText: /semana|mês/i });
    for (let i = 0; i < Math.min(4, await makers.count()); i++) { await makers.nth(i).click(); await sleep(400); await p.waitForFunction(() => !document.querySelector('main button[disabled]'), null, { timeout: 90000 }).catch(() => undefined); await settle(p, 700); await scan(p, `/coach?tab=reports: report ${i + 1} of 4 built`); }
    await p.screenshot({ path: OUT + '27-reports.png', fullPage: true });
  });

  await part('the library and the reader', async () => {
    await p.goto(B + '/library'); await settle(p);
    await p.fill('#library-search', 'pride'); await p.locator('#library-search').press('Enter');
    await p.waitForSelector('[data-library-results]', { timeout: 30000 }).catch(() => undefined); await settle(p, 800);
    await scan(p, '/library: search results');
    await p.fill('#library-search', 'zzzzqqqq'); await p.locator('#library-search').press('Enter'); await settle(p, 2500);
    await scan(p, '/library: a search that finds nothing');
    await pressEverything(p, '/library', '/library', { limit: 14 });
    await visit(p, '/library/read/' + encodeURIComponent('gutenberg:1342'), '/library/read/[id]: a book open');
    await p.waitForSelector('[data-reader]', { timeout: 30000 }).catch(() => undefined); await settle(p, 1500);
    await scan(p, '/library/read/[id]: the reader');
    await p.screenshot({ path: OUT + '27-reader.png' });
    await pressEverything(p, '/library/read/' + encodeURIComponent('gutenberg:1342'), '/library/read/[id]', { scope: 'body', limit: 16 });
    await visit(p, '/library/read/' + encodeURIComponent('gutenberg:9999999'), '/library/read/[id]: a book that does not exist');
    await settle(p, 2500); await scan(p, '/library/read/[id]: a book that does not exist, after waiting');
    await visit(p, '/library/read/' + encodeURIComponent('nada:1'), '/library/read/[id]: not a book at all');
  });

  await part('premium: the offer, a receipt, the confirmation, the locks', async () => {
    await visit(p, '/premium', '/premium: the offer');
    await p.screenshot({ path: OUT + '27-premium.png', fullPage: true });
    await noValidate(p);
    const send = p.locator('[data-premium-send]'); if (await send.count() && await send.first().isEnabled()) { await send.first().click(); await sleep(800); await scan(p, '/premium: sent without a receipt'); }
    for (const route of ['/coach', '/coach?tab=reports', '/library', `/dreams/${C.dream}`, '/challenges/suggest', '/dashboard']) await visit(p, route, `free member, premium on: ${route}`);
    const pay = require('crypto').randomUUID();
    const plan = psql(`select id from premium_plans where name='Mensal' order by created_at desc limit 1`);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const up = await fetch(`${API}/storage/v1/object/receipts/${U}/${pay}/receipt.png`, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'image/png' }, body: png });
    const sent = await rpc(tok, 'submit_payment', { p_id: pay, p_plan: plan, p_receipt_path: `${U}/${pay}/receipt.png`, p_note: 'Transferência feita hoje de manhã.' });
    if (sent.status < 300) {
      await visit(p, '/premium', '/premium: a receipt waiting for review');
      psql(`insert into platform_admins (user_id) values ('${rui.id}') on conflict do nothing`);
      await must('the receipt is confirmed', rpc(await token(rui.email), 'admin_decide_payment', { p_id: pay, p_approve: true, p_reason: null, p_months: null }));
      psql(`delete from platform_admins where user_id='${rui.id}'`);
      await visit(p, '/premium', '/premium: a premium member');
      await visit(p, `/premium/confirmation/${pay}`, '/premium/confirmation/[id]');
      await p.screenshot({ path: OUT + '27-confirmation.png', fullPage: true });
      for (const route of ['/coach', '/dashboard', '/profile']) await visit(p, route, `premium member: ${route}`);
      await pressEverything(p, '/premium', '/premium (member)');
    } else check('data: a receipt can be sent', false, `${up.status} ${sent.status} ${sent.text}`);
  });

  await part('deleting an account asks for a Portuguese word', async () => {
    const pg = tiago.page;
    await pg.goto(B + '/profile#delete'); await settle(pg);
    await pg.click('button:has-text("Eliminar a minha conta")');
    const send = pg.locator('button:has-text("Eliminar tudo")');
    check('/profile: the word to type is Portuguese', /ELIMINAR/.test(await pg.locator('label[for="delete-confirm"]').innerText()));
    await pg.fill('#delete-confirm', 'eliminar');
    check('/profile: typing ELIMINAR unlocks the button', await send.isEnabled());
    await pg.fill('#delete-confirm', 'elimina');
    check('/profile: anything else keeps it locked', await send.isDisabled());
    await scan(pg, '/profile: the delete form');
  });

  // ───────────────────────────── the phone ─────────────────────────────
  await part('the phone', async () => {
    const phoneContext = await browser.newContext({ ...devices['iPhone 13'], locale: 'pt-PT', storageState: await tiago.context.storageState() });
    const ph = await phoneContext.newPage();
    await ph.setViewportSize({ width: 360, height: 740 });
    await ph.addLocatorHandler(ph.locator('dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    for (const route of ['/dashboard', '/challenges', '/challenges?tab=library', `/challenges/${C.steps}`, '/challenges/new', '/dreams', `/dreams/${C.dream}`, '/coach', '/squad', '/squad?tab=duels', '/community', '/journey', '/journey/body', '/library', '/money', '/notifications', '/premium', '/profile', '/profile/integrations', '/profile/translate', '/squad?tab=chat', '/squad?tab=together', '/squad?tab=leaderboard', '/squad?tab=members', '/community?tab=leaderboard', '/challenges?tab=programmes', '/challenges?tab=history', '/recap', '/feedback', '/dreams/new', `/money/report/${new Date().toISOString().slice(0, 7)}`]) {
      await visit(ph, route, `phone ${route}`);
      // A page that is too wide gets zoomed out by the phone, so the measure is the phone's own width, not the page's.
      // Strips that are meant to scroll sideways are left out. The deepest thing that sticks out is named.
      const wide = await ph.evaluate((edge) => {
        const scrolls = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
        const out = [...document.querySelectorAll('main *, header[data-app-chrome] *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > edge + 1 && !scrolls(e); });
        return out.filter((e) => !out.some((o) => o !== e && e.contains(o))).slice(0, 4).map((e) => `<${e.tagName.toLowerCase()}> ${(e.textContent || '').trim().slice(0, 60)} :${Math.round(e.getBoundingClientRect().right)}`);
      }, 360);
      if (['/journey/body', '/profile', '/squad?tab=members'].includes(route)) await ph.screenshot({ path: OUT + '27-small-' + route.replace(/\W+/g, '-') + '.png', fullPage: true });
      check(`phone ${route}: nothing runs past the edge of a small phone`, wide.length === 0, wide.join(' ¦ '));
    }
    await pressEverything(ph, '/dashboard', 'phone /dashboard (menus and tab bar)', { scope: 'body', limit: 30 });
    await ph.goto(B + '/dashboard'); await settle(ph);
    await ph.screenshot({ path: OUT + '27-phone.png', fullPage: true });
    await phoneContext.close();
  });

  // ───────────────────────────── every button on every screen ─────────────────────────────
  await part('every button, menu and inline form', async () => {
    const pages = [['/dashboard', '/dashboard'], ['/challenges', '/challenges'], ['/challenges?tab=drafts', '/challenges?tab=drafts'], ['/challenges?tab=history', '/challenges?tab=history'], ['/challenges?tab=library', '/challenges?tab=library'],
      [`/challenges/${C.workout}`, '/challenges/[id] (active)'], [`/challenges/${C.journal}`, '/challenges/[id] (past its deadline)'], [`/challenges/${C.run}`, '/challenges/[id] (my own)'], [`/challenges/${C.meditate}`, '/challenges/[id] (sent back)'],
      [`/challenges/${C.service}`, '/challenges/[id] (paused)'], [`/challenges/${C.talk}`, '/challenges/[id] (not finished)'], [`/challenges/${C.gratitude}`, '/challenges/[id] (completed)'],
      ['/dreams', '/dreams'], [`/dreams/${C.dream}`, '/dreams/[id]'], ['/squad', '/squad'], ['/squad?tab=chat', '/squad?tab=chat'], ['/squad?tab=missions', '/squad?tab=missions'], ['/squad?tab=duels', '/squad?tab=duels'],
      ['/squad?tab=leaderboard', '/squad?tab=leaderboard'], ['/squad?tab=partner', '/squad?tab=partner'], ['/squad?tab=members', '/squad?tab=members'], [`/squad/review/${C.martas}`, '/squad/review/[id]'],
      ['/community', '/community'], ['/community?tab=people', '/community?tab=people'], [`/community/u/${marta.username}`, '/community/u/[username]'], ['/journey', '/journey'], ['/journey/body', '/journey/[pillar]'], ['/journey/spirit', '/journey/[pillar] (with points)'],
      ['/notifications', '/notifications'], ['/profile', '/profile'], ['/profile/integrations', '/profile/integrations'], ['/profile/translate', '/profile/translate']];
    let presses = 0;
    for (const [route, name] of pages) presses += await pressEverything(p, route, name);
    presses += await pressEverything(p, '/dashboard', 'the app frame (header and navigation)', { scope: 'header, nav, aside', limit: 20 });
    check('buttons were pressed on every screen', presses > 150, presses);
    // forms sent as they are: what each says when it refuses
    for (const [route, name] of [['/squad?tab=missions', '/squad?tab=missions'], ['/squad?tab=duels', '/squad?tab=duels'], ['/squad?tab=partner', '/squad?tab=partner'], ['/squad?tab=members', '/squad?tab=members'], ['/squad', '/squad'], ['/squad?tab=chat', '/squad?tab=chat'],
      ['/community', '/community'], ['/profile', '/profile'], ['/profile/integrations', '/profile/integrations'], [`/dreams/${C.dream}`, '/dreams/[id]'], [`/dreams/${C.dream}/edit`, '/dreams/[id]/edit'], [`/squad/review/${C.martas}`, '/squad/review/[id]'], ['/notifications', '/notifications']]) {
      await p.goto(B + route, { waitUntil: 'domcontentloaded' }); await settle(p);
      const forms = await p.locator('main form').count();
      for (let i = 0; i < forms; i++) {
        await p.goto(B + route, { waitUntil: 'domcontentloaded' }); await settle(p); await noValidate(p);
        const button = p.locator('main form').nth(i).locator('button[type=submit]:not([disabled])').first();
        if (!(await button.count())) continue;
        await button.click({ timeout: 3000 }).catch(() => undefined); await settle(p, 700);
        await scan(p, `${name}: form ${i + 1} sent as it is`);
      }
    }
  });

  // What the database says when it refuses reaches a person through the dictionary.
  await part('the sentences of the database are in the dictionary', async () => {
    const sentence = (m) => m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? '' : '.');
    const missing = (C.refusals || []).map(sentence).filter((m) => !(m in DICT));
    check('each refusal the member met has a Portuguese sentence', missing.length === 0, missing.join(' | '));
    const hits = await judgeTexts(browser, (C.refusals || []).map(sentence).map((m) => DICT[m] || m));
    check('and they read as Portuguese', hits.length === 0, hits.join(' ¦ '));
  });

  // ───────────────────────────── results ─────────────────────────────
  for (const s of seen) check(`${s.name}: nothing left in English`, s.hits.length === 0, s.hits.join(' ¦ '));
  check('no page errors', errors.length === 0 && outErrors.length === 0, [...errors, ...outErrors].slice(0, 3).join(' | '));
  console.log(`STATES ${seen.length}`);
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
