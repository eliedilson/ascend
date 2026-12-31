const { chromium } = require('playwright');
const { execSync } = require('child_process');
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
    const email = `p6${tag}_${stamp}@example.com`;
    await page.goto(B + '/signup'); await page.fill('#email', email); await page.fill('#password', 'correct-horse-9'); await page.click('button[type=submit]');
    await page.waitForURL('**/onboarding');
    const id = psql(`select id from auth.users where email='${email}'`);
    psql(`update profiles set onboarding_completed_at = now(), display_name='${display}', xp = 950 where id='${id}'; update pillar_scores set score = 5 where user_id='${id}';`);
    return { ctx, page, email, id, display };
  }
  const closeDialog = async (p) => { if (await p.locator('dialog[open]').count()) { await p.click('dialog[open] button:has-text("Keep climbing")'); await p.waitForSelector('dialog[open]', { state: 'detached' }); } };
  const a = await person('a', 'Alex'), b = await person('b', 'Bea');
  const page = a.page;
  await page.goto(B + '/squad'); await page.waitForSelector('#squad-name');
  await page.fill('#squad-name', 'Gaps ' + stamp); await page.click('button:has-text("Create squad")'); await page.waitForSelector('h1:has-text("Gaps")');
  await page.goto(B + '/squad?tab=members'); await page.waitForSelector('#invite-link');
  const link = await page.inputValue('#invite-link');
  await b.page.goto(link); await b.page.waitForSelector('[data-invite-accept]'); await b.page.click('[data-invite-accept]'); await b.page.waitForSelector('h1:has-text("Gaps")');

  // ── special missions locked at level 1
  await page.goto(B + '/challenges?tab=library'); await page.waitForSelector('#library-special');
  const special = await page.locator('section[aria-labelledby=library-special]').innerText();
  check('special missions listed and locked at level 1', special.includes('Apprentice mission') && special.includes('Unlocks at level 2') && special.includes('Unlocks at level 10') && !(await page.locator('section[aria-labelledby=library-special] button:has-text("Save as a draft")').count()));
  check('standard library still has 17', (await page.locator('section[aria-labelledby=library-ascend] li').count()) === 17);

  // ── frames locked at level 1
  await page.goto(B + '/profile'); await page.locator('#frame').evaluate((d) => (d.open = true)); await page.waitForSelector('[role=radiogroup][aria-label="Profile frame"]');
  check('only the plain frame is available at level 1', (await page.locator('[role=radio]:not([disabled])').count()) === 1 && (await page.locator('[role=radio][aria-checked=true]').getAttribute('aria-label')) === 'Plain frame');

  // ── tags: automatic and explicit
  await page.goto(B + '/challenges/new?full=1'); await page.waitForSelector('#title');
  await page.fill('#title', 'Run 3 times this week'); await page.click('button:has-text("Physical")');
  await page.fill('#target_value', '3'); await page.fill('#unit', 'workouts'); await page.fill('#duration_days', '7');
  await page.click('button:has-text("Create and start today")'); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  const UC = page.url().split('/').pop();
  await page.waitForSelector('text=Counts toward');
  check('automatic tag shown on the challenge', (await page.locator('dl').innerText()).includes('Workouts'));
  await page.goto(B + '/challenges/new?full=1'); await page.waitForSelector('#title');
  await page.fill('#title', 'Budget review with my partner'); await page.click('button:has-text("Financial")');
  await page.fill('#target_value', '4'); await page.fill('#unit', 'reviews'); await page.selectOption('#tag', 'none');
  await page.click('button:has-text("Save as draft")'); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  const DRAFT = page.url().split('/').pop();
  check('explicit "no category" is kept', psql(`select c.tag from user_challenges uc join challenges c on c.id=uc.challenge_id where uc.id='${DRAFT}'`) === 'none' && !(await page.locator('text=Counts toward').count()));
  await page.goto(B + `/challenges/${DRAFT}/edit`); await page.waitForSelector('#tag');
  check('edit form shows stored tag', (await page.inputValue('#tag')) === 'none');
  await page.selectOption('#tag', 'budget'); await page.click('button:has-text("Save changes")'); await page.waitForURL(new RegExp(`/challenges/${DRAFT}$`));
  await page.waitForSelector('text=Counts toward'); check('tag editable on a draft', (await page.locator('dl').innerText()).includes('Following a budget'));

  // ── publish a challenge as a template
  await page.click('button:has-text("Publish to the squad library")'); await page.waitForSelector('text=Published in your squad’s library');
  check('published', psql(`select count(*)||'|'||max(tag) from challenges where is_template and author_id='${a.id}'`) === '1|budget');
  await b.page.goto(B + '/challenges?tab=library'); await b.page.waitForSelector('#library-squad');
  const squadLib = await b.page.locator('section[aria-labelledby=library-squad]').innerText();
  check('squad mate sees the template with its author', squadLib.includes('Budget review with my partner') && squadLib.includes('By Alex') && squadLib.includes('used by 0 people'));
  await b.page.click('section[aria-labelledby=library-squad] button:has-text("Save as a draft")'); await b.page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  check('template copied into Bea’s drafts with its tag', psql(`select uc.status||'|'||c.tag||'|'||c.source from user_challenges uc join challenges c on c.id=uc.challenge_id where uc.user_id='${b.id}'`) === 'draft|budget|template');
  check('author notified and use counted', psql(`select count(*) from notifications where user_id='${a.id}' and title='Bea is using your template'`) === '1' && psql(`select count(*) from template_uses`) >= '1');
  check('a library copy cannot be re-published', !(await b.page.locator('button:has-text("Publish to the squad library")').count()));
  await page.reload(); await page.waitForSelector('text=used by 1 person'); check('author sees the use count', true);
  // Bea reports it; Alex (admin, and the author) can remove but not dismiss
  await b.page.goto(B + '/challenges?tab=library'); await b.page.waitForSelector('#library-squad');
  await b.page.click('button[aria-label="Report the template “Budget review with my partner”"]');
  await b.page.fill('input[id^=report-template-]', 'no'); await b.page.click('button:has-text("Send report")');
  await b.page.waitForSelector('p[role=alert]:has-text("Say briefly")'); check('short report reason refused', true);
  await b.page.fill('input[id^=report-template-]', 'This one is just a test.'); await b.page.click('button:has-text("Send report")');
  await b.page.waitForSelector('text=Reported to your squad admins.');
  await b.page.click('button[aria-label="Report the template “Budget review with my partner”"]');
  await b.page.fill('input[id^=report-template-]', 'Reporting it twice.'); await b.page.click('button:has-text("Send report")');
  await b.page.waitForSelector('p[role=alert]:has-text("already reported")'); check('duplicate report refused', true);
  await page.goto(B + '/squad?tab=members'); await page.waitForSelector('h2:has-text("Reports")');
  const rep = await page.locator('#reports').innerText();
  check('admin sees the report with what was reported', rep.includes('Budget review with my partner') && rep.includes('This one is just a test.') && rep.includes('reported by Bea'), rep.slice(0, 200).replace(/\n/g, ' / '));
  check('admin notified of the report', psql(`select count(*) from notifications where user_id='${a.id}' and title='Something was reported in your squad'`) === '1');
  await page.click('button:has-text("Dismiss")'); await page.waitForSelector('div[role=alert]:has-text("your own content")'); check('admin cannot dismiss a report about their own content', true);
  await page.click('button:has-text("Remove it")'); await page.waitForSelector('text=No open reports');
  check('template removed, report closed, Bea’s copy untouched', psql(`select (select count(*) from challenges where is_template and author_id='${a.id}')||'|'||(select resolution from reports_moderation where reporter_id='${b.id}')||'|'||(select count(*) from user_challenges where user_id='${b.id}')`) === '0|removed|1');

  // ── recall quiz (no AI) then complete -> level 2 unlocks frame + mission
  await page.goto(B + '/challenges/' + UC); await page.waitForSelector('#log-amount');
  await page.fill('#log-amount', '3'); await page.click('button:has-text("Log progress")'); await page.waitForSelector('#proof-body');
  await page.click('button:has-text("Prove a book with a quiz instead")'); await page.fill('#quiz-book', 'Born to Run'); await page.click('button:has-text("Create my quiz")');
  await page.waitForSelector('#recall-0', { timeout: 90000 });
  check('recall quiz offered when AI is unavailable', (await page.locator('text=built-in recall quiz').count()) === 1);
  await page.fill('#recall-0', 'too short'); await page.click('button:has-text("Submit my answers as proof")');
  await page.waitForSelector('div[role=alert]:has-text("Answer 1 needs at least 60 characters")'); check('short answers refused', true);
  const ans = [
    'Humans evolved as endurance runners, and most modern injuries come from how we changed the way we run and what we wear.',
    'The race in the Copper Canyons stayed with me, because the Tarahumara runners treated it as joy rather than suffering the whole way.',
    'I doubt the claim that cushioned shoes cause most injuries; the evidence in the book is mostly stories rather than careful studies.',
    'I will slow down my easy runs and shorten my stride, and stop treating every single session as a test of fitness.',
    'I would give it to a friend who thinks they hate running, and tell them to read the chapter about the persistence hunt first.',
  ];
  for (let i = 0; i < 5; i++) await page.fill('#recall-' + i, i === 4 ? ans[3] : ans[i]);
  await page.click('button:has-text("Submit my answers as proof")'); await page.waitForSelector('div[role=alert]:has-text("Each answer has to be different")'); check('duplicate answers refused', true);
  await page.fill('#recall-4', ans[4]); await page.click('button:has-text("Submit my answers as proof")');
  await page.waitForSelector('text=Your answers have been added as proof.');
  const proof = psql(`select kind||'|'||(body like '%Recall quiz on “Born to Run”%')||'|'||(body like '%not whether it is correct%')||'|'||cardinality(lessons) from proofs where user_challenge_id='${UC}'`);
  check('recall proof stored and labelled honestly', proof === 'quiz|true|true|3', proof);
  await page.reload(); await page.waitForSelector('button:has-text("Mark completed")'); await page.click('button:has-text("Mark completed")');
  await page.waitForSelector('dialog[open]', { timeout: 30000 });
  const dlg = await page.locator('dialog[open]').innerText();
  check('level-up celebration names the frame and the mission', dlg.includes('Level 2') && dlg.includes('Slate') && dlg.includes('Apprentice mission'), dlg.replace(/\n+/g, ' / ').slice(0, 260));
  await page.screenshot({ path: 'p6-celebration.png' });
  await closeDialog(page);
  check('workout tag recorded on verified work', psql(`select tag from verified_work('${a.id}')`) === 'workout');

  await page.goto(B + '/challenges?tab=library'); await page.waitForSelector('#library-special');
  check('level 2 mission unlocked, level 3 still locked', (await page.locator('section[aria-labelledby=library-special] button:has-text("Save as a draft")').count()) === 1 && (await page.locator('section[aria-labelledby=library-special]').innerText()).includes('Unlocks at level 3'));
  await page.screenshot({ path: 'p6-library.png', fullPage: true });
  await page.click('section[aria-labelledby=library-special] button:has-text("Save as a draft")'); await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
  check('special mission added as a draft', (await page.locator('h1').innerText()).includes('Apprentice mission'));

  await page.goto(B + '/profile'); await page.locator('#frame').evaluate((d) => (d.open = true)); await page.waitForSelector('[role=radiogroup]');
  check('two frames available at level 2', (await page.locator('[role=radio]:not([disabled])').count()) === 2);
  await page.click('[role=radio][aria-label="Slate frame"]'); await page.waitForSelector('aside [data-frame="2"]');
  check('frame saved and worn in the sidebar', psql(`select frame from profiles where id='${a.id}'`) === '2');
  await page.screenshot({ path: 'p6-frames.png', fullPage: true });
  await b.page.goto(B + '/squad?tab=members'); await b.page.waitForSelector('text=Alex');
  check('squad mate sees the frame', (await b.page.locator('li:has-text("Alex") [data-frame="2"]').count()) === 1);

  // ── duels
  await page.goto(B + '/squad?tab=duels'); await page.waitForSelector('button:has-text("Start a duel")');
  await page.click('button:has-text("Start a duel")');
  await page.fill('#duel-title', '5 workouts in 7 days'); await page.fill('#duel-target', '5'); await page.fill('#duel-unit', 'workouts'); await page.fill('#duel-days', '2');
  await page.click('button:has-text("Send the challenge")'); await page.waitForSelector('div[role=alert]:has-text("at least 3 days")'); check('duel length validated', true);
  await page.fill('#duel-days', '7'); await page.click('button:has-text("Send the challenge")'); await page.waitForSelector('text=Sent. The duel starts when they accept.');
  await page.waitForSelector('text=Waiting for an answer', { timeout: 8000 }).catch(() => {}); check('request listed for the challenger', (await page.locator('text=Waiting for an answer').count()) === 1);
  check('opponent notified', psql(`select count(*) from notifications where user_id='${b.id}' and title='Alex challenged you to a duel'`) === '1');
  await page.click('button:has-text("Start a duel")'); await page.fill('#duel-title', 'Second one'); await page.fill('#duel-target', '5'); await page.fill('#duel-unit', 'x');
  await page.click('button:has-text("Send the challenge")'); await page.waitForSelector('div[role=alert]:has-text("already have an open duel")'); check('one open duel per pair', true);
  await b.page.goto(B + '/squad?tab=duels'); await b.page.waitForSelector('text=Alex challenged you');
  const req = await b.page.locator('text=5 workouts · 7 days').count();
  check('opponent sees the terms', req === 1);
  await b.page.screenshot({ path: 'p6-duel-request.png', fullPage: true });
  await b.page.click('button:has-text("Accept and start today")'); await b.page.waitForSelector('text=Running now');
  const sides = psql(`select count(*)||'|'||string_agg(distinct c.mode::text, ',')||'|'||string_agg(distinct uc.status::text, ',')||'|'||string_agg(distinct c.tag, ',') from duels d join user_challenges uc on uc.id in (d.challenger_uc, d.opponent_uc) join challenges c on c.id=uc.challenge_id where d.challenger_id='${a.id}'`);
  check('both sides got a running duel challenge', sides === '2|duel|active|workout', sides);
  await b.page.click('a:has-text("Log progress")'); await b.page.waitForSelector('text=your side of a duel');
  await b.page.fill('#log-amount', '2'); await b.page.click('button:has-text("Log progress")'); await b.page.waitForSelector('text=40%');
  check('duel challenge cannot be published', !(await b.page.locator('button:has-text("Publish to the squad library")').count()));
  await page.goto(B + '/squad?tab=duels'); await page.waitForSelector('text=Running now');
  const run1 = await page.locator('div:has(> div h2:has-text("Running now"))').first().innerText();
  check('challenger sees opponent at 40%, self at 0%', /Bea\s*\n?\s*40%/.test(run1) && /Alex\s*\(you\)\s*\n?\s*0%/.test(run1), run1.replace(/\n+/g, ' / ').slice(0, 200));
  await page.screenshot({ path: 'p6-duel-running.png', fullPage: true });
  await page.click('a:has-text("Log progress")'); await page.waitForSelector('#log-amount');
  await page.fill('#log-amount', '5'); await page.click('button:has-text("Log progress")'); await page.waitForSelector('#proof-body');
  await page.fill('#proof-body', 'Five sessions done: three runs and two strength sessions. Kept them short so I would actually do them.');
  await page.click('button:has-text("Submit proof")'); await page.waitForSelector('ul[aria-label="Submitted proof"] li');
  await page.click('button:has-text("Mark completed")'); await page.waitForSelector('text=XP earned', { timeout: 30000 }); await closeDialog(page);
  check('first to finish wins', psql(`select status||'|'||outcome||'|'||(winner_id='${a.id}') from duels where challenger_id='${a.id}'`) === 'finished|first_to_finish|true');
  check('both told the result', psql(`select string_agg(title, ' ; ' order by title) from notifications where dedupe_key like 'duel-result:%' and user_id in ('${a.id}','${b.id}')`) === 'Alex won your duel ; You won your duel with Bea');
  check('loser’s challenge keeps running', psql(`select status from user_challenges where user_id='${b.id}' and status='active'`) === 'active');
  await b.page.goto(B + '/squad'); await b.page.waitForSelector('text=Won the duel');
  check('result posted to the feed', (await b.page.locator('li:has-text("Won the duel")').first().innerText()).includes('against Bea'));
  await b.page.goto(B + '/squad?tab=duels'); await b.page.waitForSelector('h2:has-text("Results")');
  check('results list', (await b.page.locator('div:has(> div h2:has-text("Results"))').first().innerText()).includes('Alex finished first'));
  // decline + withdraw
  await b.page.click('button:has-text("Start a duel")'); await b.page.fill('#duel-title', 'Read 100 pages'); await b.page.selectOption('#duel-pillar', 'mind'); await b.page.fill('#duel-target', '100'); await b.page.fill('#duel-unit', 'pages');
  await b.page.click('button:has-text("Send the challenge")'); await b.page.waitForSelector('text=Sent. The duel starts');
  await page.goto(B + '/squad?tab=duels'); await page.waitForSelector('text=Bea challenged you'); await page.click('button:has-text("Not this time")');
  await page.waitForSelector('text=Bea challenged you', { state: 'detached' });
  check('declined, challenger told', psql(`select status from duels where challenger_id='${b.id}'`) === 'declined' && psql(`select count(*) from notifications where user_id='${b.id}' and title='Alex passed on your duel'`) === '1');
  await b.page.goto(B + '/squad?tab=duels'); await b.page.click('button:has-text("Start a duel")'); await b.page.fill('#duel-title', 'Withdraw me'); await b.page.fill('#duel-target', '3'); await b.page.fill('#duel-unit', 'things');
  await b.page.click('button:has-text("Send the challenge")'); await b.page.waitForSelector('text=Waiting for an answer'); await b.page.click('button:has-text("Withdraw")');
  await b.page.waitForSelector('text=Waiting for an answer', { state: 'detached' }); check('request withdrawn', psql(`select status from duels where title='Withdraw me' and challenger_id='${b.id}'`) === 'cancelled');

  // ── reporting comments, chat messages and members
  await page.goto(B + '/squad'); await page.waitForSelector('#post-body'); await page.fill('#post-body', 'Week one done.'); await page.click('button:has-text("Post")'); await page.waitForSelector('text=Week one done.');
  await b.page.goto(B + '/squad'); await b.page.waitForSelector('text=Week one done.');
  const post = b.page.locator('li:has-text("Week one done.")').first();
  await post.locator('button:has-text("Comment")').click(); await post.locator('input[id^=comment-]').fill('Rude comment here'); await post.locator('button:has-text("Send")').click();
  await b.page.waitForSelector('text=Rude comment here');
  check('author cannot report their own comment', !(await b.page.locator('button[aria-label="Report this comment"]').count()));
  await page.reload(); await page.waitForSelector('text=Rude comment here');
  await page.click('button[aria-label="Report this comment"]'); await page.fill('input[id^=report-comment-]', 'Uncalled for.'); await page.click('li:has-text("Rude comment here") form button:has-text("Send report")');
  await page.waitForSelector('text=Reported to your squad admins.'); check('comment reported', true);
  await b.page.goto(B + '/squad?tab=chat'); await b.page.waitForSelector('#chat-message'); await b.page.fill('#chat-message', 'Spammy message'); await b.page.click('button:has-text("Send")'); await b.page.waitForSelector('text=Spammy message');
  await page.goto(B + '/squad?tab=chat'); await page.waitForSelector('text=Spammy message');
  await page.click('button[aria-label="Report this message"]'); await page.fill('#report-message', 'Spam in the chat.'); await page.click('button:has-text("Send report")');
  await page.waitForSelector('text=Reported to your squad admins.'); check('chat message reported', true);
  await page.goto(B + '/squad?tab=members'); await page.waitForSelector('h2:has-text("Reports")');
  await page.click('li:has-text("Bea") button:has-text("Report")'); await page.fill('input[id^=report-member-]', 'Keeps spamming everyone.'); await page.click('li:has-text("Bea") form button:has-text("Send report")');
  await page.waitForSelector('text=Reported to your squad admins.');
  await page.reload(); await page.waitForSelector('h2:has-text("Reports")');
  const reports = await page.locator('#reports').innerText();
  check('admin list shows all three with their content', reports.includes('Rude comment here') && reports.includes('Spammy message') && reports.includes('Keeps spamming everyone.') && reports.includes('A comment by Bea') && reports.includes('Member Bea'), reports.replace(/\n+/g, ' / ').slice(0, 300));
  await page.screenshot({ path: 'p6-reports.png', fullPage: true });
  await page.locator('li:has-text("Rude comment here") button:has-text("Remove it")').click(); await page.waitForSelector('li:has-text("Rude comment here")', { state: 'detached' });
  check('comment removed with the report', psql(`select (select count(*) from comments where body='Rude comment here')||'|'||(select resolution from reports_moderation where excerpt='Rude comment here')`) === '0|removed');
  await page.locator('li:has-text("Spammy message") button:has-text("Dismiss")').click(); await page.waitForSelector('li:has-text("Spammy message")', { state: 'detached' });
  check('dismiss keeps the message', psql(`select (select count(*) from messages where body='Spammy message')||'|'||(select resolution from reports_moderation where excerpt='Spammy message')`) === '1|dismissed');
  check('member report has no remove button', !(await page.locator('li:has-text("Keeps spamming") button:has-text("Remove it")').count()));
  await b.page.goto(B + '/squad?tab=members'); await b.page.waitForSelector('text=Leave this squad');
  check('non-admin sees no report list', !(await b.page.locator('h2:has-text("Reports")').count()));

  // ── goal → mission without AI
  await page.goto(B + '/challenges/suggest'); await page.waitForSelector('#goal');
  await page.fill('#goal', 'I want to get rich quick with sports betting'); await page.click('button:has-text("Build my mission")');
  await page.waitForSelector('div[role=alert]:has-text("doesn’t build missions around gambling")', { timeout: 90000 }); check('unsafe goal refused without AI', true);
  await page.fill('#goal', 'I want to start a small business selling handmade soap online'); await page.click('button:has-text("Build my mission")');
  await page.waitForSelector('text=Step 6', { timeout: 90000 });
  const mission = await page.locator('ol').innerText();
  check('business path built as a chain', mission.includes('Interview 10 potential customers') && mission.includes('Get your first paying customer') && (await page.locator('text=standard path for this kind of goal').count()) === 1);
  await page.screenshot({ path: 'p6-mission.png', fullPage: true });
  await page.click('button:has-text("Accept 6 as drafts")'); await page.waitForURL('**/challenges?tab=drafts');
  const chain = psql(`select count(*)||'|'||count(parent_challenge_id)||'|'||max(difficulty)||'|'||count(*) filter (where tag='revenue') from challenges where creator_id='${a.id}' and source='ai'`);
  check('six drafts saved, five chained, within the difficulty limit, last one tagged revenue', chain === '6|5|2|1', chain);
  await page.goto(B + '/challenges/suggest'); await page.waitForSelector('#goal');
  await page.fill('#goal', 'Become someone who paints watercolours every weekend'); await page.click('button:has-text("Build my mission")');
  await page.waitForSelector('text=Step 5', { timeout: 90000 }); check('generic path for an unrecognised goal', (await page.locator('ol').innerText()).includes('Define the finish line'));

  // ── mobile
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await a.ctx.storageState() });
  const mp = await m.newPage();
  for (const path of ['/squad?tab=duels', '/challenges?tab=library', '/profile', '/squad?tab=members', '/squad?tab=chat', '/challenges/' + UC]) {
    await mp.goto(B + path); await mp.waitForLoadState('networkidle');
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('mobile no overflow ' + path.slice(0, 28), over <= 0, 'overflow ' + over);
  }
  await mp.goto(B + '/squad?tab=duels'); await mp.waitForLoadState('networkidle'); await mp.screenshot({ path: 'p6-mobile-duels.png', fullPage: true });
  check('no page errors', errors.length === 0, errors.join(' | '));
  require('fs').writeFileSync('p6-state.json', JSON.stringify({ a: a.id, b: b.id, aEmail: a.email, bEmail: b.email }));
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e.message.split('\n').slice(0, 6).join('\n')); process.exit(2); });
