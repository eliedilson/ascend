// Squad invites inside the app. A member finds a person, writes a reason, and the person decides:
// join, not now, or decline. The invited person is in control (who may invite them, "don't invite
// me again"), declining is silent, the sender reads one neutral sentence whatever the reason an
// invite cannot be sent, a squad holds five open invites, nobody earns anything, and nothing of an
// invite can be read by anyone it was not sent to.
// The interface is driven through the data-* hooks; every rule is also asked of the database directly.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const B = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:54321';
const ANON = process.env.E2E_ANON_KEY, OUT = process.env.E2E_OUT + '/';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
// A question to the database that never stops the run: a statement that fails answers "ERR …".
const sql = (statement) => { try { return psql(statement); } catch (e) { return 'ERR ' + (String(e.stderr || e.message).split('\n').find((l) => /ERROR/.test(l)) || ''); } };
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== '' && x !== undefined && x !== null ? ' :: ' + String(x).slice(0, 600) : '')); if (!c) fails++; };
const q = (s) => String(s).replace(/'/g, "''");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { let v = false; try { v = await fn(); } catch {} if (v) return v; if (Date.now() > end) return false; await sleep(250); } };
const first = (e) => String((e && e.message) || e).split('\n')[0];
// One part of the journey. If a step in it throws, that is one failed check and the next part still runs.
const part = async (name, fn) => { try { await fn(); } catch (e) { check(name + ': every step ran', false, first(e)); } };
const token = async (email) => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json()).access_token;
const rest = async (tok, method, p, body) => { const r = await fetch(`${API}/rest/v1/${p}`, { method, headers: { apikey: ANON, ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, text, json }; };
const rpc = (tok, fn, args = {}) => rest(tok, 'POST', 'rpc/' + fn, args);
const said = (r) => `${r.status} ${r.text}`.slice(0, 300);
// The database stopped the action with exactly this sentence.
const refused = (r, message) => r.status === 400 && !!r.json && r.json.code === 'P0001' && r.json.message === message;
const ok = (r) => r.status >= 200 && r.status < 300;

const NEUTRAL = 'this person isn’t taking invites right now';
const CAP = 'your squad has 5 open invites; wait for an answer or cancel one';
const NOT_OPEN = 'this invite is no longer open';
const REASON = 'You never miss a morning run. Climb with us this month?';
const SHARING = 'Private challenges and money amounts stay private.';
const stamp = String(Date.now()).slice(-7);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (locale = 'en-US', extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale, ...extra });
    const page = await ctx.newPage();
    // A celebration can open over any screen: it is closed wherever it appears.
    await page.addLocatorHandler(page.locator('dialog[open] button:has-text("Keep climbing"), dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    page.on('dialog', (d) => d.accept().catch(() => undefined));
    return { ctx, page };
  };
  // A member who signs up through the app, as a person would.
  const person = async (tag, name, { community = true } = {}) => {
    const { ctx, page } = await open();
    page.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`));
    const email = `${tag}29${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding', { timeout: 60000 });
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${name}' where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    const who = { ctx, page, email, id, name, username: psql(`select username from profiles where id='${id}'`), tok: await token(email) };
    if (community) { const r = await rpc(who.tok, 'join_community', { p_join: true }); if (!ok(r)) throw new Error(`join_community for ${name}: ${said(r)}`); }
    return who;
  };
  // A member who exists only as rows: someone to invite, or someone who fills a squad. They never sign in.
  let made = 0;
  const row = async (name, { community = true } = {}) => {
    const email = `hx29${stamp}n${++made}@example.com`;
    let id = sql(`insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
                  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${email}', '', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}') returning id`).split('\n')[0];
    if (!/^[0-9a-f-]{36}$/.test(id)) {
      // The auth tables would not take a bare row: sign the person up through the auth service instead.
      const r = await (await fetch(`${API}/auth/v1/signup`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-9' }) })).json();
      id = (r.user && r.user.id) || r.id;
      if (!id) throw new Error('could not create a member: ' + JSON.stringify(r).slice(0, 200));
    }
    psql(`update profiles set onboarding_completed_at = now(), display_name='${q(name)}'${community ? `, profile_visibility='public'` : ''} where id='${id}'`);
    return { id, name, email, username: psql(`select username from profiles where id='${id}'`) };
  };
  const shown = (page, selector, timeout = 30000) => page.locator(selector).first().waitFor({ timeout });
  const present = async (page, selector, timeout = 8000) => { try { await shown(page, selector, timeout); return true; } catch { return false; } };
  const onSquad = (page) => page.waitForURL((u) => u.pathname === '/squad', { timeout: 30000 });
  const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const signIn = async (page, email) => { await page.goto(B + '/login'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]'); await page.waitForURL((u) => !/login/.test(u.pathname), { timeout: 60000 }); };

  // ───────────────────────────── people and squads ─────────────────────────────
  const ada = await person('ada', 'Ada');   // admin of Summit Crew: the one who invites
  const ben = await person('ben', 'Ben');   // plain member of Summit Crew
  const cleo = await person('cleo', 'Cleo'); // invited: not now, then joins, shares a challenge
  const dov = await person('dov', 'Dov');   // invited: declines, sets who may invite him
  const eve = await person('eve', 'Eve');   // admin of another squad
  const fay = await person('fay', 'Fay', { community: false }); // outside the community, no squad
  const gus = await person('gus', 'Gus');   // invited from his public profile, skips the welcome
  const ivo = await person('ivo', 'Ivo');   // invited: lets it run out; reads it in Portuguese
  const extras = []; for (let i = 1; i <= 9; i++) extras.push(await row(`Helper ${i}`));
  const fillers = []; for (let i = 1; i <= 13; i++) fillers.push(await row(`Filler ${i}`, { community: false }));
  const [h1, h2, h3, h4, h5, h6, h7, h8, h9] = extras;

  let r = await rpc(ada.tok, 'create_squad', { p_name: 'Summit Crew', p_description: 'Early runs and honest check-ins.' });
  if (!ok(r)) throw new Error('create_squad: ' + said(r));
  const SUMMIT = r.json;
  r = await rpc(ben.tok, 'join_squad', { p_code: psql(`select invite_code from squads where id='${SUMMIT}'`) });
  if (!ok(r)) throw new Error('join_squad: ' + said(r));
  r = await rpc(eve.tok, 'create_squad', { p_name: 'Ridge Runners', p_description: '' });
  if (!ok(r)) throw new Error('create_squad (2): ' + said(r));
  const RIDGE = r.json;
  await rpc(ada.tok, 'set_follow', { p_user: cleo.id, p_follow: true }); await rpc(cleo.tok, 'set_follow', { p_user: ada.id, p_follow: true });

  // What the squad holds that an invited person must never read: a private challenge with a
  // money figure, and a mission in the money pillar. And what they may: counts, and a mission title.
  const mk = (owner, o) => {
    const ch = psql(`insert into challenges (creator_id, title, description, pillars, difficulty, target_value, unit, duration_days, source, verification_level) values ('${owner}', '${q(o.title)}', '', '{${o.pillar || 'mind'}}', 2, ${o.target || 30}, '${q(o.unit || 'sessions')}', 30, 'user', 'self') returning id`).split('\n')[0];
    return psql(`insert into user_challenges (user_id, challenge_id, status, visibility, progress, start_date, deadline) values ('${owner}', '${ch}', 'active', '${o.visibility || 'private'}', 0, current_date - 3, current_date + 27) returning id`).split('\n')[0];
  };
  mk(ben.id, { title: 'Zebra vault secret plan', target: 48213, unit: 'EUR', pillar: 'wealth' });
  mk(ben.id, { title: 'Stretch every morning', visibility: 'squad', pillar: 'body' });
  const cleoUc = mk(cleo.id, { title: 'Morning pages for a month' });
  const gusUc = mk(gus.id, { title: 'Cold shower every day' });
  psql(`insert into squad_missions (squad_id, created_by, title, pillar, target_value, unit, deadline) values
          ('${SUMMIT}', '${ada.id}', 'Save 77123 euros together', 'wealth', 77123, 'EUR', current_date + 20),
          ('${SUMMIT}', '${ada.id}', 'Hundred kilometres together', 'body', 100, 'km', current_date + 20);
        insert into check_ins (user_id, day, note) values ('${ada.id}', current_date, 'Ran before work.'), ('${ben.id}', current_date - 1, 'Slow day.');`);

  // ── small helpers over the data ──
  const send = (who, to, reason = REASON) => rpc(who.tok, 'send_squad_invite', { p_user: to && to.id !== undefined ? to.id : to, p_reason: reason });
  const openId = (squad, to) => sql(`select id from squad_invites where squad_id='${squad}' and invitee_id='${to.id}' and status='open' limit 1`);
  // An open invite from this member's squad to this person, sent now if there is none.
  const ensure = async (who, squad, to) => { let id = openId(squad, to); if (/^[0-9a-f-]{36}$/.test(id)) return id; const s = await send(who, to); if (s.status !== 200) throw new Error(`could not invite ${to.name}: ${said(s)}`); return s.json; };
  const status = (id) => sql(`select status from squad_invites where id='${id}'`);
  const notes = (uid, where = 'true') => Number(sql(`select count(*) from notifications where user_id='${uid}' and ${where}`));
  const allNotes = () => Number(sql(`select count(*) from notifications`));
  const members = (squad) => Number(sql(`select count(*) from squad_members where squad_id='${squad}'`));
  // Old declines no longer count: the 60 days are over.
  const age = (squad, to) => psql(`update squad_invites set responded_at = now() - interval '61 days', created_at = created_at - interval '61 days' where squad_id='${squad}' and invitee_id='${to.id}' and status='declined'`);
  const clearOpen = (squad) => psql(`update squad_invites set status='cancelled', responded_at = now() where squad_id='${squad}' and status='open'`);
  const earned = (who) => sql(`select xp || ':' || level || ':' || (select count(*) from xp_events where user_id=p.id) || ':' || (select count(*) from user_badges where user_id=p.id) from profiles p where id='${who.id}'`);
  const before = { ada: earned(ada), cleo: earned(cleo), gus: earned(gus), ben: earned(ben) };
  const S = {};

  // ───────────────────────────── 1. sending ─────────────────────────────
  await part('sending', async () => {
    const page = ada.page;
    await page.goto(B + '/squad'); await shown(page, 'a[data-invite-someone]');
    check('the squad page offers "invite someone" on its first tab', (await page.locator('a[data-invite-someone]').first().getAttribute('href') || '').startsWith('/squad/invite'));
    await page.goto(B + '/squad?tab=members'); await shown(page, '[data-invite-card]');
    check('Members has the invite card with the way in', (await page.locator('[data-invite-card] a[data-invite-someone], a[data-invite-someone]').count()) >= 1);
    check('the card says nothing about rewards', !/\bXP\b|reward|bonus|earn/i.test(await page.locator('[data-invite-card]').innerText()), await page.locator('[data-invite-card]').innerText());
    await page.locator('a[data-invite-someone]').first().click();
    await page.waitForURL((u) => u.pathname === '/squad/invite', { timeout: 30000 }); await shown(page, 'form[data-invite-form]');
    check('the way in opens the invite form', (await page.locator('#invite-search').count()) === 1, [await page.locator('#invite-search').count(), await page.locator('#invite-reason').count(), await page.locator('button[data-send-invite]').count(), page.url()].join(' '));
    check('search results are announced to a screen reader', ['polite', 'assertive'].includes(await page.locator('[data-invite-results-status]').first().getAttribute('aria-live').catch(() => null)) || (await page.locator('[data-invite-results-status][role=status]').count()) > 0);

    // people I follow and who follow me are offered without searching
    check('someone I follow is offered without searching', await present(page, `ul[data-invite-known] button[data-candidate="${cleo.username}"]`));
    check('someone I have no tie with is not', (await page.locator(`ul[data-invite-known] button[data-candidate="${dov.username}"]`).count()) === 0);

    // search by the start of a username
    await page.fill('#invite-search', dov.username.slice(0, 5));
    check('searching the start of a username finds the person', await present(page, `ul[data-invite-results] button[data-candidate="${dov.username}"]`, 15000));
    await page.fill('#invite-search', fay.username); await sleep(1800);
    check('a member outside the community is not found', (await page.locator(`button[data-candidate="${fay.username}"]`).count()) === 0);
    await page.fill('#invite-search', dov.username); await shown(page, `button[data-candidate="${dov.username}"]`, 15000);
    await page.locator(`button[data-candidate="${dov.username}"]`).first().click();
    check('choosing a person shows who was chosen', await present(page, `[data-invite-chosen="${dov.username}"]`) && /Dov/.test(await page.locator('[data-invite-chosen]').innerText()));
    await page.locator('button[data-change-person]').click();
    check('the choice can be changed', await until(async () => (await page.locator('[data-invite-chosen]').count()) === 0, 8000) && (await page.locator('#invite-search').count()) === 1);
    await page.fill('#invite-search', '');
    if (!(await present(page, `button[data-candidate="${cleo.username}"]`, 5000))) await page.fill('#invite-search', cleo.username);
    await shown(page, `button[data-candidate="${cleo.username}"]`, 15000);
    await page.locator(`button[data-candidate="${cleo.username}"]`).first().click(); await shown(page, `[data-invite-chosen="${cleo.username}"]`);

    // the reason: counted, at least ten characters, starters to begin from
    const count0 = (await page.locator('[data-reason-count]').innerText()).trim();
    await page.fill('#invite-reason', 'x'.repeat(25));
    const count25 = (await page.locator('[data-reason-count]').innerText()).trim();
    check('the reason is counted as it is typed', count25 !== count0 && /\b25\b|\b175\b/.test(count25) && /200/.test(count0 + count25), `${count0} → ${count25}`);
    await page.fill('#invite-reason', 'Hi');
    const sendButton = page.locator('button[data-send-invite]');
    const invalid = await page.locator('#invite-reason').evaluate((el) => el.validity && !el.validity.valid);
    let stopped = (await sendButton.isDisabled()) ? 'the button is off' : '';
    if (!stopped) { await sendButton.click(); stopped = (await present(page, '[data-invite-error]', 6000)) ? 'error: ' + (await page.locator('[data-invite-error]').innerText()) : invalid ? 'the field refuses it' : ''; }
    check('a reason that is too short is not sent', stopped !== '' && sql(`select count(*) from squad_invites`) === '0', stopped);
    check('and nothing of it was saved or announced', notes(cleo.id, `title like '%invited you%'`) === 0 && (await page.locator('[data-invite-sent]').count()) === 0, notes(cleo.id) + ' ' + sql(`select string_agg(title, ' | ') from notifications where user_id='${cleo.id}'`));
    const starters = page.locator('button[data-starter]');
    check('there are starters for the reason', (await starters.count()) >= 2, await starters.count());
    await page.fill('#invite-reason', ''); await starters.first().click();
    const started = await page.inputValue('#invite-reason');
    check('a starter fills the reason', started.trim().length >= 3, started);
    await page.fill('#invite-reason', REASON);
    await page.screenshot({ path: OUT + '29-send-en-dark.png', fullPage: true });
    await sendButton.click();
    check('sending says the invite is on its way', await present(page, '[data-invite-sent]', 20000));
    S.cleo = openId(SUMMIT, cleo);
    check('the invite is saved with the reason as written', sql(`select inviter_id || '|' || reason from squad_invites where id='${S.cleo}'`) === `${ada.id}|${REASON}`, S.cleo);
    check('the success message promises no answer and no reward', !/\bXP\b|reward|bonus/i.test(await page.locator('[data-invite-sent]').innerText()), await page.locator('[data-invite-sent]').innerText());
    await page.goto(B + '/squad?tab=members');
    check('the sender sees it as open, and can take it back', await present(page, `ul[data-sent-invites] li[data-sent-invite="${S.cleo}"][data-state="open"] button[data-cancel-invite]`));
    check('the sent row names the person', /Cleo/.test(await page.locator(`li[data-sent-invite="${S.cleo}"]`).innerText().catch(() => '')));
  });

  // ───────────────────────────── 2. from a public profile ─────────────────────────────
  await part('from a public profile', async () => {
    const page = ada.page;
    await page.goto(B + '/community/u/' + gus.username); await shown(page, 'h1');
    check('a public profile offers "invite to my squad"', await present(page, 'a[data-invite-to-squad]'));
    const href = await page.locator('a[data-invite-to-squad]').first().getAttribute('href');
    check('it leads to the form for that person', href === `/squad/invite?to=${gus.username}` || (href || '').includes(`/squad/invite?to=${encodeURIComponent(gus.username)}`), href);
    await page.locator('a[data-invite-to-squad]').first().click();
    await page.waitForURL((u) => u.pathname === '/squad/invite' && u.searchParams.get('to') === gus.username, { timeout: 30000 });
    check('the person is already chosen', await present(page, `[data-invite-chosen="${gus.username}"]`) && /Gus/.test(await page.locator('[data-invite-chosen]').innerText()));
    await page.fill('#invite-reason', 'Your cold showers impressed all of us. Join the crew?');
    await page.locator('button[data-send-invite]').click();
    check('and the invite can be sent from there', await present(page, '[data-invite-sent]', 20000) && /^[0-9a-f-]{36}$/.test(openId(SUMMIT, gus)));
    await page.goto(B + '/squad/invite?to=' + fay.username); await shown(page, 'form[data-invite-form], [data-invite-unavailable]');
    check('a name that cannot be invited is not preselected', (await page.locator('[data-invite-chosen]').count()) === 0);
    await fay.page.goto(B + '/community/u/' + gus.username); await shown(fay.page, 'h1');
    check('someone with no squad is not offered the button', (await fay.page.locator('a[data-invite-to-squad]').count()) === 0);
  });

  // ───────────────────────────── 3. what the invited person gets ─────────────────────────────
  await part('receiving', async () => {
    S.cleo = await ensure(ada, SUMMIT, cleo);
    const n = sql(`select type || '|' || title || '|' || body || '|' || link from notifications where user_id='${cleo.id}' and dedupe_key='squad-invite:${S.cleo}'`);
    check('the invited person gets one notification', notes(cleo.id, `link like '/squad/invites/%'`) === 1 && n === `squad_activity|Ada invited you to their squad|Read what they wrote and answer whenever you like.|/squad/invites/${S.cleo}`, n);
    check('the sender gets none for sending', notes(ada.id, `title like '%invit%'`) === 0);
    const page = cleo.page;
    await page.goto(B + '/notifications'); await shown(page, 'main');
    check('it reads as an invitation on the notifications page', await until(async () => /Ada invited you to their squad/.test(await page.locator('main').innerText()), 10000));
    await page.goto(B + '/squad');
    check('with no squad, the squad page shows the invite', await present(page, `[data-received-invites] li[data-received-invite="${S.cleo}"][data-later="false"]`));
    const li = page.locator(`li[data-received-invite="${S.cleo}"]`);
    check('with who invites and to which squad', /Ada/.test(await li.innerText()) && /Summit Crew/.test(await li.innerText()), await li.innerText().catch(() => ''));
    check('creating or joining a squad by link is still offered', (await page.locator('#squad-name').count()) === 1);
    await li.locator('a[data-open-invite]').click();
    await page.waitForURL((u) => u.pathname === `/squad/invites/${S.cleo}`, { timeout: 30000 }); await shown(page, '[data-invite-detail="open"]');
    check('the invite opens on its own page', true);
    check('the reason is shown as written', (await page.locator('[data-invite-reason]').innerText()).includes(REASON));
    const preview = await page.locator('[data-squad-preview]').innerText();
    check('the squad is summarised: its name and who is in it', /Summit Crew/.test(preview) && (await page.locator('ul[data-preview-members] > li').count()) === members(SUMMIT) && /Ada/.test(preview) && /Ben/.test(preview), preview.replace(/\n+/g, ' / '));
    check('and how active it was', (await page.locator('[data-preview-activity]').count()) === 1 && /\d/.test(await page.locator('[data-preview-activity]').innerText()));
    check('what joining shares is said before answering', (await page.locator('[data-sharing-statement]').innerText()).includes(SHARING), await page.locator('[data-sharing-statement]').innerText());
    check('the three answers are offered', (await page.locator('button[data-answer="join"]').count()) === 1 && (await page.locator('button[data-answer="later"]').count()) === 1 && (await page.locator('button[data-answer="decline"]').count()) === 1);
    const text = await page.locator('main').innerText();
    check('no private challenge is named', !/Zebra vault/i.test(text));
    check('no money amount is shown', !/[$€£]|\bEUR\b|48[.,\s]?213|77[.,\s]?123/.test(text) && !/Save 77123/.test(text), (text.match(/.{0,30}(?:[$€£]|EUR|48.?213|77.?123).{0,30}/) || [''])[0]);
    check('no pressure: no countdown, no XP for joining', !/\bXP for\b|reward|bonus|hurry|last chance|expires in \d+ (?:hour|minute)/i.test(text));
    await page.screenshot({ path: OUT + '29-detail-en-dark.png', fullPage: true });
    r = await rpc(cleo.tok, 'squad_invite_detail', { p_invite: S.cleo });
    const raw = r.text;
    check('the data behind the page holds no private title and no amount', r.status === 200 && r.json && r.json.state === 'open' && !/Zebra|48213|77123|EUR|target|amount|email/i.test(raw), raw.slice(0, 300));
    check('counts and public mission titles only', r.json && r.json.squad.member_count === members(SUMMIT) && r.json.squad.missions_active === 2 && JSON.stringify(r.json.squad.missions) === JSON.stringify(['Hundred kilometres together']) && r.json.squad.shared_active === 1 && r.json.squad.check_ins_week === 2, JSON.stringify(r.json && r.json.squad).slice(0, 400));
    check('each member is a name, a photo, a frame and a level', r.json && r.json.squad.members.every((m) => Object.keys(m).sort().join(',') === 'avatar_url,frame,level,name'), JSON.stringify(r.json && r.json.squad.members[0]));
    check('the invite carries only what the page needs', r.json && Object.keys(r.json).sort().join(',') === 'created_at,id,inviter,later,my_squad,reason,squad,state' && Object.keys(r.json.squad).sort().join(',') === 'check_ins_week,description,full,max_members,member_count,members,missions,missions_active,name,shared_active,verified_week', r.json && Object.keys(r.json).join(','));
  });

  // ───────────────────────────── 4. not now, decline, join ─────────────────────────────
  await part('not now', async () => {
    S.cleo = await ensure(ada, SUMMIT, cleo);
    const page = cleo.page, total = allNotes();
    await page.goto(B + `/squad/invites/${S.cleo}`); await shown(page, 'button[data-answer="later"]');
    await page.locator('button[data-answer="later"]').click(); await onSquad(page);
    check('"not now" keeps the invite open', status(S.cleo) === 'open' && sql(`select later_at is not null from squad_invites where id='${S.cleo}'`) === 't');
    check('it stays in the list, set aside', await present(page, `li[data-received-invite="${S.cleo}"][data-later="true"]`));
    check('nobody is told', allNotes() === total, `${total} → ${allNotes()}`);
    r = await rpc(ada.tok, 'my_squad_invites');
    check('the sender still sees it as open, nothing more', r.json && r.json.sent.find((i) => i.id === S.cleo).state === 'open' && !/later/i.test(JSON.stringify(r.json.sent)), JSON.stringify(r.json && r.json.sent).slice(0, 300));
  });

  await part('decline', async () => {
    S.dov = await ensure(ada, SUMMIT, dov);
    const page = dov.page, total = allNotes(), adaNotes = notes(ada.id);
    await page.goto(B + `/squad/invites/${S.dov}`); await shown(page, 'button[data-answer="decline"]');
    await page.locator('button[data-answer="decline"]').click(); await shown(page, '[data-decline-confirm]');
    check('declining asks once, and offers "don’t invite me again"', (await page.locator('[data-decline-confirm] #invite-mute').count()) === 1 && !(await page.locator('#invite-mute').isChecked()) && status(S.dov) === 'open');
    await page.locator('button[data-confirm-decline]').click(); await onSquad(page);
    check('the invite is declined', status(S.dov) === 'declined' && sql(`select count(*) from squad_invite_mutes where user_id='${dov.id}'`) === '0');
    check('it is gone from the person’s list', await until(async () => (await page.locator(`li[data-received-invite="${S.dov}"]`).count()) === 0, 8000));
    check('the sender gets no notification', notes(ada.id) === adaNotes && allNotes() === total, `${total} → ${allNotes()}`);
    await ada.page.goto(B + '/squad?tab=members');
    check('on the sender’s side it is just "closed"', await present(ada.page, `li[data-sent-invite="${S.dov}"][data-state="closed"]`));
    check('with no button to take it back', (await ada.page.locator(`li[data-sent-invite="${S.dov}"] button[data-cancel-invite]`).count()) === 0);
    check('the word "declined" appears nowhere for the sender', !/declin/i.test(await ada.page.locator('main').innerText()));
    r = await rpc(ada.tok, 'my_squad_invites');
    check('nor in the data the sender can ask for', r.status === 200 && !/declin/i.test(r.text) && r.json.sent.find((i) => i.id === S.dov).state === 'closed', r.text.slice(0, 300));
    check('a sent invite is a name and a state, nothing else', Object.keys(r.json.sent[0]).sort().join(',') === 'avatar_url,created_at,frame,id,name,state,username', Object.keys(r.json.sent[0]).join(','));
    r = await rpc(dov.tok, 'squad_invite_detail', { p_invite: S.dov });
    check('for the person it is closed too', r.status === 200 && JSON.stringify(r.json) === '{"state":"closed"}', r.text);
  });

  await part('join', async () => {
    S.cleo = await ensure(ada, SUMMIT, cleo);
    const page = cleo.page, was = members(SUMMIT);
    await page.goto(B + `/squad/invites/${S.cleo}`); await shown(page, 'button[data-answer="join"]');
    await page.locator('button[data-answer="join"]').click(); await onSquad(page);
    check('joining makes the person a member', sql(`select squad_id || '|' || role from squad_members where user_id='${cleo.id}'`) === `${SUMMIT}|member` && members(SUMMIT) === was + 1 && status(S.cleo) === 'accepted');
    check('the squad feed gets one line', sql(`select count(*) from posts where squad_id='${SUMMIT}' and kind='joined' and author_id='${cleo.id}'`) === '1');
    await ada.page.goto(B + '/squad');
    check('which the squad reads on its feed', await present(ada.page, 'li[data-post-kind="joined"]') && /Cleo/.test(await ada.page.locator('li[data-post-kind="joined"]').first().innerText()));
    const n = sql(`select type || '|' || title || '|' || body || '|' || link from notifications where user_id='${ada.id}' and dedupe_key='squad-invite-joined:${S.cleo}'`);
    check('the inviter gets one notification', n === 'squad_activity|Cleo joined your squad|They accepted your invite.|/squad?tab=members' && notes(ada.id, `title like '%joined your squad'`) === 1, n);
    check('other members get none', notes(ben.id, `title like '%joined%'`) === 0);
    await ada.page.goto(B + '/squad?tab=members');
    check('the sent row says "joined"', await present(ada.page, `li[data-sent-invite="${S.cleo}"][data-state="joined"]`));
    check('the newcomer is in the member list', /Cleo/.test(await ada.page.locator('main').innerText()));
    r = await rpc(cleo.tok, 'respond_squad_invite', { p_invite: S.cleo, p_answer: 'decline' });
    check('an answer cannot be changed afterwards', refused(r, NOT_OPEN) && status(S.cleo) === 'accepted', said(r));
  });

  // ───────────────────────────── 11. the welcome ─────────────────────────────
  await part('welcome: share a challenge', async () => {
    if (status(S.cleo) !== 'accepted') { S.cleo = await ensure(ada, SUMMIT, cleo); r = await rpc(cleo.tok, 'respond_squad_invite', { p_invite: S.cleo, p_answer: 'join' }); if (!ok(r)) throw new Error('join: ' + said(r)); }
    const page = cleo.page;
    await page.goto(B + '/squad'); await shown(page, '[data-squad-welcome]');
    const text = await page.locator('[data-squad-welcome]').innerText();
    check('after joining, the squad page welcomes the newcomer', /Summit Crew|Ada/.test(text), text.replace(/\n+/g, ' / '));
    const radios = page.locator('[data-squad-welcome] input[name="welcome-challenge"]');
    check('their own private challenges are offered, by title', (await radios.count()) === 1 && (await radios.first().getAttribute('value')) === cleoUc && /Morning pages for a month/.test(text));
    check('nothing is shared until they choose', sql(`select visibility from user_challenges where id='${cleoUc}'`) === 'private');
    await radios.first().check(); await page.locator('button[data-welcome-share]').click();
    check('sharing makes that challenge visible to the squad', await until(() => sql(`select visibility from user_challenges where id='${cleoUc}'`) === 'squad'));
    check('the card goes away', await until(async () => (await page.locator('[data-squad-welcome]').count()) === 0, 10000));
    await page.goto(B + '/squad'); await shown(page, 'main'); await sleep(800);
    check('and does not come back', (await page.locator('[data-squad-welcome]').count()) === 0 && sql(`select welcomed_at is not null from squad_invites where id='${S.cleo}'`) === 't');
    r = await rpc(cleo.tok, 'squad_welcome');
    check('the database agrees there is nothing left to welcome', r.status === 200 && r.json === null, r.text);
  });

  await part('welcome: skip', async () => {
    S.gus = await ensure(ada, SUMMIT, gus);
    r = await rpc(gus.tok, 'respond_squad_invite', { p_invite: S.gus, p_answer: 'join' });
    check('another person joins', r.status === 200 && r.json === SUMMIT, said(r));
    r = await rpc(gus.tok, 'finish_squad_welcome', { p_user_challenge: cleoUc });
    check('the welcome cannot share someone else’s challenge', refused(r, 'challenge not found') && sql(`select welcomed_at is null from squad_invites where id='${S.gus}'`) === 't', said(r));
    const page = gus.page;
    await page.goto(B + '/squad'); await shown(page, '[data-squad-welcome]');
    await page.locator('button[data-welcome-skip]').click();
    check('skipping closes the welcome', await until(async () => (await page.locator('[data-squad-welcome]').count()) === 0, 10000));
    check('and shares nothing', sql(`select visibility from user_challenges where id='${gusUc}'`) === 'private' && await until(() => sql(`select welcomed_at is not null from squad_invites where id='${S.gus}'`) === 't'));
    await page.goto(B + '/squad'); await shown(page, 'main'); await sleep(800);
    check('it does not come back either', (await page.locator('[data-squad-welcome]').count()) === 0);
    await ben.page.goto(B + '/squad'); await shown(ben.page, 'main'); await sleep(800);
    check('a member who joined by link never sees a welcome', (await ben.page.locator('[data-squad-welcome]').count()) === 0);
  });

  // ───────────────────────────── 9. nobody earns anything ─────────────────────────────
  await part('no rewards', async () => {
    check('the inviter earned nothing for inviting or for the joins', earned(ada) === before.ada, `${before.ada} → ${earned(ada)}`);
    check('the person who joined earned nothing', earned(cleo) === before.cleo, `${before.cleo} → ${earned(cleo)}`);
    check('nor the one who joined and skipped', earned(gus) === before.gus, `${before.gus} → ${earned(gus)}`);
    check('nor anyone else in the squad', earned(ben) === before.ben && sql(`select count(*) from xp_events where reason ilike '%invit%' or reason ilike '%squad%join%'`) === '0');
  });

  // ───────────────────────────── 5. the rules, asked of the database ─────────────────────────────
  await part('rules: who and what', async () => {
    clearOpen(SUMMIT);
    r = await send(ada, h1, 'Too short');
    check('a reason under 10 characters is refused', refused(r, 'write a reason of 10 to 200 characters'), said(r));
    r = await send(ada, h1, 'y'.repeat(201));
    check('a reason over 200 characters is refused', refused(r, 'write a reason of 10 to 200 characters'), said(r));
    r = await send(ada, h1, '   spaces   ');
    check('spaces around a reason do not count', refused(r, 'write a reason of 10 to 200 characters'), said(r));
    r = await send(ada, ada);
    check('inviting yourself is refused', refused(r, 'choose someone else to invite'), said(r));
    r = await send(ada, ben);
    check('inviting someone already in the squad is refused', refused(r, 'that person is already in your squad'), said(r));
    r = await send(fay, h1);
    check('someone with no squad cannot invite', refused(r, 'join a squad first'), said(r));
    r = await rpc(dov.tok, 'respond_squad_invite', { p_invite: S.dov || '00000000-0000-4000-8000-000000000000', p_answer: 'maybe' });
    check('an answer must be join, not now or decline', refused(r, 'choose join, not now or decline'), said(r));
    r = await rpc(ada.tok, 'set_squad_invite_policy', { p_policy: 'everyone' });
    check('the squad setting takes only its two values', refused(r, 'choose every member or only admins'), said(r));
    r = await rpc(ben.tok, 'set_squad_invite_policy', { p_policy: 'admins' });
    check('only an admin changes the squad setting', refused(r, 'only a squad admin can do this') && sql(`select invite_policy from squads where id='${SUMMIT}'`) === 'members', said(r));
    r = await rpc(dov.tok, 'set_invites_from', { p_from: 'friends' });
    check('the personal setting takes only its three values', refused(r, 'choose anyone, people you follow or no one'), said(r));
    psql(`update profiles set suspended_at = now(), suspended_reason = 'test' where id='${ben.id}'`);
    r = await send(ben, h1);
    check('a suspended account cannot invite', r.status === 403 && sql(`select count(*) from squad_invites where inviter_id='${ben.id}'`) === '0', said(r));
    psql(`update profiles set suspended_at = null, suspended_reason = null where id='${ben.id}'`);
  });

  await part('rules: after a decline', async () => {
    if (status(S.dov) !== 'declined') { S.dov = await ensure(ada, SUMMIT, dov); r = await rpc(dov.tok, 'respond_squad_invite', { p_invite: S.dov, p_answer: 'decline' }); if (!ok(r)) throw new Error('decline: ' + said(r)); }
    r = await send(ada, dov);
    check('inviting again within 60 days of a decline reads the neutral sentence', refused(r, NEUTRAL), said(r));
    S.neutralDeclined = r.json && r.json.message;
    r = await send(ben, dov);
    check('whoever in the squad asks', refused(r, NEUTRAL), said(r));
    psql(`update squad_invites set responded_at = now() - interval '59 days' where id='${S.dov}'`);
    r = await send(ada, dov);
    check('still on day 59', refused(r, NEUTRAL), said(r));
    psql(`update squad_invites set responded_at = now() - interval '61 days' where id='${S.dov}'`);
    const had = notes(dov.id, `dedupe_key like 'squad-invite:%'`);
    r = await send(ada, dov);
    check('after 60 days the person can be invited again', r.status === 200 && /^[0-9a-f-]{36}$/.test(r.json || ''), said(r));
    S.dov2 = r.json;
    check('a second invite from the same squad arrives without a second notification', had === 1 && notes(dov.id, `dedupe_key like 'squad-invite:%'`) === 1, `${had} → ${notes(dov.id, `dedupe_key like 'squad-invite:%'`)}`);
    r = await send(ada, dov);
    check('one open invite per person per squad', refused(r, 'that person already has an open invite to your squad'), said(r));
    r = await send(ben, dov);
    check('whoever sends it', refused(r, 'that person already has an open invite to your squad'), said(r));
    r = await rpc(dov.tok, 'respond_squad_invite', { p_invite: S.dov, p_answer: 'join' });
    check('an invite that was declined cannot be accepted later', refused(r, NOT_OPEN) && members(SUMMIT) === Number(sql(`select count(*) from squad_members where squad_id='${SUMMIT}' and user_id <> '${dov.id}'`)), said(r));
  });

  await part('rules: five open invites', async () => {
    clearOpen(SUMMIT);
    const ids = [];
    for (const h of [h1, h2, h3, h4]) { r = await send(ada, h); ids.push(r.json); }
    r = await send(ben, h5); ids.push(r.json);
    check('five invites can be open at once', ids.every((id) => /^[0-9a-f-]{36}$/.test(id || '')) && sql(`select count(*) from squad_invites where squad_id='${SUMMIT}' and status='open'`) === '5', said(r));
    r = await send(ada, h6);
    check('the sixth is refused, with the reason', refused(r, CAP), said(r));
    r = await send(ben, h6);
    check('the limit is the squad’s, not each member’s', refused(r, CAP), said(r));
    r = await rpc(ada.tok, 'my_squad_invites');
    check('the squad sees how many are open', r.json && r.json.squad.open === 5 && r.json.squad.max_open === 5 && r.json.squad.can_invite === true && r.json.squad.is_admin === true, JSON.stringify(r.json && r.json.squad));
    check('an admin sees the open invites others sent', r.json && r.json.team.length === 1 && r.json.team[0].id === ids[4] && r.json.team[0].inviter_name === 'Ben' && r.json.team[0].name === 'Helper 5', JSON.stringify(r.json && r.json.team));
    r = await rpc(ben.tok, 'my_squad_invites');
    check('a plain member sees only their own', r.json && r.json.team.length === 0 && r.json.sent.length === 1 && r.json.sent[0].id === ids[4] && r.json.squad.is_admin === false, JSON.stringify(r.json && { team: r.json.team, sent: r.json.sent.length }));
    await ada.page.goto(B + '/squad?tab=members');
    check('the admin’s page lists the squad’s other open invites', await present(ada.page, `ul[data-team-invites] li[data-team-invite="${ids[4]}"] button[data-cancel-invite]`));

    // taking one back
    check('the invited person was told once', notes(h1.id, `dedupe_key='squad-invite:${ids[0]}'`) === 1);
    r = await rpc(ben.tok, 'cancel_squad_invite', { p_invite: ids[0] });
    check('a member cannot take back someone else’s invite', refused(r, NOT_OPEN) && status(ids[0]) === 'open', said(r));
    r = await rpc(eve.tok, 'cancel_squad_invite', { p_invite: ids[0] });
    check('nor can an admin of another squad', refused(r, NOT_OPEN) && status(ids[0]) === 'open', said(r));
    await ada.page.locator(`li[data-sent-invite="${ids[0]}"] button[data-cancel-invite]`).click();
    check('the sender takes an invite back from the page', await until(() => status(ids[0]) === 'cancelled'), status(ids[0]));
    check('its notification is removed with it', notes(h1.id, `dedupe_key='squad-invite:${ids[0]}'`) === 0 && notes(h1.id) === 0);
    check('and the row leaves the sender’s list', await until(async () => (await ada.page.locator(`li[data-sent-invite="${ids[0]}"]`).count()) === 0, 10000));
    r = await send(ada, h6);
    check('which frees a place for another', r.status === 200, said(r));
    r = await rpc(ada.tok, 'cancel_squad_invite', { p_invite: ids[4] });
    check('an admin can take back a member’s invite', ok(r) && status(ids[4]) === 'cancelled', said(r));
    r = await rpc(ada.tok, 'cancel_squad_invite', { p_invite: ids[4] });
    check('taking back twice is refused', refused(r, NOT_OPEN), said(r));
    r = await send(ada, h1);
    check('someone whose invite was taken back can be invited again', r.status === 200, said(r));
    check('quietly: no second notification', notes(h1.id) === 0, notes(h1.id));
    r = await rpc(ada.tok, 'my_squad_invites');
    check('an invite that was taken back is not listed as sent', r.json && !r.json.sent.some((i) => i.id === ids[0]) && !/cancel/i.test(r.text), r.text.slice(0, 200));
  });

  await part('rules: a full squad, and someone already in a squad', async () => {
    clearOpen(SUMMIT); age(SUMMIT, dov);
    psql(`delete from squad_invite_mutes where user_id='${dov.id}'; update profiles set invites_from='anyone' where id='${dov.id}'`);
    S.dov2 = await ensure(ada, SUMMIT, dov);
    const room = 15 - members(SUMMIT);
    psql(`insert into squad_members (squad_id, user_id) values ${fillers.slice(0, room).map((f) => `('${SUMMIT}', '${f.id}')`).join(', ')}`);
    check('fixture: the squad has 15 members', members(SUMMIT) === 15, members(SUMMIT));
    r = await send(ada, h7);
    check('a full squad cannot invite', refused(r, 'this squad is full'), said(r));
    r = await rpc(dov.tok, 'respond_squad_invite', { p_invite: S.dov2, p_answer: 'join' });
    check('and an open invite to it cannot be accepted', refused(r, 'this squad is full') && sql(`select count(*) from squad_members where user_id='${dov.id}'`) === '0' && status(S.dov2) === 'open', said(r));
    await dov.page.goto(B + `/squad/invites/${S.dov2}`); await shown(dov.page, '[data-invite-detail="open"]');
    check('the invite page says the squad is full', await present(dov.page, '[data-squad-full]'));
    psql(`delete from squad_members where squad_id='${SUMMIT}' and user_id in (${fillers.map((f) => `'${f.id}'`).join(', ')})`);

    r = await send(ada, eve);
    check('someone in another squad can still be invited', r.status === 200, said(r));
    S.eve = r.json;
    r = await rpc(eve.tok, 'respond_squad_invite', { p_invite: S.eve, p_answer: 'join' });
    check('but cannot join a second squad', refused(r, 'you are already in a squad') && sql(`select squad_id from squad_members where user_id='${eve.id}'`) === RIDGE && status(S.eve) === 'open', said(r));
    await eve.page.goto(B + `/squad/invites/${S.eve}`); await shown(eve.page, '[data-invite-detail="open"]');
    check('their invite page says so instead of offering to join', await present(eve.page, '[data-already-in-squad]') && (await eve.page.locator('button[data-answer="join"]').count()) === 0);
    check('and points to where they can leave their squad', (await eve.page.locator('[data-already-in-squad] a[href="/squad?tab=members"]').count()) >= 1 && /Ridge Runners/.test(await eve.page.locator('[data-already-in-squad]').innerText()), await eve.page.locator('[data-already-in-squad]').innerText().catch(() => ''));
    await eve.page.goto(B + '/squad');
    check('a member of a squad sees invites on their squad page too', await present(eve.page, `[data-received-invites] li[data-received-invite="${S.eve}"]`));
    r = await rpc(eve.tok, 'respond_squad_invite', { p_invite: S.eve, p_answer: 'decline' });
    check('they can still decline it', ok(r) && status(S.eve) === 'declined', said(r));
  });

  // ───────────────────────────── 6. the invited person is in control ─────────────────────────────
  const neutrals = {};
  await part('control: who may invite me', async () => {
    psql(`delete from squad_invites where invitee_id='${dov.id}' and squad_id='${RIDGE}'; delete from squad_invite_mutes where user_id='${dov.id}'; delete from follows where follower_id='${dov.id}' or followed_id='${dov.id}'; update profiles set invites_from='anyone' where id='${dov.id}'`);
    const page = dov.page, total = allNotes();
    await page.goto(B + '/profile'); await page.locator('#invites').evaluate((d) => (d.open = true)); await shown(page, '#invites #invites-from');
    check('the profile has an invites card, set to "anyone"', (await page.inputValue('#invites-from')) === 'anyone');
    await page.selectOption('#invites-from', 'no_one');
    check('choosing "no one" is saved at once', await until(() => sql(`select invites_from from profiles where id='${dov.id}'`) === 'no_one') && await present(page, '[data-invites-saved]'), sql(`select invites_from from profiles where id='${dov.id}'`) + ' ' + (await page.locator('#invites').innerText()).slice(-200));
    r = await send(eve, dov);
    check('then nobody can invite them, and the sender reads the neutral sentence', refused(r, NEUTRAL), said(r));
    neutrals['invites off'] = r.json && r.json.message;
    await page.goto(B + '/profile'); await page.locator('#invites').evaluate((d) => (d.open = true)); await shown(page, '#invites-from');
    check('the choice is still there after a reload', (await page.inputValue('#invites-from')) === 'no_one');
    await page.selectOption('#invites-from', 'following');
    check('choosing "people I follow" is saved', await until(() => sql(`select invites_from from profiles where id='${dov.id}'`) === 'following'));
    r = await send(eve, dov);
    check('someone they do not follow reads the same sentence', refused(r, NEUTRAL), said(r));
    neutrals['not followed'] = r.json && r.json.message;
    await rpc(eve.tok, 'set_follow', { p_user: dov.id, p_follow: true });
    r = await send(eve, dov);
    check('following them does not open the door', refused(r, NEUTRAL), said(r));
    r = await rpc(dov.tok, 'set_follow', { p_user: eve.id, p_follow: true });
    r = await send(eve, dov);
    check('someone they follow can invite them', r.status === 200, said(r));
    S.eveDov = r.json;
    check('the refused attempts left no trace for either side', sql(`select count(*) from squad_invites where squad_id='${RIDGE}' and invitee_id='${dov.id}'`) === '1' && allNotes() === total + 3, `${total} → ${allNotes()}`); // a follow each way… and the one invite
    r = await rpc(dov.tok, 'set_invites_from', { p_from: 'anyone' });
    check('the setting can be put back', ok(r) && sql(`select invites_from from profiles where id='${dov.id}'`) === 'anyone', said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: dov.username });
    psql(`update profiles set invites_from='no_one' where id='${dov.id}'`);
    const r2 = await rpc(ada.tok, 'squad_invite_candidates', { p_query: dov.username });
    psql(`update profiles set invites_from='anyone' where id='${dov.id}'`);
    check('search never tells whether a person takes invites', r.status === 200 && r.text === r2.text && r.json.length === 1, `${r.text} / ${r2.text}`);
  });

  await part('control: don’t invite me again', async () => {
    age(SUMMIT, dov); psql(`delete from squad_invite_mutes where user_id='${dov.id}'; update profiles set invites_from='anyone' where id='${dov.id}'`);
    S.dov2 = await ensure(ada, SUMMIT, dov);
    const page = dov.page, total = allNotes();
    await page.goto(B + `/squad/invites/${S.dov2}`); await shown(page, 'button[data-answer="decline"]');
    await page.locator('button[data-answer="decline"]').click(); await shown(page, '[data-decline-confirm] #invite-mute');
    await page.locator('#invite-mute').check(); await page.locator('button[data-confirm-decline]').click(); await onSquad(page);
    check('declining with "don’t invite me again" remembers the person', status(S.dov2) === 'declined' && sql(`select muted_id from squad_invite_mutes where user_id='${dov.id}'`) === ada.id, sql(`select count(*) from squad_invite_mutes`));
    check('nobody is told', allNotes() === total, `${total} → ${allNotes()}`);
    age(SUMMIT, dov); // the 60 days are over: only the personal choice is left
    r = await send(ada, dov);
    check('that person reads the neutral sentence from then on', refused(r, NEUTRAL), said(r));
    neutrals['stopped by the person'] = r.json && r.json.message;
    psql(`delete from squad_invites where squad_id='${RIDGE}' and invitee_id='${dov.id}'`);
    r = await send(eve, dov);
    check('a member of another squad can still invite them', r.status === 200, said(r));
    r = await rpc(ada.tok, 'my_squad_invites');
    check('the sender cannot see that they were stopped', !/mute|declin|block/i.test(r.text), r.text.slice(0, 200));
    r = await rpc(dov.tok, 'my_invite_settings');
    check('only the person sees who they stopped', r.status === 200 && r.json.from === 'anyone' && r.json.muted.length === 1 && r.json.muted[0].id === ada.id && Object.keys(r.json.muted[0]).sort().join(',') === 'id,name,username', r.text);
    r = await rpc(ada.tok, 'my_invite_settings');
    check('the other side’s settings show nothing of it', r.status === 200 && r.json.muted.length === 0, r.text);

    await page.goto(B + '/profile'); await page.locator('#invites').evaluate((d) => (d.open = true)); await shown(page, '#invites');
    check('the profile lists who was stopped', await present(page, `ul[data-muted-inviters] li[data-muted="${ada.username}"] button[data-allow-again]`) && /Ada/.test(await page.locator(`li[data-muted="${ada.username}"]`).innerText()));
    await page.locator(`li[data-muted="${ada.username}"] button[data-allow-again]`).click();
    check('"allow again" lifts it', await until(() => sql(`select count(*) from squad_invite_mutes where user_id='${dov.id}'`) === '0') && await until(async () => (await page.locator(`li[data-muted="${ada.username}"]`).count()) === 0, 10000));
    r = await send(ada, dov);
    check('and that person can invite them again', r.status === 200, said(r));
    r = await rpc(ben.tok, 'allow_invites_from', { p_user: ada.id });
    check('nobody can lift someone else’s choice', ok(r)); // it only ever touches the caller's own rows
  });

  await part('control: one sentence for every reason', async () => {
    clearOpen(SUMMIT);
    r = await send(ada, fay); neutrals['outside the community'] = r.json && r.json.message;
    check('someone outside the community: the neutral sentence', refused(r, NEUTRAL), said(r));
    r = await send(ada, '00000000-0000-4000-8000-000000000000'); neutrals['nobody'] = r.json && r.json.message;
    check('an id that is nobody: the neutral sentence', refused(r, NEUTRAL), said(r));
    psql(`insert into blocks (blocker_id, blocked_id) values ('${h7.id}', '${ada.id}') on conflict do nothing`);
    r = await send(ada, h7); neutrals['blocked the sender'] = r.json && r.json.message;
    check('someone who blocked the sender: the neutral sentence', refused(r, NEUTRAL), said(r));
    psql(`update profiles set suspended_at = now(), suspended_reason = 'test' where id='${h8.id}'`);
    r = await send(ada, h8); neutrals['suspended'] = r.json && r.json.message;
    check('a suspended account: the neutral sentence', refused(r, NEUTRAL), said(r));
    psql(`update profiles set suspended_at = null, suspended_reason = null where id='${h8.id}'`);
    psql(`update profiles set invites_from='no_one' where id='${h9.id}'`);
    r = await send(ada, h9); neutrals['invites off (again)'] = r.json && r.json.message;
    if (S.neutralDeclined) neutrals['declined within 60 days'] = S.neutralDeclined;
    const distinct = [...new Set(Object.values(neutrals))];
    check('the sentence is the same, letter for letter, in every case', distinct.length === 1 && distinct[0] === NEUTRAL && Object.keys(neutrals).length >= 7, JSON.stringify(neutrals));
    check('none of those attempts saved an invite or told anyone', sql(`select count(*) from squad_invites where invitee_id in ('${fay.id}', '${h7.id}', '${h8.id}', '${h9.id}')`) === '0' && notes(fay.id) + notes(h7.id) + notes(h8.id) + notes(h9.id) === 0);
    // and on the page, as a sentence
    psql(`update profiles set invites_from='no_one' where id='${ivo.id}'`);
    const page = ada.page;
    await page.goto(B + '/squad/invite?to=' + ivo.username); await shown(page, 'form[data-invite-form]');
    if (!(await present(page, `[data-invite-chosen="${ivo.username}"]`, 5000))) { await page.fill('#invite-search', ivo.username); await shown(page, `button[data-candidate="${ivo.username}"]`, 15000); await page.locator(`button[data-candidate="${ivo.username}"]`).first().click(); }
    await page.fill('#invite-reason', REASON); await page.locator('button[data-send-invite]').click();
    check('the form shows it as a plain sentence', await present(page, '[data-invite-error]', 15000) && (await page.locator('[data-invite-error]').innerText()).trim() === 'This person isn’t taking invites right now.' && (await page.locator('[data-invite-error]').getAttribute('role')) === 'alert', await page.locator('[data-invite-error]').innerText().catch(() => ''));
    psql(`update profiles set invites_from='anyone' where id='${ivo.id}'`);
  });

  // ───────────────────────────── 7. only admins may invite ─────────────────────────────
  await part('squad setting: only admins invite', async () => {
    clearOpen(SUMMIT);
    const page = ada.page;
    await page.goto(B + '/squad?tab=members'); await shown(page, '#invite-policy');
    check('the admin sees who may invite: every member', (await page.inputValue('#invite-policy')) === 'members');
    await page.selectOption('#invite-policy', 'admins');
    check('choosing "only admins" is saved at once', await until(() => sql(`select invite_policy from squads where id='${SUMMIT}'`) === 'admins') && await present(page, '[data-policy-saved]'), sql(`select invite_policy from squads where id='${SUMMIT}'`) + ' ' + (await page.locator('[data-invite-card]').innerText()).slice(-200));
    r = await send(ben, h2);
    check('a plain member’s invite is then refused', refused(r, 'only admins can invite to this squad'), said(r));
    r = await rpc(ben.tok, 'my_squad_invites');
    check('and they are told they cannot invite', r.json && r.json.squad.can_invite === false && r.json.squad.policy === 'admins', JSON.stringify(r.json && r.json.squad));
    await ben.page.goto(B + '/squad/invite');
    check('their invite page says so', await present(ben.page, '[data-invite-unavailable]') && (await ben.page.locator('button[data-send-invite]').count()) === 0);
    await ben.page.goto(B + '/squad?tab=members'); await shown(ben.page, 'main'); await sleep(800);
    check('a plain member has no such setting', (await ben.page.locator('#invite-policy').count()) === 0);
    r = await send(ada, h2);
    check('an admin can still invite', r.status === 200, said(r));
    r = await rest(ben.tok, 'PATCH', `squads?id=eq.${SUMMIT}`, { invite_policy: 'members' });
    check('the setting cannot be changed around the function', sql(`select invite_policy from squads where id='${SUMMIT}'`) === 'admins', said(r));
    r = await rpc(ada.tok, 'set_squad_invite_policy', { p_policy: 'members' });
    check('the admin puts it back', ok(r) && sql(`select invite_policy from squads where id='${SUMMIT}'`) === 'members', said(r));
    r = await send(ben, h3);
    check('and members can invite again', r.status === 200, said(r));
    await fay.page.goto(B + '/squad/invite');
    check('someone with no squad is told they cannot invite yet', await present(fay.page, '[data-invite-unavailable]') && (await fay.page.locator('button[data-send-invite]').count()) === 0);
  });

  // ───────────────────────────── 8. an invite that runs out ─────────────────────────────
  await part('expiry', async () => {
    clearOpen(SUMMIT); psql(`delete from squad_invites where invitee_id='${ivo.id}'; delete from notifications where user_id='${ivo.id}'`);
    r = await send(ada, ivo);
    if (r.status !== 200) throw new Error('send: ' + said(r));
    const id = r.json;
    psql(`update squad_invites set created_at = now() - interval '29 days' where id='${id}'`);
    r = await rpc(ivo.tok, 'squad_invite_detail', { p_invite: id });
    check('on day 29 the invite is still open', r.json && r.json.state === 'open', r.text.slice(0, 80));
    psql(`update squad_invites set created_at = now() - interval '31 days' where id='${id}'`);
    const total = allNotes();
    const page = ivo.page;
    await page.goto(B + `/squad/invites/${id}`);
    check('after 30 days the person finds it closed', await present(page, '[data-invite-detail="closed"]') && (await page.locator('button[data-answer]').count()) === 0);
    check('the closed page shows nothing of the squad', (await page.locator('[data-squad-preview]').count()) === 0 && (await page.locator('[data-invite-reason]').count()) === 0);
    await page.goto(B + '/squad'); await shown(page, '#squad-name');
    check('and it is no longer in their list', (await page.locator(`li[data-received-invite="${id}"]`).count()) === 0);
    r = await rpc(ivo.tok, 'respond_squad_invite', { p_invite: id, p_answer: 'join' });
    check('it cannot be accepted any more', refused(r, NOT_OPEN) && sql(`select count(*) from squad_members where user_id='${ivo.id}'`) === '0', said(r));
    await ada.page.goto(B + '/squad?tab=members');
    check('the sender sees "closed", the same as after a decline', await present(ada.page, `li[data-sent-invite="${id}"][data-state="closed"]`));
    check('running out told nobody', allNotes() === total && notes(ada.id, `created_at > now() - interval '5 seconds' and title not like '%joined%'`) === 0, `${total} → ${allNotes()}`);
    check('and it no longer counts against the squad’s five', status(id) === 'expired' && (await rpc(ada.tok, 'my_squad_invites')).json.squad.open === 0);
    // an invite from someone who has left the squad is over too
    r = await send(ben, h4); const left = r.json;
    psql(`delete from squad_members where user_id='${ben.id}'`);
    r = await rpc(ada.tok, 'my_squad_invites');
    check('an invite from someone who left the squad is closed', status(left) === 'expired', `${status(left)} ${said(r)}`);
    psql(`insert into squad_members (squad_id, user_id) values ('${SUMMIT}', '${ben.id}')`);
  });

  // ───────────────────────────── 10. nobody else can read or answer an invite ─────────────────────────────
  await part('security', async () => {
    psql(`delete from squad_invites where invitee_id='${ivo.id}'; update profiles set invites_from='anyone' where id='${ivo.id}'`);
    r = await send(eve, ivo);
    if (r.status !== 200) throw new Error('send: ' + said(r));
    const id = r.json;
    const snapshot = () => sql(`select status || '|' || coalesce(later_at::text, '') || '|' || reason from squad_invites where id='${id}'`);
    const was = snapshot();
    for (const [who, label] of [[ben, 'a member of another squad'], [ada, 'an admin of another squad'], [fay, 'someone with no squad'], [eve, 'even its sender']]) {
      r = await rpc(who.tok, 'squad_invite_detail', { p_invite: id });
      check(`${label} cannot open the invite`, r.status === 200 && r.json === null, said(r));
    }
    for (const answer of ['join', 'later', 'decline']) {
      r = await rpc(ben.tok, 'respond_squad_invite', { p_invite: id, p_answer: answer, p_mute: true });
      check(`a third person cannot answer it (${answer})`, refused(r, NOT_OPEN) && snapshot() === was, said(r));
    }
    r = await rpc(ivo.tok, 'cancel_squad_invite', { p_invite: id });
    check('the invited person cannot "take it back"', refused(r, NOT_OPEN) && snapshot() === was, said(r));
    r = await rpc(ada.tok, 'cancel_squad_invite', { p_invite: id });
    check('nor an admin of a different squad', refused(r, NOT_OPEN) && snapshot() === was, said(r));
    check('none of that muted anyone', sql(`select count(*) from squad_invite_mutes where user_id='${ben.id}'`) === '0');
    for (const table of ['squad_invites', 'squad_invite_mutes']) {
      for (const [who, label] of [[ben, 'a stranger'], [eve, 'the sender'], [ivo, 'the invited person']]) {
        r = await rest(who.tok, 'GET', `${table}?select=*`);
        check(`${table} cannot be read directly by ${label}`, r.status >= 400 || r.text.trim() === '[]', said(r));
      }
    }
    r = await rest(ben.tok, 'POST', 'squad_invites', { squad_id: SUMMIT, inviter_id: ben.id, invitee_id: ivo.id, reason: 'Written straight into the table.' });
    check('an invite cannot be written into the table', r.status >= 400 && sql(`select count(*) from squad_invites where reason like 'Written straight%'`) === '0', said(r));
    r = await rest(ivo.tok, 'PATCH', `squad_invites?id=eq.${id}`, { status: 'accepted' });
    check('nor changed there', snapshot() === was && (r.status >= 400 || r.text.trim() === '[]'), said(r));
    r = await rest(eve.tok, 'DELETE', `squad_invites?id=eq.${id}`);
    check('nor deleted there', snapshot() === was, said(r));
    r = await rest(ben.tok, 'POST', 'squad_invite_mutes', { user_id: ivo.id, muted_id: eve.id });
    check('nobody can stop invites on someone else’s behalf', r.status >= 400 && sql(`select count(*) from squad_invite_mutes where user_id='${ivo.id}'`) === '0', said(r));
    r = await rest(ben.tok, 'PATCH', `profiles?id=eq.${ivo.id}`, { invites_from: 'no_one' });
    check('or change someone else’s setting', sql(`select invites_from from profiles where id='${ivo.id}'`) === 'anyone', said(r));
    r = await rpc(ben.tok, 'close_stale_squad_invites', { p_squad: RIDGE, p_user: ivo.id });
    check('the housekeeping function is not open to members', r.status >= 400 && snapshot() === was, said(r));
    r = await rpc(ben.tok, 'notify', { p_user: ivo.id, p_type: 'squad_activity', p_title: 'Eve invited you to their squad', p_body: '', p_link: '/squad', p_dedupe: 'forged' });
    check('an invite notification cannot be forged', r.status >= 400 && notes(ivo.id, `dedupe_key='forged'`) === 0, said(r));
    const calls = [['squad_invite_candidates', { p_query: 'ad' }], ['send_squad_invite', { p_user: ivo.id, p_reason: REASON }], ['cancel_squad_invite', { p_invite: id }], ['set_squad_invite_policy', { p_policy: 'admins' }], ['my_squad_invites', {}],
      ['squad_invite_detail', { p_invite: id }], ['respond_squad_invite', { p_invite: id, p_answer: 'join' }], ['my_invite_settings', {}], ['set_invites_from', { p_from: 'no_one' }], ['allow_invites_from', { p_user: eve.id }], ['squad_welcome', {}], ['finish_squad_welcome', {}]];
    const answers = [];
    for (const [fn, args] of calls) { r = await rpc(null, fn, args); answers.push(`${fn}:${r.status}`); }
    check('a visitor who is not signed in can call none of it', answers.every((a) => /:(401|403|404)$/.test(a)) && snapshot() === was, answers.join(' '));
    for (const table of ['squad_invites', 'squad_invite_mutes']) { r = await rest(null, 'GET', `${table}?select=*`); check(`a visitor cannot read ${table}`, r.status >= 400 || r.text.trim() === '[]', said(r)); }
    const anon = await browser.newContext();
    const out = await anon.newPage();
    await out.goto(B + `/squad/invites/${id}`); await out.waitForLoadState('domcontentloaded');
    check('the invite page asks a visitor to sign in', /\/login/.test(out.url()) && !(await out.locator('[data-invite-detail]').count()), out.url());
    await anon.close();
    await ben.page.goto(B + `/squad/invites/${id}`); await ben.page.waitForLoadState('domcontentloaded'); await sleep(1200);
    const bens = await ben.page.locator('body').innerText();
    check('someone else who opens the address sees nothing of it', (await ben.page.locator('[data-invite-detail="open"]').count()) === 0 && !/Ridge Runners/.test(bens) && !bens.includes(REASON), bens.slice(0, 160).replace(/\n+/g, ' / '));
    clearOpen(RIDGE);
  });

  // ───────────────────────────── 12. what search gives away ─────────────────────────────
  await part('search privacy', async () => {
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: fay.username });
    check('a member outside the community is not found by username', r.status === 200 && r.json.length === 0, said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: 'Fa' });
    check('nor by name', r.status === 200 && !r.json.some((c) => c.id === fay.id), said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: 'hx29' });
    check('search returns eight people at most', r.status === 200 && r.json.length === 8, r.json && r.json.length);
    check('each result carries only the documented fields', r.json.every((c) => Object.keys(c).sort().join(',') === 'avatar_url,display_name,following,follows_me,frame,id,in_squad,invited,level,username'), Object.keys(r.json[0] || {}).join(','));
    check('no email, XP, settings or mission among them', !/email|"xp"|invites_from|mission|bio|suspend/i.test(r.text));
    check('someone who blocked the searcher is not found', !r.json.some((c) => c.id === h7.id) && (await rpc(ada.tok, 'squad_invite_candidates', { p_query: h7.username })).json.length === 0);
    check('filler members outside the community are not found', (await rpc(ada.tok, 'squad_invite_candidates', { p_query: 'Filler' })).json.length === 0);
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: 'h' });
    check('one letter is not a search', r.status === 200 && r.json.length === 0, said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: "%' or 1=1 --" });
    check('odd search text is just text', r.status === 200 && r.json.length === 0, said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: '%%' });
    check('wildcards match nobody', r.status === 200 && r.json.length === 0, said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: '@' + dov.username.toUpperCase() });
    check('a name can be typed with @ and in capitals', r.status === 200 && r.json.length === 1 && r.json[0].id === dov.id, said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: 'Do' });
    check('a person is found by the start of their name too', r.status === 200 && r.json.some((c) => c.id === dov.id), said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: '' });
    check('with no text: only people tied by a follow', r.status === 200 && r.json.length === 1 && r.json[0].id === cleo.id && r.json[0].following === true && r.json[0].follows_me === true && r.json[0].in_squad === true, said(r));
    r = await rpc(ada.tok, 'squad_invite_candidates', { p_query: ada.username });
    check('the searcher is never among the results', r.status === 200 && r.json.length === 0, said(r));
    r = await rpc(fay.tok, 'squad_invite_candidates', { p_query: 'hx29' });
    check('someone with no squad gets no list of people', r.status === 200 && r.json.length === 0, said(r));
  });

  // ───────────────────────────── 13. Portuguese, the phone, both themes ─────────────────────────────
  const ENGLISH = /\b(invite[sd]?|inviting|squads?|send|search|reason|decline|not now|join|someone|anyone|no one|people you follow|allow again|members?)\b/i;
  const INVITE_PT = /convi[dt]/i, SQUAD_PT = /equipa/i;
  const leftover = (text) => (text.match(new RegExp(`.{0,25}${ENGLISH.source}.{0,25}`, 'i')) || [''])[0].replace(/\n+/g, ' / ');
  await part('Portuguese', async () => {
    psql(`delete from squad_invites where invitee_id='${ivo.id}'; delete from squad_invite_mutes where user_id='${ivo.id}'; update profiles set invites_from='anyone' where id='${ivo.id}'`);
    clearOpen(RIDGE);
    const sender = await open('pt-PT'); const page = sender.page;
    page.on('pageerror', (e) => errors.push(`pt sender PAGEERROR ${e.message}`));
    await signIn(page, eve.email);
    await page.goto(B + '/squad/invite'); await shown(page, 'form[data-invite-form]');
    await page.fill('#invite-search', ivo.username); await shown(page, `button[data-candidate="${ivo.username}"]`, 15000);
    let text = await page.locator('main').innerText();
    check('the invite form is in Portuguese: "convite", "equipa"', INVITE_PT.test(text) && SQUAD_PT.test(text), text.slice(0, 200).replace(/\n+/g, ' / '));
    check('with nothing left in English', !ENGLISH.test(text), leftover(text));
    check('European Portuguese: "equipa", never "equipe" or "você"', !/\bequipe\b|\bvocê\b/i.test(text));
    await page.locator(`button[data-candidate="${ivo.username}"]`).first().click(); await shown(page, `[data-invite-chosen="${ivo.username}"]`);
    await page.fill('#invite-reason', 'Olá');
    if (!(await page.locator('button[data-send-invite]').isDisabled())) { await page.locator('button[data-send-invite]').click(); if (await present(page, '[data-invite-error]', 5000)) { const e = await page.locator('[data-invite-error]').innerText(); check('a refused reason is explained in Portuguese', !ENGLISH.test(e) && /\b10\b/.test(e), e); } }
    await page.locator('button[data-starter]').first().click().catch(() => undefined);
    const starter = await page.inputValue('#invite-reason');
    check('the starters are Portuguese', starter.length > 0 && !/\b(the|you|your|with|and|our)\b/i.test(starter), starter);
    await page.fill('#invite-reason', 'Corres todas as manhãs. Vem subir connosco este mês!');
    await page.screenshot({ path: OUT + '29-send-pt-dark.png', fullPage: true });
    check('with no theme chosen the form follows the device, which is light here', await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme.includes('light')));
    await page.locator('button[data-send-invite]').click(); await shown(page, '[data-invite-sent]', 20000);
    text = await page.locator('[data-invite-sent]').innerText();
    check('the confirmation is Portuguese', !ENGLISH.test(text) && text.trim().length > 5, text);
    const id = openId(RIDGE, ivo);
    await page.goto(B + '/squad?tab=members'); await shown(page, `li[data-sent-invite="${id}"]`);
    text = await page.locator('[data-invite-card]').innerText();
    check('the invite card on Members is Portuguese', INVITE_PT.test(text) && !ENGLISH.test(text.replace(/Ridge Runners/g, '')), leftover(text));
    // the neutral sentence, as a Portuguese reader meets it
    psql(`update profiles set invites_from='no_one' where id='${dov.id}'; delete from squad_invites where squad_id='${RIDGE}' and invitee_id='${dov.id}'`);
    await page.goto(B + '/squad/invite?to=' + dov.username); await shown(page, 'form[data-invite-form]');
    if (!(await present(page, `[data-invite-chosen="${dov.username}"]`, 5000))) { await page.fill('#invite-search', dov.username); await shown(page, `button[data-candidate="${dov.username}"]`, 15000); await page.locator(`button[data-candidate="${dov.username}"]`).first().click(); }
    await page.fill('#invite-reason', 'Gostava muito de te ter na nossa equipa.'); await page.locator('button[data-send-invite]').click();
    const neutral = (await present(page, '[data-invite-error]', 15000)) ? (await page.locator('[data-invite-error]').innerText()).trim() : '';
    check('the neutral sentence is Portuguese', neutral.length > 10 && !ENGLISH.test(neutral) && !/taking invites|right now|person/i.test(neutral), neutral);
    psql(`update profiles set invites_from='anyone' where id='${dov.id}'`);

    const reader = await open('pt-PT'); const rp = reader.page;
    rp.on('pageerror', (e) => errors.push(`pt reader PAGEERROR ${e.message}`));
    await signIn(rp, ivo.email);
    await rp.goto(B + '/squad'); await shown(rp, `li[data-received-invite="${id}"]`);
    text = await rp.locator('[data-received-invites]').innerText();
    check('the received list is Portuguese', INVITE_PT.test(text) && !ENGLISH.test(text.replace(/Ridge Runners/g, '')), leftover(text.replace(/Ridge Runners/g, '')) || text.slice(0, 200));
    await rp.goto(B + `/squad/invites/${id}`); await shown(rp, '[data-invite-detail="open"]');
    text = (await rp.locator('main').innerText()).replace(/Ridge Runners/g, '');
    check('the invite page is Portuguese: "convite", "equipa"', INVITE_PT.test(text) && SQUAD_PT.test(text), text.slice(0, 200).replace(/\n+/g, ' / '));
    check('with nothing left in English', !ENGLISH.test(text) && !/\bequipe\b|\bvocê\b/i.test(text), leftover(text));
    check('the sharing statement is the Portuguese one', (await rp.locator('[data-sharing-statement]').innerText()).trim().length > 40 && !/Private challenges|money amounts/.test(await rp.locator('[data-sharing-statement]').innerText()), await rp.locator('[data-sharing-statement]').innerText());
    await rp.screenshot({ path: OUT + '29-detail-pt-dark.png', fullPage: true });
    await rp.locator('button[data-answer="decline"]').click(); await shown(rp, '[data-decline-confirm]');
    text = await rp.locator('[data-decline-confirm]').innerText();
    check('the decline question is Portuguese', !ENGLISH.test(text) && text.trim().length > 10, text.replace(/\n+/g, ' / '));
    await rp.goto(B + '/notifications'); await shown(rp, 'main');
    text = await rp.locator('main').innerText();
    check('the invite notification is Portuguese', INVITE_PT.test(text) && SQUAD_PT.test(text) && !/invited you to their squad|Read what they wrote/.test(text), text.slice(0, 240).replace(/\n+/g, ' / '));
    await rp.goto(B + '/profile'); await rp.locator('#invites').evaluate((d) => (d.open = true)); await shown(rp, '#invites #invites-from');
    text = await rp.locator('#invites').innerText();
    check('the profile card is Portuguese: "convite", "equipa"', INVITE_PT.test(text) && SQUAD_PT.test(text) && !ENGLISH.test(text), leftover(text) || text.slice(0, 200));

    // the phone
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'pt-PT', storageState: await reader.ctx.storageState() });
    const ph = await phone.newPage();
    await ph.addLocatorHandler(ph.locator('dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    await ph.goto(B + `/squad/invites/${id}`); await shown(ph, '[data-invite-detail="open"]'); await ph.waitForLoadState('networkidle').catch(() => undefined);
    check('phone: the invite page does not scroll sideways', (await sideways(ph)) <= 0, await sideways(ph));
    const box = await ph.locator('button[data-answer="join"]').boundingBox();
    check('phone: the answers are easy to press', !!box && box.height >= 40 && box.x >= 0 && box.x + box.width <= 391, JSON.stringify(box));
    await ph.locator('button[data-answer="decline"]').click(); await shown(ph, '[data-decline-confirm]');
    check('phone: nor with the decline question open', (await sideways(ph)) <= 0, await sideways(ph));
    await ph.screenshot({ path: OUT + '29-detail-pt-phone.png', fullPage: true });
    await ph.goto(B + '/squad'); await shown(ph, `li[data-received-invite="${id}"]`);
    check('phone: the received list does not scroll sideways', (await sideways(ph)) <= 0, await sideways(ph));
    await ph.goto(B + '/profile'); await ph.locator('#invites').evaluate((d) => (d.open = true)); await shown(ph, '#invites');
    check('phone: the profile card does not scroll sideways', (await sideways(ph)) <= 0, await sideways(ph));
    await phone.close();
    const phone2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'pt-PT', storageState: await sender.ctx.storageState() });
    const ph2 = await phone2.newPage();
    await ph2.addLocatorHandler(ph2.locator('dialog[open] button:has-text("Continuar a subir")'), async (b) => { await b.click(); });
    await ph2.goto(B + '/squad/invite'); await shown(ph2, 'form[data-invite-form]');
    await ph2.fill('#invite-search', 'hx29'); await shown(ph2, 'ul[data-invite-results] button[data-candidate]', 15000); await ph2.waitForLoadState('networkidle').catch(() => undefined);
    check('phone: the invite form does not scroll sideways, with results listed', (await sideways(ph2)) <= 0, await sideways(ph2));
    await ph2.locator('ul[data-invite-results] button[data-candidate]').first().click(); await shown(ph2, '[data-invite-chosen]');
    await ph2.fill('#invite-reason', 'Umapalavramuitocompridasemespaçosquepodiaempurrarapáginaparaolado'.repeat(2) + ' e mais algumas palavras.');
    check('phone: nor with a person chosen and a long reason', (await sideways(ph2)) <= 0, await sideways(ph2));
    await ph2.screenshot({ path: OUT + '29-send-pt-phone.png', fullPage: true });
    await ph2.goto(B + '/squad?tab=members'); await shown(ph2, '[data-invite-card]');
    check('phone: the invite card on Members does not scroll sideways', (await sideways(ph2)) <= 0, await sideways(ph2));
    await phone2.close();

    // the light theme
    const light = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: 'pt-PT', storageState: await reader.ctx.storageState() });
    await light.addCookies([{ name: 'ascend_theme', value: 'light', url: B }]);
    const lp = await light.newPage();
    await lp.goto(B + `/squad/invites/${id}`); await shown(lp, '[data-invite-detail="open"]');
    check('the invite page follows the light theme', await lp.evaluate(() => getComputedStyle(document.documentElement).colorScheme.includes('light')));
    const contrast = await lp.locator('[data-invite-reason]').evaluate((el) => { const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const k = /^(color|oklab|oklch|lab)\(/.test(c) ? 1 : 255; return /^(oklab|oklch|lab)\(/.test(c) ? m[0] / (c.startsWith('lab') ? 100 : 1) : (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / k; }; let bg = el; const faint = (c) => { const m = /\/\s*([\d.]+)\)$/.exec(c) || /^rgba\([^)]*,\s*([\d.]+)\)$/.exec(c); return !!m && Number(m[1]) < 0.5; }; while (bg && (/rgba?\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(bg).backgroundColor) || faint(getComputedStyle(bg).backgroundColor))) bg = bg.parentElement; return Math.abs(lum(getComputedStyle(el).color) - lum(getComputedStyle(bg || document.body).backgroundColor)); });
    check('and the reason is readable on it', contrast > 0.35, contrast);
    await lp.screenshot({ path: OUT + '29-detail-pt-light.png', fullPage: true });
    await light.close();

    // closed, in Portuguese
    r = await rpc(eve.tok, 'cancel_squad_invite', { p_invite: id });
    await rp.goto(B + `/squad/invites/${id}`); await shown(rp, '[data-invite-detail="closed"]');
    text = (await rp.locator('main').innerText()).replace(/Ridge Runners/g, '');
    check('an invite that is over says so in Portuguese', INVITE_PT.test(text) && !ENGLISH.test(text), leftover(text) || text.slice(0, 160));
    check('the invite that was taken back left no notification behind', notes(ivo.id, `dedupe_key='squad-invite:${id}'`) === 0);
    await sender.ctx.close(); await reader.ctx.close();
  });

  // ───────────────────────────── the whole run ─────────────────────────────
  check('from first to last, nobody earned anything from an invite', earned(ada) === before.ada && earned(cleo) === before.cleo && earned(gus) === before.gus && earned(ben) === before.ben, `${earned(ada)} ${earned(cleo)} ${earned(gus)} ${earned(ben)}`);
  const kinds = sql(`select coalesce(string_agg(distinct title, ' | '), '') from notifications where title ~ 'invit|joined your squad' and title !~ '^(Ada|Ben|Eve) invited you to their squad$' and title !~ '^(Cleo|Gus) joined your squad$'`);
  check('the only notifications about invites are "invited you" and "joined your squad"', kinds === '' && sql(`select count(*) from notifications where title ~* 'declin|not now|expired|closed|cancel'`) === '0', kinds);
  check('each invite told its person at most once', sql(`select coalesce(max(n), 0) from (select count(*) n from notifications where dedupe_key like 'squad-invite:%' group by user_id, dedupe_key) x`) <= '1');
  check('one person, one squad: nobody ended up in two', sql(`select count(*) from (select user_id from squad_members group by user_id having count(*) > 1) x`) === '0');
  check('no page errors', errors.length === 0, errors.join(' | '));

  console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join(' ')); process.exit(1); });
