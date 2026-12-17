const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const B = 'http://127.0.0.1:3000';
const psql = (sql) => execSync(`PGPASSWORD=postgres psql -h 127.0.0.1 -U postgres -d postgres -tA -v ON_ERROR_STOP=1`, { input: sql }).toString().trim();
let fails = 0;
const check = (n, c, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); if (!c) fails++; };
const stamp = Date.now();
(async () => {
  const browser = await chromium.launch();

  const errors = [];
  async function person(tag, display) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(tag + ' PAGEERROR ' + e.message));
    const email = `p5${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}', xp = 950 where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    return { ctx, page, email, id, display };
  }
  const a = await person('a', 'Alex'), b = await person('b', 'Bea');
  const page = a.page;
  await page.goto(B + '/squad'); await page.waitForSelector('#squad-name');
  await page.fill('#squad-name', 'Coached ' + stamp); await page.click('button:has-text("Create squad")'); await page.waitForSelector('h1:has-text("Coached")');
  await page.goto(B + '/squad?tab=members'); await page.waitForSelector('#invite-link');
  const link = await page.inputValue('#invite-link');
  await b.page.goto(link); await b.page.waitForSelector('button:has-text("Join squad")'); await b.page.click('button:has-text("Join squad")'); await b.page.waitForSelector('h1:has-text("Coached")');

  // ── coach chat (built-in coach: the AI account has no credit)
  await page.goto(B + '/coach'); await page.waitForSelector('text=Ask me anything about your climb');
  check('send disabled when empty', await page.locator('button[aria-label="Send message"]').isDisabled());
  await page.click('button:has-text("What should I focus on this week?")');
  await page.waitForSelector('[data-role=assistant]', { timeout: 60000 });
  const r1 = await page.locator('[data-role=assistant]').first().innerText();
  check('focus reply uses real data', r1.includes('focus') && /Nothing is running|lowest pillar/.test(r1), r1.slice(0, 160).replace(/\n/g, ' '));
  check('built-in notice shown', await page.locator('text=the built-in coach is answering').isVisible());
  check('url carries conversation', /\/coach\?c=[0-9a-f-]{36}/.test(page.url()));
  // ── the message box: grows with the text, Shift+Enter makes a line, voice where the browser has it ──
  {
    const h1 = await page.locator('#coach-message').evaluate((e) => e.offsetHeight);
    const sentBefore = await page.locator('[data-role=user]').count();
    await page.fill('#coach-message', 'one'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('two'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('three');
    const h2 = await page.locator('#coach-message').evaluate((e) => e.offsetHeight);
    check('Shift+Enter adds a line and the box grows with the text', (await page.inputValue('#coach-message')) === 'one\ntwo\nthree' && h2 > h1 && (await page.locator('[data-role=user]').count()) === sentBefore, `${h1} -> ${h2}`);
    await page.fill('#coach-message', 'x\n'.repeat(40));
    check('a long message scrolls inside the box instead of pushing the page', (await page.locator('#coach-message').evaluate((e) => e.offsetHeight)) <= 201);
    await page.fill('#coach-message', '');
    check('the box shrinks back when emptied', (await page.locator('#coach-message').evaluate((e) => e.offsetHeight)) === h1);
    // A stand-in for the browser's dictation: it "hears" a phrase in two parts.
    await page.evaluate(() => { window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.__lang = this.lang; setTimeout(() => { this.onresult({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: 'how am I' } }] }); this.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'how am I doing' } }, { isFinal: false, 0: { transcript: ' this week' } }] }); }, 50); } stop() { this.onend && this.onend(); } abort() {} }; });
    await page.fill('#coach-message', 'Tell me');
    await page.click('[data-voice]');
    await page.waitForFunction(() => document.querySelector('#coach-message').value === 'Tell me how am I doing this week', null, { timeout: 5000 }).catch(() => undefined);
    check('dictation writes what was said after what was typed, in the app language', (await page.inputValue('#coach-message')) === 'Tell me how am I doing this week' && (await page.evaluate(() => window.__lang)) === 'en-US', await page.inputValue('#coach-message'));
    check('while listening the button says so and can stop it', (await page.getAttribute('[data-voice]', 'aria-pressed')) === 'true' && (await page.getAttribute('[data-voice]', 'aria-label')) === 'Stop dictating' && /Listening/.test(await page.locator('[data-voice-note]').innerText()));
    await page.click('[data-voice]');
    check('stopping keeps the words and sends nothing by itself', (await page.getAttribute('[data-voice]', 'aria-pressed')) === 'false' && (await page.inputValue('#coach-message')) === 'Tell me how am I doing this week' && (await page.locator('[data-role=user]').count()) === sentBefore);
    check('the microphone is allowed for this site only', /microphone=\(self\)/.test((await (await fetch(B + '/login')).headers.get('permissions-policy')) || ''));
    await page.fill('#coach-message', '');
  }
  await page.fill('#coach-message', 'Which books should I read next for wealth?'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('[data-role=assistant]').length === 2, null, { timeout: 60000 });
  const r2 = await page.locator('[data-role=assistant]').nth(1).innerText();
  check('books reply', r2.includes('Psychology of Money'), r2.slice(0, 80));
  check('an answer can be copied', (await page.locator('[data-answer-tools] [data-answer-copy]').count()) >= 1 && (await page.locator('[data-role=user] ~ [data-answer-tools]').count()) === 0);
  await page.fill('#coach-message', 'Am I making progress toward my financial goals?'); await page.click('button[aria-label="Send message"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-role=assistant]').length === 3, null, { timeout: 60000 });
  const r3 = await page.locator('[data-role=assistant]').nth(2).innerText();
  check('money reply, no-debt line', r3.includes('Financial score') && r3.includes('never suggest borrowing'));
  check('db: 1 conversation, 6 messages, library source', psql(`select (select count(*) from ai_conversations where user_id='${a.id}')||'|'||count(*)||'|'||count(*) filter (where source='library') from ai_messages where user_id='${a.id}'`) === '1|6|3');
  await page.screenshot({ path: 'p5-chat.png', fullPage: true });
  await page.reload(); await page.waitForSelector('[data-role=assistant]');
  check('history survives reload', (await page.locator('[data-role=assistant]').count()) === 3 && (await page.locator('ul[aria-label="Earlier conversations"] li').count()) === 1);
  // the conversations live in the app sidebar, and only while ASCEND AI is open
  await page.waitForSelector('aside.fixed [data-coach-sidebar-slot] ul[aria-label="Earlier conversations"] li');
  check('conversations and the new-conversation button sit in the sidebar', (await page.locator('ul[aria-label="Earlier conversations"]').count()) === 1 && (await page.locator('aside.fixed [data-coach-sidebar-slot] :is(a, button)', { hasText: 'New conversation' }).count()) === 1);
  const edge = await page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(); const t = r('nav[aria-label="Coach sections"]'), c = r('section[aria-label="Conversation with ASCEND AI"]'), b = r('aside.fixed a[aria-label^="Notifications"]'), l = r('[data-coach-sidebar-slot]'); return { t: [t.left, t.right], c: [c.left, c.right], clear: l.bottom <= b.top + 1 }; });
  check('the chat spans the whole tab line', Math.abs(edge.t[0] - edge.c[0]) < 1 && Math.abs(edge.t[1] - edge.c[1]) < 1, JSON.stringify(edge));
  check('the list stays above the bottom of the sidebar', edge.clear);
  await page.screenshot({ path: process.env.E2E_OUT + '/05-coach-sidebar.png' });
  const here = page.url();
  await page.click('aside.fixed a[href="/dashboard"]'); await page.waitForURL('**/dashboard');
  check('other pages show no conversations in the sidebar', (await page.locator('[data-coach-sidebar-slot]').count()) === 0 && (await page.locator('aside.fixed', { hasText: 'New conversation' }).count()) === 0);
  await page.click('aside.fixed a[href="/coach"]'); await page.waitForURL('**/coach'); await page.waitForSelector('aside.fixed [data-coach-sidebar-slot] ul[aria-label="Earlier conversations"] li');
  check('coming back by the menu shows them again', (await page.locator('aside.fixed [data-coach-sidebar-slot] ul[aria-label="Earlier conversations"] li').count()) === 1);
  for (const tab of ['reports', 'patterns']) {
    await page.goto(B + '/coach?tab=' + tab); await page.waitForSelector('aside.fixed [data-coach-sidebar-slot] ul[aria-label="Earlier conversations"] li');
    check(`the ${tab} tab keeps the conversations in the sidebar, once`, (await page.locator('ul[aria-label="Earlier conversations"]').count()) === 1 && (await page.locator('aside.fixed [data-coach-sidebar-slot] :is(a, button)', { hasText: 'New conversation' }).count()) === 1);
  }
  await page.goto(here); await page.waitForSelector('[data-role=assistant]');
  const cid = page.url().split('c=')[1];
  const br = await b.page.goto(B + '/coach?c=' + cid); await b.page.waitForLoadState('networkidle');
  check('other user cannot open the conversation', (await b.page.locator('body').innerText()).includes('isn’t on the map') && !(await b.page.locator('[data-role=assistant]').count()));

  // ── complete a challenge -> level up + first badge celebration
  await page.goto(B + '/challenges/new'); await page.waitForSelector('#title');
  await page.fill('#title', 'Run 3 times this week'); await page.click('button:has-text("Physical")');
  await page.fill('#target_value', '3'); await page.fill('#unit', 'runs'); await page.fill('#duration_days', '7');
  await page.click('button:has-text("Create and start today")'); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  const UC = page.url().split('/').pop();
  await page.waitForSelector('#log-amount'); await page.fill('#log-amount', '3'); await page.click('button:has-text("Log progress")');
  await page.waitForSelector('#proof-body');
  // quiz without AI
  await page.fill('#proof-body', 'Three runs done this week. The second one was hard to start but I slept far better afterwards.');
  await page.click('button:has-text("Submit proof")'); await page.waitForSelector('ul[aria-label="Submitted proof"] li');
  await page.click('button:has-text("Mark completed")');
  await page.waitForSelector('dialog[open]', { timeout: 30000 });
  const dlg = await page.locator('dialog[open]').innerText();
  check('celebration shows level 2 and First Step', dlg.includes('Level 2') && dlg.includes('First Step'), dlg.replace(/\n+/g, ' / ').slice(0, 200));
  await page.screenshot({ path: 'p5-celebration.png' });
  await page.locator('dialog[open] button:has-text("Share with my squad")').click();
  await page.waitForSelector('dialog[open] >> text=Shared with your squad');
  check('badge shared as a squad post', psql(`select count(*) from posts where author_id='${a.id}' and kind='badge' and meta->>'badge'='first_challenge'`) === '1');
  await page.click('dialog[open] button:has-text("Keep climbing")'); await page.waitForSelector('dialog[open]', { state: 'detached' });
  check('celebration recorded', psql(`select (select count(*) from user_badges where user_id='${a.id}' and seen_at is null)||'|'||celebrated_level||'|'||level from profiles where id='${a.id}'`) === '0|2|2');
  await page.reload(); await page.waitForSelector('text=Progress history'); await page.waitForLoadState('networkidle');
  check('celebration shown once', !(await page.locator('dialog[open]').count()));
  await b.page.goto(B + '/squad'); await b.page.waitForSelector('text=Earned the badge');
  check('squad sees shared badge', (await b.page.locator('li:has-text("Earned the badge")').first().innerText()).includes('First Step'));

  // ── notifications
  const types = psql(`select string_agg(type||':'||title, ' ; ' order by created_at) from notifications where user_id='${a.id}'`);
  check('achievement + suggestion notifications created', types.includes('achievement:Badge earned: First Step') && types.includes('achievement:Level 2 reached: Apprentice') && types.includes('ai_suggestion'), types);
  // a second challenge with a deadline tomorrow -> reminder appears on next page load, once
  await page.goto(B + '/challenges/new'); await page.waitForSelector('#title');
  await page.fill('#title', 'Read 2 chapters'); await page.click('button:has-text("Intellectual")');
  await page.fill('#target_value', '2'); await page.fill('#unit', 'chapters'); await page.fill('#duration_days', '1');
  await page.click('button:has-text("Create and start today")'); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  const UC2 = page.url().split('/').pop();
  await page.goto(B + '/dashboard'); await page.waitForSelector('h1'); await page.goto(B + '/dashboard'); await page.waitForSelector('h1');
  check('deadline reminder created once', psql(`select count(*)||'|'||max(title)||'|'||max(email_status) from notifications where user_id='${a.id}' and type='deadline'`) === '1|Due tomorrow: Read 2 chapters|pending');
  const bell = await page.locator('aside a[aria-label^="Notifications"]').getAttribute('aria-label');
  check('bell shows unread count', /Notifications, [4-9] unread/.test(bell), bell);
  await page.click('aside a[aria-label^="Notifications"]'); await page.waitForSelector('text=Due tomorrow: Read 2 chapters');
  await page.screenshot({ path: 'p5-notifications.png', fullPage: true });
  await page.click('button[aria-label="Remove notification: ASCEND AI has next steps for you"]');
  await page.waitForSelector('text=ASCEND AI has next steps for you', { state: 'detached' }); check('notification removed', true);
  await page.click('button:has-text("Mark all as read")'); await page.waitForSelector('text=All caught up');
  check('all read', psql(`select count(*) from notifications where user_id='${a.id}' and read_at is null`) === '0');
  await page.waitForFunction(() => document.querySelector('aside a[aria-label^="Notifications"]')?.getAttribute('aria-label') === 'Notifications');
  check('bell cleared', true);

  // squad activity + settings
  await page.goto(B + '/squad'); await page.fill('#post-body', 'Morning run done. Who is in tomorrow?'); await page.click('button:has-text("Post")'); await page.waitForSelector('li:has-text("Morning run done")');
  check('squad post notifies mate', psql(`select count(*) from notifications where user_id='${b.id}' and type='squad_activity' and title='Alex posted in your squad'`) === '1');
  await b.page.goto(B + '/profile'); await b.page.waitForSelector('text=What ASCEND tells you about');
  check('email defaults', (await b.page.isChecked('input[aria-label="Deadline reminders: email"]')) && !(await b.page.isChecked('input[aria-label="Squad activity: email"]')));
  await b.page.uncheck('input[aria-label="Squad activity: in app"]'); await b.page.click('button:has-text("Save notification settings")'); await b.page.waitForSelector('p[role=status]:has-text("Saved.")');
  await b.page.screenshot({ path: 'p5-settings.png', fullPage: true });
  await page.fill('#post-body', 'Second post that Bea muted.'); await page.click('button:has-text("Post")'); await page.waitForSelector('li:has-text("Second post that Bea muted")');
  check('muted type is not delivered', psql(`select count(*) from notifications where user_id='${b.id}' and type='squad_activity'`) === '1');
  await b.page.goto(B + '/squad'); await b.page.waitForSelector('li:has-text("Morning run done")');
  const bp = b.page.locator('li:has-text("Morning run done")').first(); await bp.locator('button:has-text("Comment")').click();
  await bp.locator('input[placeholder="Write a comment…"]').fill('I am in.'); await bp.locator('button:has-text("Send")').click(); await b.page.waitForSelector('text=I am in.');
  check('comment notifies post author', psql(`select count(*) from notifications where user_id='${a.id}' and title='Bea commented on your post'`) === '1');

  // ── reports
  await page.goto(B + '/coach?tab=reports'); await page.waitForSelector('text=No reports yet');
  await page.click('button:has-text("This week so far")'); await page.waitForSelector('article[data-report=weekly]', { timeout: 60000 });
  let rep = await page.locator('article[data-report=weekly]').innerText();
  check('weekly report facts', rep.includes('1 verified') && rep.includes('Run 3 times this week') && rep.includes('Three priorities for next week') && rep.includes('Physical'), rep.replace(/\n+/g, ' / ').slice(0, 220));
  check('weekly has exactly 3 priorities', (await page.locator('article[data-report=weekly] ol li').count()) === 3);
  check('weekly built-in notice', rep.includes('built-in rules'));
  await page.screenshot({ path: 'p5-weekly.png', fullPage: true });
  await page.click('button:has-text("This month so far")'); await page.waitForSelector('article[data-report=monthly][data-report] >> text=Pillar by pillar', { timeout: 60000 });
  rep = await page.locator('article[data-report=monthly]').innerText();
  check('monthly sections', ['Pillar by pillar', 'Financial progress', 'Only you', 'Books and learning', 'Consistency', 'Next month’s roadmap'].every(s => rep.includes(s)));
  await page.screenshot({ path: 'p5-monthly.png', fullPage: true });
  await page.click('button:has-text("This week so far")'); await page.waitForFunction(() => !document.body.innerText.includes('Building…'), null, { timeout: 60000 });
  check('rebuilding refreshes, no duplicate', psql(`select count(*)||'|'||string_agg(kind||':'||source, ',' order by kind) from ai_reports where user_id='${a.id}'`) === '2|monthly:library,weekly:library');
  const xp = psql(`select (stats->>'xp')||'|'||(stats->'pillar_gains'->>'body')||'|'||(select sum(amount) from xp_events where user_id='${a.id}')||'|'||(select pillar_points from verifications where user_id='${a.id}') from ai_reports where user_id='${a.id}' and kind='weekly'`).split('|');
  check('report numbers match the ledger', xp[0] === xp[2] && xp[1] === xp[3], xp.join('|'));

  // ── journey
  await page.goto(B + '/journey'); await page.waitForSelector('#achievements');
  const j = await page.locator('main').innerText();
  check('journey: badges, analytics, timeline', /Badges · 1 of 14/.test(j) && j.includes('XP earned, last 8 weeks') && j.includes('Earned the badge First Step') && j.includes('Verified “Run 3 times this week”'), (j.match(/Badges · \d+ of \d+/) || [''])[0]);
  await page.screenshot({ path: 'p5-journey.png', fullPage: true });

  // ── delete conversation
  await page.goto(B + '/coach?c=' + cid); await page.waitForSelector('[data-role=assistant]');
  await page.click('button[aria-label^="Delete conversation"]'); await page.waitForSelector('text=Ask me anything about your climb');
  check('conversation deleted with its messages', psql(`select count(*) from ai_messages where user_id='${a.id}'`) === '0');

  // ── mobile
  const m = await a.ctx.newPage(); await m.setViewportSize({ width: 375, height: 780 });
  for (const path of ['/coach', '/coach?tab=reports', '/notifications', '/journey', '/profile', '/challenges/' + UC2]) {
    await m.goto(B + path); await m.waitForSelector('h1'); await m.waitForLoadState('networkidle');
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('mobile no overflow ' + path, over <= 0, String(over));
  }
  check('mobile header has bell', await m.locator('header a[aria-label^="Notifications"]').isVisible());
  await m.goto(B + '/coach?tab=reports'); await m.waitForSelector('article'); await m.screenshot({ path: 'p5-mobile-report.png', fullPage: true }); await m.close();

  fs.writeFileSync('p5-state.json', JSON.stringify({ a: a.email, b: b.email, aid: a.id, bid: b.id, uc2: UC2 }));
  console.log(errors.join('\n')); console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  await browser.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 8).join('\n')); process.exit(2); });
