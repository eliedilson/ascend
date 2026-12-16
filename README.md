# ASCEND — The Human Potential Platform

*Become everything you are capable of becoming.*

A community platform where friends turn dreams into structured challenges across six pillars
(Wealth, Body, Mind, Spirit, Heart, Freedom), prove them, and level up together.

**Stack:** Next.js (App Router) · TypeScript · Tailwind CSS · Supabase (Postgres, Auth, Storage) · Claude API (server-side only) · Recharts

## Build status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 — Foundation | Auth, profiles, onboarding with AI starter plan, pillar scores, design system, Mission Control with Life Radar | **Built** |
| 2 — Challenge Engine | Create/edit, template library, progress logging, deadlines, proof upload, self + proof verification, XP with streak bonus, levels with the balance rule, AI suggestions and chained missions | **Built** |
| 3 — Community | Squads with invite links, feed with comments and respect, live chat, peer verification, accountability partners with daily check-ins, squad missions, leaderboard, reports, blocks and admin controls | **Built** |
| 4 — Dream Builder | Dreams, AI roadmaps, milestones linked to challenges, vision images | **Built** |
| 5 — ASCEND AI Coach | Coach chat, weekly and monthly reports, badges and celebrations, notifications, AI book quiz | **Built** |
| Spec gaps | Duels, squad-published templates, profile frames and special missions by level, reporting of comments / messages / members / templates, tag-based badge rules, no-AI versions of the book quiz and goal-to-mission | **Built** |
| Admin dashboard | Platform overview, user search and suspension, reports from every squad, library curation, squad activity, announcements, server checks and an audit log | **Built** |
| Integrations | Strava and Fitbit workouts, Fitbit sleep and Open Library finished books logged automatically on matching challenges; Open Library book search | **Built** |
| Public community | Opt-in community of all members: public feed, follows, member directory, XP leaderboard, public profiles, templates shared with everyone, reports to the platform admins | **Built** |
| Installable app | Add-to-home-screen app (manifest, icons, full-screen layout, offline page) and push notifications per device with a per-kind Push switch | **Built** |
| Launch readiness | Admin “Launch check” page that verifies the live database and deployment, daily-job history with run-now, test email, setup addresses for Supabase Auth, Strava and Fitbit, security headers, health endpoint, tightened database permissions | **Built** |
| Comments, monitoring, legal, tests | Comments on public community posts; built-in error monitoring with an admin Errors page and email alerts; daily encrypted database backups; privacy policy, terms of use and self-serve account deletion; browser tests in the repository, run on every change | **Built** |
| Today and pillar names | Mission Control opens with a Today panel: the one next mission and why it matters, log it in place, the week so far, and decisions only you can make. Pillars are named Financial, Physical, Intellectual, Spiritual, Social & Emotional, Lifestyle & Freedom. Pillar colour appears only on My Journey | **Built** |
| A kinder rhythm | Pause a mission, take a break (streak held, dates move forward), quiet hours for push and email, and a welcome-back step after a week away | **Built** |
| Pillar journeys and skill trees | A page per pillar (stage, milestones, what raises it, missions, verified-work analytics, badges) and a nine-skill tree per pillar unlocked with points earned only from verified challenges | **Built** |
| Challenge rhythm | Running challenges grouped Daily / This week / This month / Long-term; 25/50/75% moments recorded by the database; XP counts up on completion; personal records | **Built** |
| Seasons and squad achievements | Admin-run community mission with a shared target and a badge for contributors; achievements a squad earns as a whole | **Built** |
| Patterns and motion | Coach “Patterns” tab with observations counted from your own logs, each showing its evidence; restrained motion that respects reduced-motion | **Built** |

## Setup

