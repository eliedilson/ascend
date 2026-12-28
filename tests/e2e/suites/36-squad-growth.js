// Growth through squads: an invite link anyone can read, joining straight from it, and a challenge done together.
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
  const fresh = async (tag, locale = 'en-US', mobile = false) => {
    const ctx = await browser.newContext(mobile ? { ...devices['Pixel 7'], locale } : { viewport: { width: 1280, height: 900 }, locale });
    const page = await ctx.newPage();
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    return { ctx, page, email: `${tag}36${stamp}@example.com` };
  };
  const signUp = async (who, wait) => { await who.page.fill('#email', who.email); await who.page.fill('#password', 'correct-horse-9'); await who.page.click('button[type=submit]'); await who.page.waitForURL(wait, { timeout: 60000 }); who.id = psql(`select id from auth.users where email='${who.email}'`); who.tok = await token(who.email); };
  const person = async (tag, name) => { const who = await fresh(tag); await who.page.goto(B + '/signup'); await signUp(who, '**/onboarding'); psql(`update profiles set onboarding_completed_at = now(), display_name='${name}', mission_statement='To keep climbing, one step at a time.' where id='${who.id}'`); who.name = name; who.username = psql(`select username from profiles where id='${who.id}'`); return who; };
  const challenge = (who, title, level = 'self', difficulty = 2) => {
    const uc = psql(`with ch as (insert into challenges (creator_id,title,description,pillars,difficulty,target_value,unit,duration_days,verification_level) values ('${who.id}','${title}','Before work, rain or shine.','{body}',${difficulty},3,'runs',14,'${level}') returning id) insert into user_challenges (user_id, challenge_id, status, visibility, start_date, deadline, progress) select '${who.id}', id, 'active', 'squad', current_date, current_date + 14, 0 from ch returning id`).split('\n')[0];
    return uc;
  };
  const squadOf = (id) => psql(`select coalesce((select s.name from squad_members m join squads s on s.id = m.squad_id where m.user_id='${id}'), 'none')`);
  const notes = (id) => psql(`select coalesce(string_agg(title || ' / ' || coalesce(body, ''), ' | ' order by created_at), '') from notifications where user_id='${id}'`);
  const prof = (id) => psql(`select coalesce(display_name, '') || '|' || (onboarding_completed_at is not null) from profiles where id='${id}'`);

  const ana = await person('ana', 'Ana'), ben = await person('ben', 'Ben');
  let r = await rpc(ana.tok, 'create_squad', { p_name: 'Dawn Crew', p_description: 'Early runs and honest check-ins.' });
  const code = psql(`select invite_code from squads where created_by='${ana.id}'`);
  await rpc(ben.tok, 'join_squad', { p_code: code });
  const p = ana.page;
  let link = '';

  // ───────────────────────────── the link ─────────────────────────────
  await part('sharing the squad', async () => {
    await p.goto(B + '/squad?tab=members'); await p.waitForSelector('#invite-link');
    link = await p.inputValue('#invite-link');
    check('the invite link is the member’s own, and opens outside the app', link === `${B}/join/${code}?by=${ana.username}`, link);
    const wa = await p.locator('[data-share-whatsapp]').getAttribute('href');
    check('it can be sent on WhatsApp with a ready message', wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa).includes('Join my squad “Dawn Crew” on ASCEND') && decodeURIComponent(wa).endsWith(link), decodeURIComponent(wa));
    check('the card says the link works for people without an account', /even before they have an account/.test(await p.locator('main').innerText()));
  });

  // ───────────────────────────── a visitor ─────────────────────────────
  const zed = await fresh('zed', 'en-US', true);
  await part('someone from outside', async () => {
    const q = zed.page;
    await q.goto(link); await q.waitForSelector('[data-invite-page=squad]');
    const text = await q.locator('main').innerText();
    check('a visitor reads the invite without an account', new URL(q.url()).pathname === `/join/${code}` && /Join Dawn Crew/.test(text) && /Early runs and honest check-ins\./.test(text));
    check('it says who invited them and how the squad is doing', /Ana/.test(await q.locator('[data-invite-from]').innerText()) && /invites you to their squad/.test(text) && /2 of 15 members/.test(text) && /0 challenges verified/.test(text));
    check('it names nobody else, and shows no challenge of anyone', !/Ben/.test(text));
    check('it says what stays private', /money amounts stay private/.test(text));
    await q.waitForTimeout(2500); await q.screenshot({ path: OUT + '36-invite-visitor-phone.png', fullPage: true });
    check('the page fits a phone', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await q.locator('[data-invite-signup]').click(); await q.waitForURL('**/signup');
    await signUp(zed, (u) => u.pathname === `/join/${code}`);
    check('after sign-up the invite is waiting, not a questionnaire', new URL(q.url()).search === `?by=${ana.username}` && (await q.locator('#invite-name').count()) === 1 && prof(zed.id).endsWith('|false'), q.url());
    await q.locator('[data-invite-accept]').click();
    check('the only thing asked is a name', await until(async () => /name of 2 to 40 characters/.test(await q.locator('main').innerText())) && squadOf(zed.id) === 'none');
    await q.fill('#invite-name', 'Zed');
    await q.waitForTimeout(2500); await q.screenshot({ path: OUT + '36-invite-name-phone.png', fullPage: true });
    await q.locator('[data-invite-accept]').click(); await q.waitForURL((u) => u.pathname === '/squad', { timeout: 30000 });
    check('one tap later they are in the squad, with onboarding done', squadOf(zed.id) === 'Dawn Crew' && prof(zed.id) === 'Zed|true', squadOf(zed.id) + ' ' + prof(zed.id));
    check('the squad sees them arrive, and the inviter is told', psql(`select count(*) from posts where author_id='${zed.id}' and kind='joined'`) === '1' && /Zed joined your squad \/ They came through your invite link\./.test(notes(ana.id)) && !/Zed/.test(notes(ben.id)), notes(ana.id));
    check('who brought whom is remembered', psql(`select inviter_id || '|' || via from invite_joins where invitee_id='${zed.id}'`) === `${ana.id}|squad`);
    await q.goto(B + '/dashboard'); await q.waitForSelector('[data-mission-hero]');
    check('Mission Control works without the questions, and offers them once', (await q.locator('[data-plan-offer]').count()) === 1 && /Want a plan of your own\?/.test(await q.locator('[data-plan-offer]').innerText()));
    await q.waitForTimeout(2500); await q.screenshot({ path: OUT + '36-dashboard-after-invite-phone.png', fullPage: true });
    await q.locator('[data-plan-offer]').click(); await q.waitForURL('**/onboarding');
    check('the questions are there when they want them', (await q.locator('main, body').first().innerText()).length > 50 && new URL(q.url()).pathname === '/onboarding');
    await p.goto(B + '/dashboard'); await p.waitForSelector('[data-mission-hero]');
    check('someone who did answer them is not asked again', (await p.locator('[data-plan-offer]').count()) === 0);
  });

  await part('the thank-you', async () => {
    const first = challenge(zed, 'First steps'), second = challenge(zed, 'Second steps');
    psql(`insert into progress_logs (user_challenge_id, user_id, amount) values ('${first}', '${zed.id}', 3), ('${second}', '${zed.id}', 3)`);
    const xp = psql(`select xp from profiles where id='${ana.id}'`);
    check('nothing is given for the invite alone', psql(`select count(*) from user_badges where user_id='${ana.id}' and badge_id='opened_the_door'`) === '0');
    r = await rpc(zed.tok, 'complete_challenge', { p_user_challenge_id: first });
    check('when the newcomer verifies a first challenge, the inviter earns a badge', r.status < 300 && psql(`select count(*) from user_badges where user_id='${ana.id}' and badge_id='opened_the_door'`) === '1' && /Zed verified their first challenge \/ You invited them\./.test(notes(ana.id)), notes(ana.id));
    check('a badge, never points', psql(`select xp from profiles where id='${ana.id}'`) === xp);
    await rpc(zed.tok, 'complete_challenge', { p_user_challenge_id: second });
    check('and only once', psql(`select count(*) from notifications where user_id='${ana.id}' and title like '%verified their first challenge'`) === '1');
    await p.goto(B + '/journey'); await p.waitForSelector('h1');
    check('the badge shows on My Journey', /Opened the door/.test(await p.locator('main').innerText()));
  });

  // ───────────────────────────── a challenge together ─────────────────────────────
  let tokenLink = '';
  const mine = challenge(ana, 'Run before work');
  await part('do this with me', async () => {
    psql(`insert into progress_logs (user_challenge_id, user_id, amount, note) values ('${mine}', '${ana.id}', 2, 'A secret note')`);
    await p.goto(B + `/challenges/${mine}`); await p.waitForSelector('[data-do-together]'); await p.waitForLoadState('networkidle');
    check('a running challenge offers “Do this with me”', /They get their own copy of this challenge and join your squad/.test(await p.locator('[data-do-together]').innerText()) && psql(`select count(*) from challenge_invites`) === '0');
    await p.locator('[data-make-invite]').click(); await p.waitForSelector('#challenge-invite-link');
    tokenLink = await p.inputValue('#challenge-invite-link');
    check('it makes a link to this challenge', /\/join\/challenge\/[a-f0-9]{20}$/.test(tokenLink) && decodeURIComponent(await p.locator('[data-do-together] [data-share-whatsapp]').getAttribute('href')).includes('Do this with me on ASCEND: “Run before work”.'), tokenLink);
    await p.screenshot({ path: OUT + '36-do-this-with-me.png', fullPage: true });
    await p.reload(); await p.waitForSelector('#challenge-invite-link');
    check('the same link is shown again later', (await p.inputValue('#challenge-invite-link')) === tokenLink);
    await p.goto(tokenLink); await p.waitForSelector('[data-invite-nothing]');
    check('the owner opening it is told it is their own link', /your own invite link/.test(await p.locator('main').innerText()) && (await p.locator('[data-invite-accept]').count()) === 0);

    const yan = await fresh('yan');
    const q = yan.page;
    await q.goto(tokenLink); await q.waitForSelector('[data-invite-page=challenge]');
    const text = await q.locator('main').innerText();
    check('a visitor sees the challenge, who sent it and their squad', /Run before work/.test(text) && /3 runs · 14 days/.test(text) && /Before work, rain or shine\./.test(text) && /invites you to do this together/.test(text) && /Their squad, Dawn Crew/.test(text) && /3 of 15 members/.test(text), text.slice(0, 300));
    check('never the owner’s progress or notes', !/A secret note|2 of 3|2 \/ 3/.test(text));
    await q.waitForTimeout(2500); await q.screenshot({ path: OUT + '36-invite-challenge.png', fullPage: true });
    await q.locator('[data-invite-signup]').click(); await q.waitForURL('**/signup');
    await signUp(yan, (u) => u.pathname.startsWith('/join/challenge/'));
    await q.fill('#invite-name', 'Yan');
    check('the button says both things will happen', /Start it and join the squad/.test(await q.locator('[data-invite-accept]').innerText()));
    await q.locator('[data-invite-accept]').click(); await q.waitForURL((u) => /^\/challenges\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 });
    const copy = new URL(q.url()).pathname.split('/').pop();
    check('they land on their own copy, started today, and in the squad', copy !== mine && psql(`select uc.status || '|' || uc.progress::int || '|' || uc.start_date || '|' || c.title || '|' || c.creator_id from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.id='${copy}' and uc.user_id='${yan.id}'`) === `active|0|${psql('select current_date')}|Run before work|${yan.id}` && squadOf(yan.id) === 'Dawn Crew');
    check('the owner hears about both', /Yan is doing a challenge with you \/ Run before work/.test(notes(ana.id)) && /Yan joined your squad/.test(notes(ana.id)), notes(ana.id));
    check('the owner’s own challenge is untouched', psql(`select progress::int from user_challenges where id='${mine}'`) === '2');
    await q.goto(tokenLink); await q.waitForSelector('[data-invite-page]');
    await q.locator('[data-invite-accept]').click();
    check('the same link is not taken twice', await until(async () => /already taken this challenge/.test(await q.locator('main').innerText())) && psql(`select count(*) from user_challenges where user_id='${yan.id}'`) === '1');
    await yan.ctx.close();
  });

  // ───────────────────────────── people already here ─────────────────────────────
  await part('people already on ASCEND', async () => {
    const cy = await person('cy', 'Cy'), dan = await person('dan', 'Dan');
    await rpc(cy.tok, 'create_squad', { p_name: 'Other Crew', p_description: '' });
    await cy.page.goto(link); await cy.page.waitForSelector('[data-invite-nothing]');
    check('someone in another squad is told why they cannot join this one', /one squad at a time/.test(await cy.page.locator('main').innerText()) && (await cy.page.locator('[data-invite-accept]').count()) === 0);
    r = await rpc(cy.tok, 'accept_invite', { p_code: code, p_by: ana.username });
    check('and the database agrees', r.status >= 400 && /already in a squad/.test(said(r)) && squadOf(cy.id) === 'Other Crew', said(r));
    await cy.page.goto(tokenLink); await cy.page.waitForSelector('[data-invite-accept]');
    check('they can still take the challenge, and keep their squad', /You keep your own squad/.test(await cy.page.locator('main').innerText()) && /Start this challenge/.test(await cy.page.locator('[data-invite-accept]').innerText()) && (await cy.page.locator('#invite-name').count()) === 0);
    await cy.page.locator('[data-invite-accept]').click(); await cy.page.waitForURL((u) => /^\/challenges\/[0-9a-f-]{36}$/.test(u.pathname));
    check('they get the copy without changing squads', squadOf(cy.id) === 'Other Crew' && psql(`select count(*) from user_challenges uc join challenges c on c.id = uc.challenge_id where uc.user_id='${cy.id}' and c.title='Run before work'`) === '1');
    check('someone who was already a member earns the inviter nothing', psql(`select count(*) from invite_joins where invitee_id='${cy.id}'`) === '0');

    // Dan has an account and no squad, and is signed out when the link arrives.
    await dan.ctx.clearCookies();
    await dan.page.goto(link); await dan.page.waitForSelector('[data-invite-login]');
    await dan.page.locator('[data-invite-login]').click(); await dan.page.waitForURL('**/login**');
    await dan.page.fill('#email', dan.email); await dan.page.fill('#password', 'correct-horse-9'); await dan.page.click('button[type=submit]');
    await dan.page.waitForURL((u) => u.pathname === `/join/${code}`, { timeout: 30000 });
    check('signing in brings them back to the invite, with no name asked', (await dan.page.locator('#invite-name').count()) === 0 && /Join Dawn Crew/.test(await dan.page.locator('[data-invite-accept]').innerText()));
    await dan.page.locator('[data-invite-accept]').click(); await dan.page.waitForURL((u) => u.pathname === '/squad');
    check('and they join', squadOf(dan.id) === 'Dawn Crew' && prof(dan.id) === 'Dan|true');
    await dan.page.goto(link); await dan.page.waitForSelector('[data-invite-nothing]');
    check('a member opening the link is told they are already in', /already a member of this squad/.test(await dan.page.locator('main').innerText()));
    await dan.page.goto(B + `/squad/join/${code}`); await dan.page.waitForSelector('[data-invite-page]');
    check('the older address of an invite still leads there', new URL(dan.page.url()).pathname === `/join/${code}`);
    await cy.ctx.close(); await dan.ctx.close();
  });

  // ───────────────────────────── saying no, and rules ─────────────────────────────
  await part('not now, and rules', async () => {
    const eve = await fresh('eve', 'pt-PT', true);
    const q = eve.page;
    await q.goto(link); await q.waitForSelector('[data-invite-page=squad]');
    let text = await q.locator('main').innerText();
    check('the invite is in Portuguese for a Portuguese reader', /Junta-te a Dawn Crew|Entrar em Dawn Crew|Dawn Crew/.test(text) && /convida-te para a equipa/.test(text) && /2 desafios verificados|desafios verificados/.test(text) && /Criar conta e entrar na equipa/.test(text) && !/invites you|Create an account/.test(text), text.slice(0, 400));
    await q.waitForTimeout(2500); await q.screenshot({ path: OUT + '36-invite-visitor-pt-phone.png', fullPage: true });
    await q.locator('[data-invite-signup]').click(); await q.waitForURL('**/signup');
    await signUp(eve, (u) => u.pathname === `/join/${code}`);
    check('the name question is in Portuguese', /Como te devem chamar\?/.test(await q.locator('main').innerText()));
    await q.locator('[data-invite-decline]').click(); await q.waitForURL('**/onboarding', { timeout: 30000 });
    check('“Not now” forgets the invite and goes on as anyone would', squadOf(eve.id) === 'none' && prof(eve.id).endsWith('|false') && psql(`select count(*) from invite_joins where invitee_id='${eve.id}'`) === '0');
    await q.reload(); await q.waitForLoadState('networkidle');
    check('and it does not come back by itself', new URL(q.url()).pathname === '/onboarding');

    const anon = await fresh('anon');
    await anon.page.goto(B + '/join/0123456789abcdef'); await anon.page.waitForSelector('[data-invite-page=invalid]');
    check('a link that does not exist says so, to anyone', /This invite isn’t valid/.test(await anon.page.locator('main').innerText()));
    r = await rpc(null, 'invite_preview', { p_code: code, p_by: ana.username });
    check('what a visitor can read is the squad’s name and counts, and the inviter’s name', r.status < 300 && Object.keys(r.data.squad).sort().join() === 'description,full,id,members,name,verified_week' && Object.keys(r.data.inviter).sort().join() === 'avatar_url,id,level,name' && r.data.challenge === null, r.text.slice(0, 300));
    r = await rpc(null, 'invite_preview', { p_code: code, p_by: 'nobody-here' });
    check('a name that is not in the squad is not shown as the inviter', r.status < 300 && r.data.inviter === null);
    const t1 = await rest(null, 'GET', 'challenge_invites?select=token'), t2 = await rest(ben.tok, 'GET', 'challenge_invites?select=token'), t3 = await rest(ben.tok, 'GET', 'invite_joins?select=invitee_id');
    check('nobody can list other people’s links or who invited whom', (t1.status >= 400 || t1.data.length === 0) && Array.isArray(t2.data) && t2.data.length === 0 && (t3.status >= 400 || t3.data.length === 0), `${t1.status} ${t2.text} ${t3.status}`);
    r = await rpc(null, 'accept_invite', { p_code: code });
    check('an invite cannot be taken without an account', r.status >= 400);
    r = await rpc(ben.tok, 'create_challenge_invite', { p_user_challenge_id: mine });
    check('only the owner can make a link to a challenge', r.status >= 400 && /only a challenge you are doing now/.test(said(r)), said(r));

    await p.goto(B + `/challenges/${mine}`); await p.waitForSelector('[data-stop-sharing]'); await p.waitForLoadState('networkidle');
    await p.locator('[data-stop-sharing]').click(); await p.waitForSelector('[data-make-invite]');
    await anon.page.goto(tokenLink); await anon.page.waitForSelector('[data-invite-page]');
    check('when the owner stops sharing, the link stops working', (await anon.page.locator('[data-invite-page]').getAttribute('data-invite-page')) === 'invalid' && psql(`select count(*) from challenge_invites`) === '0');
    check('the copies people already took stay theirs', psql(`select count(*) from user_challenges uc join challenges c on c.id = uc.challenge_id where c.title='Run before work' and uc.user_id <> '${ana.id}'`) === '2');
    await eve.ctx.close(); await anon.ctx.close();
  });

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