### 1. Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. Link it and push the schema and reference data:

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR-PROJECT-REF
   npx supabase db push --include-seed
   ```

   This applies `supabase/migrations/*` and `supabase/seed.sql` (levels, badges and challenge
   templates only — there is no demo user data).
3. **Auth → URL Configuration:** set the Site URL to your app URL and add
   `https://YOUR-APP/auth/callback` (and `http://localhost:3000/auth/callback`) to Redirect URLs.
4. **Auth → Providers → Google:** enable it with an OAuth client ID and secret from Google Cloud
   Console. Use the callback URL Supabase shows on that screen as the authorised redirect URI.

### 2. Environment

```bash
cp .env.example .env.local
```

Fill in the Supabase URL and anon key (Project Settings → API) and `ANTHROPIC_API_KEY` (or `OPENAI_API_KEY`)
(from the Claude Console). The Anthropic key is read only on the server and never reaches the browser.

### 3. Run

```bash
npm install
npm run dev
```

## How it is put together

- `supabase/migrations/` — schema, row-level security on every table, and the two server-side
  functions (`handle_new_user`, `complete_onboarding`).
- `src/proxy.ts` — refreshes the Supabase session and guards signed-in routes.
- `src/lib/ai/` — the only place the Claude API is called. `client.ts` holds the shared safety
  guardrails used by every prompt.
- `src/lib/plan.ts` — validation for onboarding answers and AI plans. AI output is always
  validated and clamped before it is stored or shown.
- `src/app/onboarding/` — the nine-question flow, AI plan review and acceptance.
- `src/app/(app)/` — the signed-in app: Mission Control, Challenges, My Journey, Profile.

### Integrity rules enforced in the database

- XP, level and pillar scores cannot be written from the browser.
- A challenge can never be marked completed by a direct write.
- The onboarding baseline is capped at 9 per pillar, so a self-assessment alone can never satisfy
  a level's balance requirement (the first is 10 in every pillar). Redoing onboarding never
  resets earned scores.
- Self-verification is only allowed on challenges of difficulty 1–2.
- Completion happens only through `complete_challenge()`: the target must be reached and, for
  proof-required challenges, proof must exist. It awards XP (base by difficulty, half for
  self-verified, +10% per streak week up to +50%), adds pillar points and recomputes the level.
- A level is granted only when XP **and** the minimum score in every pillar are met.
- A deadline passing never completes or fails a challenge. The user completes it, extends it once
  (`extend_challenge()`), or marks it not finished (`fail_challenge()`).
- A challenge's definition is frozen once it has been started; a chained challenge cannot be
  started until the one before it is verified.
- Proof files live in a private `proofs` bucket, readable only by their owner.

### Community rules enforced in the database

- A person is in at most one squad; a squad holds at most 15 people. Membership and roles change
  only through functions (`create_squad`, `join_squad`, `leave_squad`, `remove_member`, …).
- Posts, comments, reactions, chat, missions and the leaderboard are readable only inside the squad.
  Squad mates see each other through the `squad_profiles` view (name, avatar, bio, level, XP) —
  never mission statements, pillar scores or private challenges.
- Peer verification: the owner requests it once the target is reached and proof exists; evidence is
  frozen while it is under review; two different squad mates must approve (full XP + 10%); two
  send-backs return it with their notes. Nobody can approve their own challenge.
- Completed challenges are posted to the feed only when their visibility is squad or public.
- The leaderboard ranks XP earned from verified challenges — never money.
- Chat uses Supabase Realtime and also re-checks every few seconds, so it keeps working if the live
  connection drops.

### Dream Builder rules enforced in the database

- A dream's progress and its achieved state are derived from its four milestones (25/50/75/100%).
  Neither can be written directly, and milestones can only be created through `apply_roadmap`.
- A milestone with linked challenges cannot be ticked while one of them is still a draft or
  running, and it completes itself when the last one is verified.
- Cost, savings, monthly amount and the roadmap are visible to the owner only. Squad mates read
  shared dreams through the `squad_dreams` view, which carries title, category and progress.
- Vision images live in the private `dreams` bucket, in a folder only the owner can read or write.
- Rebuilding a roadmap rewrites the wording of milestones but keeps the ones already reached.

Roadmaps come from `src/lib/ai/dreams.ts`. The prompt forbids suggesting loans or any debt for a
lifestyle purchase, and everything the model returns is clamped and validated before it is stored.

### Coach, badges and notifications

- **Coach chat** (`/coach`) answers from the person's real data. Reports take their numbers from
  the database (`computeReportStats`); the AI only writes the commentary.
- **Badges** are awarded by `evaluate_badges` in the database whenever verified work, pillar
  scores, dream progress or check-ins change. Nobody can grant one to themselves. Category badges
  (first revenue, budget, sleep, gratitude, service, workouts, books) read the challenge's **tag**
  ("Counts toward" on the challenge form), never its wording. ASCEND proposes a tag when a challenge
  is created; the person can change it while the challenge is a draft, and it is frozen once started.
- **Celebrations** show once per new badge or level; sharing a badge with the squad is opt-in.
- **Notifications** are written only by the database. Event notifications come from triggers;
  calendar ones (deadlines at 3 days / 1 day / day-of, streak at risk, partner missed a check-in
  or deadline, reports ready) are generated whenever the person opens the app, and for everyone
  by the scheduled job. Each type has its own in-app and email switch in Profile & Settings.
- **AI book quiz**: five questions, four correct answers create the proof. The answer key is
  written with the service role and is never readable by the browser.

#### Scheduled job and email (optional)

`GET /api/cron/notifications` with `Authorization: Bearer $CRON_SECRET` creates everyone's due
reminders and sends pending emails through Resend. `vercel.json` schedules it daily on Vercel;
elsewhere, call it from any scheduler. It needs `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET`;
emails also need `RESEND_API_KEY` and `EMAIL_FROM`. Without any of this, in-app notifications
still work.

### The app never depends on the AI provider

If the AI provider is unconfigured, unreachable or out of credit, onboarding plans, challenge
suggestions, smaller versions, dream roadmaps, coach replies and report commentary are built from the person's answers, their results and the
challenge library (`src/lib/ai/fallback.ts`), and the screen says so. A free-text goal becomes a
chained mission from ASCEND's standard paths (business, finances, fitness, learning, inner life,
relationships, or a general one), and the book quiz becomes a five-question recall quiz whose proof
states that answers were checked for being written, not for being correct.

### Levels unlock frames and special missions

- **Frames**: each level unlocks one profile frame (`src/lib/frames.ts`). `profiles.frame` can never
  exceed `profiles.level`; squad mates see the frame a person wears.
- **Special missions**: library templates with `min_level`. `use_template` refuses one above the
  person's level. They are reference data in `supabase/seed.sql`.

### Duels, squad templates and reports

- **Duels** (`/squad?tab=duels`): one squad mate challenges another; on acceptance each gets their
  own running copy of the challenge. First to verify it wins; abandoning or failing it forfeits;
  past the deadline the side further along wins, and level is a draw. The squad sees each side's
  percentage; only the two people in a duel can read the target, because it may be a money amount.
- **Squad templates**: a person can publish their own challenge to the library for their squad
  (definition only, never progress or proof), take it down, and see how many people used it.
  Public templates wait for the public community.
- **Reports**: posts, comments, chat messages, members and squad templates can be reported.
  `report_content` checks the target, keeps a copy of what was reported and notifies the admins;
  an admin removes the content or dismisses the report, and cannot dismiss one about themselves.

### Connected apps (Strava, Fitbit, Open Library)

People connect apps under **Profile & Settings → Connected apps**. What they do there is logged as
progress on their running challenges that count toward the same thing ("Counts toward" on the
challenge): workouts from Strava and Fitbit, nights of sleep from Fitbit, finished books from a
public Open Library "Already read" shelf. Proof and verification are unchanged: imported progress
is progress, not proof.

- **Setup.** Imports need `SUPABASE_SERVICE_ROLE_KEY`. Strava and Fitbit each need a free developer
  app and two keys (see `.env.example` for where to create them and which callback address to
  enter). Open Library needs nothing. Until the keys are there, the page says the app is not set up.
- **Amounts.** The challenge's unit decides: kilometres, miles, minutes, hours or steps come from
  the activity; any other unit counts one per workout, one per night of at least seven hours, or
  one per book. An activity only counts if its date falls inside the challenge's dates, and it is
  applied to a challenge once, even if the person deletes the entry it made.
- **Trust.** Only the server can store tokens or import activities (service role), so an entry
  labelled "from Strava" did come from Strava. Tokens are in a table no client can read. One
  outside account can feed only one ASCEND account.
- **When.** On connecting, with **Import now**, quietly when the person opens ASCEND after three
  hours without an import, and in the daily scheduled job.
- **Leaving.** Disconnecting withdraws ASCEND's access at the provider and deletes the tokens.
  Logged progress stays; the person can also delete everything that was imported.
- Each challenge can switch automatic logging off.

### Admin dashboard

`/admin` is for platform admins, who are separate from squad admins. Everyone else gets "not found".
The first admin is granted once, by hand, in the Supabase SQL editor (use the email you sign in with):

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = 'you@example.com';
```

After that, admins can give or remove admin access from a person's page under **Users**.

- **Overview**: counts and 30-day trends. Admins never see money amounts, proofs, dreams, chat or
  coach conversations; every admin screen reads through database functions that return counts,
  account details and the short excerpt a reporter flagged.
- **Users**: search by name, username or email; suspend with a reason or lift a suspension.
  A suspended person stays signed in only to be shown the reason at `/suspended`. The API refuses
  every other request from them (`check_request`, installed as PostgREST's pre-request check),
  and restrictive row-level policies lock every table and storage as a second layer.
- **Reports**: open reports from all squads, flagged when no squad admin is able to close them
  or when they have waited more than three days.
- **Library**: create, edit, retire and restore ASCEND templates; remove templates members published.
  Copies people already made are never changed.
- **System**: which server settings are present (never their values), a one-request AI check,
  announcements to everyone (three a day at most) and the log of every admin action.

### Public community

Migration `20261222000001_public_community.sql`. "Public" means every signed-in ASCEND member,
never the open internet.

- A person is in the community only while their profile visibility is **Public** (they join from
  `/community` or in Profile & Settings, and can leave at any time). Everyone else can read the
  community but does not appear in it and cannot post.
- **Feed**: challenges verified with visibility Public, level-ups, badges, and short updates
  (three a day). Respect reactions only; no comments. Filter by Everyone or Following.
- **People** and **public profiles** (`/community/u/<username>`): name, photo, level, frame, mission
  statement, bio, pillar scores, badges, and only the challenges and dreams marked Public.
  Money figures, targets, proofs and emails are never included, whatever the money setting says.
- **Leaderboard**: XP earned this week, this month or all time. Never money.
- **Templates**: a template published to the squad can also be shared with everyone; it appears
  under "From the community" in the library.
- **Safety**: blocking hides two people from each other everywhere and ends any following;
  reports about public posts, profiles and templates go to the platform admins' queue; an admin
  can remove a profile from the community without suspending the account.
- The new tables (`community_posts`, `community_respects`, `follows`) have no client access at
  all; everything goes through database functions that apply the rules above.
- Running the migration moves anyone whose profile was already set to Public back to "My squad",
  because that setting had no effect before and nobody chose it knowing what it now does.

### Installable app and push notifications

Migration `20261223000001_push.sql`.

- **Install**: `src/app/manifest.ts`, the icons in `public/icons/` and `public/sw.js` make ASCEND
  installable from Chrome, Edge and Android browsers, and from Safari on iPhone and iPad
  (Share → Add to Home Screen). Profile & Settings → App has an install button where the browser
  offers one and instructions where it does not; phones also get a one-line banner that can be closed.
- **Offline**: the service worker caches nothing personal. With no connection, page loads show
  `public/offline.html` instead of the browser's error.
- **Push**: a person turns push on per device (Profile & Settings → App). The settings table has a
  Push column next to In app and Email. Subscriptions live in `push_subscriptions`, which no client
  can read. Messages are encrypted for the device and signed with the server's VAPID key
  (`src/lib/push.ts`).
- **When pushes go out**: right after the page load or action that created the notification
  (`after()` in the app layout), and from the scheduled job. Each notification is claimed by one
  sender only, so nothing is delivered twice.
- **Safety**: the server only posts to the real push services (Google, Mozilla, Apple, Microsoft);
  any other address is dropped without being contacted. Devices the push service reports as gone
  are forgotten. Signing out removes the device, and suspended accounts are not pushed.
- **Setup**: create the key pair once with `npx web-push generate-vapid-keys` and set
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (plus `SUPABASE_SERVICE_ROLE_KEY`, already
  used by the scheduled job). Without them the app still installs and notifications stay in the app.

### Launch readiness

Migration `20261224000001_launch.sql`. Open **Admin → Launch check** on the live site: it checks that
deployment and its database each time and says what is ready, what to check and what to fix.

- **Database**: every migration file has been run, starting content is loaded, storage buckets
  exist, every table has row-level security, the suspended-account request check is installed.
- **Site address and sign-in**: `NEXT_PUBLIC_SITE_URL` is a public https address; the exact Site URL
  and Redirect URL to paste into Supabase Auth, and the Google redirect URI.
- **Daily job**: each run is recorded in `job_runs`. The page shows when the schedule last ran,
  flags it when it has not run for 36 hours, and has a "Run the daily job now" button.
- **Email**: "Send me a test email" sends to the admin's own address and shows the provider's
  reason when it refuses (for example an unverified domain).
- **Push, AI, Strava, Fitbit**: whether each is set up, how to test it, and the steps and addresses
  to register with Strava and Fitbit.
- **Hardening**: signed-out visitors hold no table permissions except reading levels, and no
  function except the request check; members no longer hold TRUNCATE. Every response carries
  `X-Frame-Options: DENY`, `nosniff`, a referrer policy, HSTS and a permissions policy.
- **`/api/health`** answers `{ ok, app, database }` for an uptime monitor. `robots.txt` keeps search
  engines out of everything behind sign-in.

### Comments on public posts

Migration `20261225000001_comments_monitoring.sql`. Members of the public community can comment on
any post they can see (1–500 characters, 30 an hour). The post's author is notified. A comment can
be deleted by its author or the post's author, and reported to the platform admins like a post.
`community_comments` has no direct client access; everything goes through `community_comment`,
`delete_community_comment` and `community_comments_of`.

### Error monitoring

Built in, with no outside service. `src/instrumentation.ts` records every error the server catches
(pages, actions, API routes); browsers report uncaught errors to `POST /api/errors` (same-site
only, size-limited, capped per hour in the database). Errors are grouped so one bug is one row in
`error_events`, kept for 90 days, and never store query strings. **Admin → Errors** lists them with
counts, where they happened and the technical detail; "Send a test error" proves it works on the
live site. When email is set up, admins are emailed the first time a problem appears and again if
it returns after being resolved. Needs `SUPABASE_SERVICE_ROLE_KEY`.

### Backups

`.github/workflows/backup.yml` takes a full copy of the hosted database every day at 03:00 UTC
with `pg_dump`, encrypts it (AES-256, because this repository is public) and stores it as a
workflow artifact for 30 days. Each run is recorded in `job_runs`, and **Admin → Launch check**
shows when the last good backup was taken.

Set two repository secrets (GitHub → Settings → Secrets and variables → Actions):

- `SUPABASE_DB_URL`: the "Session pooler" connection string from Supabase → Connect, with the
  database password filled in.
- `BACKUP_PASSPHRASE`: a long random phrase. Keep a copy somewhere safe: without it a backup
  cannot be opened.

To restore: download the artifact from the workflow run (GitHub → Actions → Database backup),
unzip it, then

```bash
gpg --decrypt --output ascend.dump ascend-YYYY-MM-DD.dump.gpg
```

```bash
pg_restore --clean --if-exists --no-owner --no-privileges --dbname "$SUPABASE_DB_URL" ascend.dump
```

Restore into a new, empty Supabase project first if you only want to look at old data. Files in
Storage (photos, proof files) are not in the database copy.

### Privacy policy, terms and account deletion

`/privacy` and `/terms` are public pages, linked from the landing page footer, the sign-up form
and the profile. They describe what this code actually does. Set `LEGAL_OPERATOR_NAME`,
`LEGAL_CONTACT_EMAIL` and `LEGAL_COUNTRY` so they name who runs the site; the Launch check fails
until they are set. The minimum age is `MIN_AGE` in `src/lib/legal.ts` (16). **Have a lawyer read
both pages before opening to the public.**

**Profile → Delete account** removes the person's sign-in, profile, challenges, proof files,
dreams, coach conversations, posts, comments, messages and connections. A squad they led passes to
its longest-standing member. Needs `SUPABASE_SERVICE_ROLE_KEY`.

### Today, pauses, breaks and quiet hours

Migration `20261226000001_rhythm.sql`.

- **Today** (`src/lib/today.ts`, `src/components/today-panel.tsx`) is worked out from real rows: active challenges, this week's logs and XP, linked dreams and squad reviews. A challenge past its date is never a "today" item; it is listed once under "Needs a decision".
- **Pause** (`pause_challenge`, `resume_challenge`): a paused mission leaves Today and gets no reminders. Resuming moves its date forward by every day it was paused.
- **Break** (`start_break`, `end_break`, 1 to 60 days): nothing is due, deadline and streak reminders stop, and the weeks it covers neither add to the streak nor end it. When it ends, by hand or by itself, every running date moves forward by the days taken.
- **Welcome back** (`welcome_back`): after seven or more days with nothing logged, Today offers to move every running date forward by the days away, or to keep the dates. XP, level and verified work are never touched.
- **Quiet hours** (`set_quiet_hours`): no push and no email inside the chosen hours in the person's own time zone. They wait and go out with the next send.
- Dates of a running challenge still cannot be edited directly. They move only inside these database functions.
- The XP and streak-bonus rules are unchanged.
- From this file on, each migration adds its own row to `migration_files`; the app lists the files it expects in `src/lib/migration-list.ts` and the Launch check reports any that are missing.

### Pillar journeys and skill trees

Migration `20261227000001_skills.sql`. Pages at `/journey/<pillar>`.

- A pillar score has named stages (`src/lib/pillar-rank.ts`): 0 Starting out, 10 Foundation, 25 Momentum, 50 Strength, 75 Depth, 100 Mastery. The score itself is still raised only by verified challenges.
- Each pillar has nine skills in three paths. A self-verified challenge in the pillar earns 1 skill point, one verified with proof or by peers earns 2. Points are counted from `verifications` every time and never stored, so they cannot be edited.
- `unlock_skill` checks the order (the step before must be unlocked) and the balance, and takes a per-person lock so two requests cannot spend the same points. `user_skills` has no client write access.
- Skills are recognition only. They change no XP, score or level.

### Moments and personal records

Migration `20261228000001_moments.sql`.

- A trigger on `user_challenges.progress` records the first time a challenge crosses 25%, 50% and 75% in `challenge_moments`. Deleting a log later does not erase a moment. The migration back-fills running challenges from their logs.
- `my_records()` works out the person's own bests (longest streak, most XP in a week, most sessions and active days in a week, most verified in a month, longest challenge finished). On completion a record is announced only when it beats an earlier period.
- The completion card stays mounted after the page refreshes, and its XP counts up to the number the database awarded (`src/components/count-up.tsx`). With reduced motion the number is simply shown.

### Seasons and squad achievements

Migration `20261229000001_seasons.sql`. Admin page at `/admin/seasons`.

- A season has a title, dates (one week to four months), an optional pillar and a shared target of verified challenges. Only one can cover any date.
- Joining is opt-in. A verified challenge counts when its owner had already joined, it falls inside the season's dates, and it matches the pillar if one is set.
- Reaching the target marks the season complete and gives its badge to everyone who contributed. A season gives no XP, counts no money and ranks nobody; the card shows the shared total, your own part and your squad's part.
- A season nobody joined can be deleted; one with members can only be ended, after its first week.
- `squad_achievements()` returns six achievements a squad earns as a whole, counted from members' verifications since they joined, completed squad missions and peer reviews.

### Patterns

`src/lib/insights.ts`, shown at `/coach?tab=patterns`. No migration.

- Counts over the person's own rows: the weekday most sessions land on, a running pillar with nothing logged for three weeks, finish rate by challenge length, the last fortnight against the one before, and how wins were verified.
- No AI is involved. Each observation states what it is based on, appears only above a minimum amount of data, and changes nothing by itself.

### First five minutes

Migration `20261230000001_first_steps.sql`.

- Sign-up lists the three things that happen next.
- Onboarding opens with a short intro (what will be asked, that answers are private and saved as you go, that nothing starts without approval). People who already have answers, or are redoing onboarding, skip it.
- Each question carries a section label. The skills, habits and obstacles questions offer ideas to tap; a tap writes the idea into the answer and a second tap removes it.
- Mission Control shows a **First steps** list until its five steps are done or the person hides it. Every step is read from real data by `my_first_steps()`; only the choice to hide is stored (`first_steps`). The list stays hidden until the migration has been run.

### Admin analytics

Migration `20261231000001_analytics.sql`. Admin page at `/admin/analytics`, read through `admin_analytics()` (admins only).

- **Active** means someone did something real in the period: logged progress, submitted proof, started or completed a challenge, checked in or added a dream. Opening the app does not count, and a saved draft does not count. Weeks run Monday to Sunday, UTC.
- Key numbers: active in the last 7 and 28 days, weekly return (7-day over 28-day), and people who have a running challenge but nothing done in 14 days.
- Twelve-week charts of active people, new accounts and verified challenges.
- Retention by sign-up week for the last eight weeks: the share of each week's sign-ups active 0–7 weeks later.
- The funnel from sign-up to a verified challenge, and the median time from sign-up to finished onboarding and to first logged progress.
- Counts only. No names, money, proofs or messages. Until the migration is run the page names the file to run.

### Languages

English and European Portuguese (Portugal / Angola). Migration `20270101000001_language.sql`.

- The language follows the browser, and can be changed on the landing, sign-in and legal pages and under Profile & Settings. The choice is kept in a cookie and on the account (`profiles.locale`), so emails and push messages use it too.
- The English sentence is the key: `t("Welcome back, {name}.", { name })`. Server code uses `getT()` from `src/lib/i18n/server.ts`, client components `useT()` from `src/lib/i18n/client.tsx`. A sentence with no translation is shown in English.
- Dictionaries are in `src/lib/i18n/pt/`, one file per part of the app. `node scripts/i18n-check.js` lists sentences passed to `t()` that have no translation.
- Seeded content (levels, badges, skills, library templates), the rules the database explains, and notifications are translated when shown. What people write themselves is never translated.
- ASCEND AI is asked to answer in the person's language; the built-in fallback answers are translated.
- The Admin area stays in English.

## Tests

```bash
npm run test:e2e
```

runs the browser tests in `tests/e2e/` against a real local copy of ASCEND: a real Postgres with
every migration applied, the real sign-in service and the app itself. Outside services (AI,
Strava, Fitbit, Open Library, email, push) are replaced by small stand-ins in `tests/e2e/mocks/`.
The tests run in seven stages, each from an empty database: `core`, `early`, `growth`, `admin`, `apps`, `launch`, `push`
(`node tests/e2e/run.js core` runs one). Output and screenshots go to `tests/e2e/.output/`.

`.github/workflows/ci.yml` runs lint, the type check, a production build and all seven stages on
every push and pull request.

## Local database without the Supabase images

`npx supabase start` is the normal way to run Supabase locally. Where its Docker images cannot be
pulled, `scripts/local-stack/start.sh` assembles a stand-in from a system Postgres 16, the Supabase
Auth image and a PostgREST binary (downloaded to `.local-stack/postgrest` on first run). It has no Storage service, so
avatar upload cannot be exercised there.
