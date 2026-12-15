-- ASCEND · Phase 5 · ASCEND AI Coach
-- Coach conversations, weekly and monthly reports, badge awarding and celebrations,
-- notifications with per-type settings, and the book quiz proof.
--
-- Rules enforced here:
--   * badges are awarded only by the database, from verified work;
--   * notifications are written only by the database; people can read, mark and delete their own;
--   * a quiz's answer key is never readable by the browser, and a passed quiz is what creates the proof.

-- ───────────────────────────── Coach conversations ─────────────────────────────
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'New conversation' check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_conversations_user_idx on public.ai_conversations (user_id, updated_at desc);
alter table public.ai_conversations enable row level security;
create policy "users read their own conversations" on public.ai_conversations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users start their own conversations" on public.ai_conversations
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "users update their own conversations" on public.ai_conversations
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "users delete their own conversations" on public.ai_conversations
  for delete to authenticated using (user_id = (select auth.uid()));
revoke update on public.ai_conversations from anon, authenticated;
grant update (title, updated_at) on public.ai_conversations to authenticated;

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(btrim(content)) between 1 and 8000),
  -- Who wrote an assistant message: the AI provider, or ASCEND's built-in coach when it is unavailable.
  source text not null default 'user' check (source in ('user', 'ai', 'library')),
  created_at timestamptz not null default now()
);
create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at);
alter table public.ai_messages enable row level security;
create policy "users read their own coach messages" on public.ai_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users add messages to their own conversations" on public.ai_messages
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = (select auth.uid()))
  );
revoke update, delete on public.ai_messages from anon, authenticated;

-- ───────────────────────────── Reports ─────────────────────────────
create table public.ai_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('weekly', 'monthly')),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  stats jsonb not null,
  narrative jsonb not null,
  source text not null check (source in ('ai', 'library')),
  created_at timestamptz not null default now(),
  unique (user_id, kind, period_start)
);
alter table public.ai_reports enable row level security;
create policy "users read their own reports" on public.ai_reports
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users save their own reports" on public.ai_reports
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "users refresh their own reports" on public.ai_reports
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "users delete their own reports" on public.ai_reports
  for delete to authenticated using (user_id = (select auth.uid()));

alter table public.ai_requests drop constraint ai_requests_kind_check;
alter table public.ai_requests add constraint ai_requests_kind_check
  check (kind in ('starter_plan', 'replace', 'suggestions', 'mission', 'smaller', 'dream', 'coach', 'report', 'quiz'));

-- ───────────────────────────── Notifications ─────────────────────────────
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in (
    'deadline', 'streak_risk', 'verification_request', 'verification_result',
    'partner', 'ai_suggestion', 'squad_activity', 'report_ready', 'achievement')),
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 600),
  link text check (link is null or (char_length(link) <= 300 and link ~ '^/')),
  -- One notification per event: the same key is never delivered twice.
  dedupe_key text not null check (char_length(dedupe_key) <= 200),
  in_app boolean not null default true,
  email_status text not null default 'none' check (email_status in ('none', 'pending', 'sent', 'failed')),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_email_idx on public.notifications (created_at) where email_status = 'pending';
alter table public.notifications enable row level security;
create policy "users read their own notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users mark their own notifications" on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "users delete their own notifications" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- A missing row means the default for that type.
create table public.notification_prefs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in (
    'deadline', 'streak_risk', 'verification_request', 'verification_result',
    'partner', 'ai_suggestion', 'squad_activity', 'report_ready', 'achievement')),
  in_app boolean not null default true,
  email boolean not null default false,
  primary key (user_id, type)
);
alter table public.notification_prefs enable row level security;
create policy "users read their own notification settings" on public.notification_prefs
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users set their own notification settings" on public.notification_prefs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "users change their own notification settings" on public.notification_prefs
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Email is on by default only for things that are time-critical or need the person to act.
create or replace function public.notification_email_default(p_type text)
returns boolean language sql immutable set search_path = '' as $$
  select p_type in ('deadline', 'streak_risk', 'verification_request', 'partner', 'report_ready');
$$;

create or replace function public.notify(p_user uuid, p_type text, p_title text, p_body text, p_link text, p_dedupe text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_in_app boolean;
  v_email boolean;
begin
  if p_user is null then return; end if;
  select in_app, email into v_in_app, v_email from public.notification_prefs where user_id = p_user and type = p_type;
  if not found then
    v_in_app := true;
    v_email := public.notification_email_default(p_type);
  end if;
  if not v_in_app and not v_email then return; end if;
  insert into public.notifications (user_id, type, title, body, link, dedupe_key, in_app, email_status)
  values (p_user, p_type, left(p_title, 200), left(coalesce(p_body, ''), 600), p_link, left(p_dedupe, 200), v_in_app,
          case when v_email then 'pending' else 'none' end)
  on conflict (user_id, dedupe_key) do nothing;
end;
$$;
revoke execute on function public.notify(uuid, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.display_name_of(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(display_name), ''), username) from public.profiles where id = p_user;
$$;
revoke execute on function public.display_name_of(uuid) from public, anon, authenticated;

-- ───────────────────────────── Badges ─────────────────────────────
alter table public.user_badges add column if not exists seen_at timestamptz;
alter table public.profiles add column if not exists celebrated_level smallint not null default 1;
update public.profiles set celebrated_level = level;

-- A person's verified challenges with their definitions, lower-cased for matching.
create or replace function public.verified_work(p_user uuid)
returns table (id uuid, title text, description text, unit text, pillars text[], duration_days integer, level text)
language sql stable security definer set search_path = '' as $$
  select uc.id, lower(c.title), lower(c.description), lower(c.unit), c.pillars::text[], c.duration_days::integer, v.level::text
  from public.user_challenges uc
  join public.challenges c on c.id = uc.challenge_id
  join public.verifications v on v.user_challenge_id = uc.id
  where uc.user_id = p_user and uc.status = 'completed';
$$;
revoke execute on function public.verified_work(uuid) from public, anon, authenticated;

-- Awards every badge the person has earned and does not have yet. Safe to call at any time.
create or replace function public.evaluate_badges(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  earned text[] := '{}';
  v_days integer;
begin
  if exists (select 1 from public.verified_work(p_user)) then earned := array_append(earned, 'first_challenge'); end if;
  if public.weekly_streak(p_user) >= 4 then earned := array_append(earned, 'streak_4_weeks'); end if;
  if exists (select 1 from public.verified_work(p_user) where level = 'peer') then earned := array_append(earned, 'first_peer_verify'); end if;
  if (select count(distinct p) from public.verified_work(p_user) w, unnest(w.pillars) p) >= 6 then earned := array_append(earned, 'all_pillars'); end if;

  if (select count(distinct pr.user_challenge_id) from public.proofs pr join public.verified_work(p_user) d on d.id = pr.user_challenge_id
      where pr.kind in ('book_summary', 'quiz')) >= 10 then
    earned := array_append(earned, 'ten_books');
  end if;
  if exists (select 1 from public.verified_work(p_user) where 'wealth' = any (pillars)
             and (title ~ '(revenue|first sale|paying customer|first client|first customer)' or unit ~ '(revenue|sale|customer|client)')) then
    earned := array_append(earned, 'first_revenue');
  end if;
  if exists (select 1 from public.verified_work(p_user) where 'wealth' = any (pillars) and duration_days >= 30 and title ~ '(budget|expense|spending)') then
    earned := array_append(earned, 'budget_30');
  end if;
  if (select coalesce(sum(l.amount), 0) from public.progress_logs l join public.verified_work(p_user) d on d.id = l.user_challenge_id
      where 'body' = any (d.pillars) and d.unit ~ '(workout|session|run|training|gym|swim|ride)') >= 20 then
    earned := array_append(earned, 'twenty_workouts');
  end if;
  if exists (select 1 from public.verified_work(p_user) where 'body' = any (pillars) and duration_days >= 21 and title ~ 'sleep') then
    earned := array_append(earned, 'sleep_21');
  end if;
  if exists (select 1 from public.verified_work(p_user) where duration_days >= 30 and title ~ '(gratitude|reflect|journal|pray|meditat)') then
    earned := array_append(earned, 'gratitude_30');
  end if;
  if exists (select 1 from public.verified_work(p_user) where title ~ '(serve|volunteer|help |mentor|donat)' or description ~ '(volunteer|serve others|serving|mentor)') then
    earned := array_append(earned, 'served_others');
  end if;

  if exists (select 1 from public.dreams where user_id = p_user and progress >= 25) then earned := array_append(earned, 'dream_25'); end if;
  if (select count(*) from public.pillar_scores where user_id = p_user and score >= 10) >= 6 then earned := array_append(earned, 'balanced_10'); end if;

  -- Longest run of consecutive daily check-ins.
  select coalesce(max(run), 0) into v_days from (
    select count(*) as run from (
      select day, day - (row_number() over (order by day))::integer as grp from public.check_ins where user_id = p_user
    ) s group by grp
  ) r;
  if v_days >= 30 then earned := array_append(earned, 'streak_30_days'); end if;

  insert into public.user_badges (user_id, badge_id)
  select p_user, b.id from public.badges b where b.id = any (earned)
  on conflict do nothing;
end;
$$;
revoke execute on function public.evaluate_badges(uuid) from public, anon, authenticated;

create or replace function public.badges_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.evaluate_badges(new.user_id);
  return new;
end;
$$;
create trigger verifications_award_badges after insert on public.verifications
  for each row execute function public.badges_after_change();
create trigger pillar_scores_award_badges after update of score on public.pillar_scores
  for each row when (new.score > old.score) execute function public.badges_after_change();
create trigger dreams_award_badges after update of progress on public.dreams
  for each row when (new.progress > old.progress) execute function public.badges_after_change();
create trigger check_ins_award_badges after insert on public.check_ins
  for each row execute function public.badges_after_change();

create or replace function public.notify_badge()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  b public.badges%rowtype;
begin
  select * into b from public.badges where id = new.badge_id;
  perform public.notify(new.user_id, 'achievement', 'Badge earned: ' || b.name, b.description, '/journey#achievements', 'badge:' || new.badge_id);
  return new;
end;
$$;
create trigger user_badges_notify after insert on public.user_badges
  for each row execute function public.notify_badge();

create or replace function public.notify_level_up()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(new.id, 'achievement',
    'Level ' || new.level || ' reached: ' || (select title from public.levels where level = new.level),
    'Earned through verified work across every pillar.', '/journey', 'level:' || new.level);
  return new;
end;
$$;
create trigger profiles_notify_level after update of level on public.profiles
  for each row when (new.level > old.level) execute function public.notify_level_up();

-- The celebration has been shown.
create or replace function public.mark_celebrated()
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.user_badges set seen_at = now() where user_id = uid and seen_at is null;
  update public.profiles set celebrated_level = level where id = uid and celebrated_level < level;
end;
$$;

-- Sharing a badge with the squad is the owner's choice.
alter table public.posts drop constraint posts_kind_check;
alter table public.posts add constraint posts_kind_check
  check (kind in ('update', 'challenge_completed', 'level_up', 'verification_request', 'mission_completed', 'badge'));

create or replace function public.share_badge(p_badge text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid;
  b public.badges%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.user_badges where user_id = uid and badge_id = p_badge) then
    raise exception 'you have not earned that badge' using errcode = 'P0001';
  end if;
  select squad_id into v_squad from public.squad_members where user_id = uid;
  if v_squad is null then raise exception 'join a squad to share badges' using errcode = 'P0001'; end if;
  if exists (select 1 from public.posts where author_id = uid and kind = 'badge' and meta ->> 'badge' = p_badge) then
    raise exception 'you have already shared this badge' using errcode = 'P0001';
  end if;
  select * into b from public.badges where id = p_badge;
  insert into public.posts (squad_id, author_id, kind, meta)
  values (v_squad, uid, 'badge', jsonb_build_object('badge', b.id, 'name', b.name, 'description', b.description, 'icon', b.icon));
end;
$$;

-- ───────────────────────────── Event notifications ─────────────────────────────
create or replace function public.notify_challenge_events()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_title text;
  v_level text;
  m record;
begin
  select c.title, c.verification_level::text into v_title, v_level from public.challenges c where c.id = new.challenge_id;

  if new.verification_requested_at is not null and old.verification_requested_at is null then
    for m in
      select sm.user_id from public.squad_members sm
      where sm.squad_id = (select squad_id from public.squad_members where user_id = new.user_id) and sm.user_id <> new.user_id
    loop
      perform public.notify(m.user_id, 'verification_request',
        public.display_name_of(new.user_id) || ' asks you to verify a challenge', v_title,
        '/squad/review/' || new.id, 'verify:' || new.id || ':' || extract(epoch from new.verification_requested_at)::bigint);
    end loop;
  end if;

  if new.verification_feedback is not null and new.verification_feedback is distinct from old.verification_feedback
     and new.verification_requested_at is null then
    perform public.notify(new.user_id, 'verification_result', 'Your squad sent a challenge back', v_title,
      '/challenges/' || new.id, 'returned:' || new.id || ':' || extract(epoch from now())::bigint);
  end if;

  if new.status = 'completed' and old.status <> 'completed' then
    if v_level = 'peer' then
      perform public.notify(new.user_id, 'verification_result', 'Your squad verified your challenge', v_title,
        '/challenges/' || new.id, 'verified:' || new.id);
    end if;
    perform public.notify(new.user_id, 'ai_suggestion', 'ASCEND AI has next steps for you',
      'You finished “' || v_title || '”. See what to take on next.', '/challenges/suggest', 'suggest:' || current_date);
  end if;
  return new;
end;
$$;
create trigger user_challenges_notify after update on public.user_challenges
  for each row execute function public.notify_challenge_events();

create or replace function public.notify_squad_post()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m record;
begin
  if new.kind <> 'update' or new.author_id is null then return new; end if;
  for m in select user_id from public.squad_members where squad_id = new.squad_id and user_id <> new.author_id loop
    if not exists (select 1 from public.blocks b where b.blocker_id = m.user_id and b.blocked_id = new.author_id) then
      perform public.notify(m.user_id, 'squad_activity', public.display_name_of(new.author_id) || ' posted in your squad',
        left(new.body, 140), '/squad', 'post:' || new.id);
    end if;
  end loop;
  return new;
end;
$$;
create trigger posts_notify after insert on public.posts
  for each row execute function public.notify_squad_post();

create or replace function public.notify_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  select author_id into v_owner from public.posts where id = new.post_id;
  if v_owner is not null and v_owner <> new.author_id
     and not exists (select 1 from public.blocks b where b.blocker_id = v_owner and b.blocked_id = new.author_id) then
    perform public.notify(v_owner, 'squad_activity', public.display_name_of(new.author_id) || ' commented on your post',
      left(new.body, 140), '/squad', 'comment:' || new.id);
  end if;
  return new;
end;
$$;
create trigger comments_notify after insert on public.comments
  for each row execute function public.notify_comment();

create or replace function public.notify_mission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m record;
begin
  for m in select user_id from public.squad_members where squad_id = new.squad_id and user_id <> new.created_by loop
    perform public.notify(m.user_id, 'squad_activity', 'New squad mission: ' || new.title, '', '/squad?tab=missions', 'mission:' || new.id);
  end loop;
  return new;
end;
$$;
create trigger squad_missions_notify after insert on public.squad_missions
  for each row execute function public.notify_mission();

create or replace function public.notify_partnership()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_other uuid;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    v_other := case when new.requested_by = new.user_a then new.user_b else new.user_a end;
    perform public.notify(v_other, 'partner', public.display_name_of(new.requested_by) || ' wants to be your accountability partner',
      'Accept or decline in your squad.', '/squad?tab=partner', 'pair-request:' || new.id);
  elsif tg_op = 'UPDATE' and new.status = 'active' and old.status = 'pending' then
    v_other := case when new.requested_by = new.user_a then new.user_b else new.user_a end;
    perform public.notify(new.requested_by, 'partner', public.display_name_of(v_other) || ' is now your accountability partner',
      'You can see each other’s daily check-ins.', '/squad?tab=partner', 'pair-active:' || new.id);
  end if;
  return new;
end;
$$;
create trigger accountability_pairs_notify after insert or update on public.accountability_pairs
  for each row execute function public.notify_partnership();

-- ───────────────────────────── Time-based notifications ─────────────────────────────
-- Everything that depends on the calendar. Each event has its own key, so running this
-- any number of times a day delivers each reminder once.
create or replace function public.generate_due_notifications(p_user uuid, p_today date default current_date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_today date := p_today;
  v_week date := date_trunc('week', p_today)::date;
  v_streak integer := public.weekly_streak(p_user, p_today::timestamp at time zone 'UTC' + interval '12 hours');
  v_partner uuid;
  v_started timestamptz;
begin
  -- Deadlines: three days before, one day before, and on the day.
  for r in
    select uc.id, c.title, (uc.deadline - v_today) as days_left
    from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
    where uc.user_id = p_user and uc.status = 'active' and uc.deadline is not null and (uc.deadline - v_today) in (0, 1, 3)
  loop
    perform public.notify(p_user, 'deadline',
      case r.days_left when 0 then 'Due today: ' when 1 then 'Due tomorrow: ' else 'Due in 3 days: ' end || r.title,
      'Log your progress and add your proof before the deadline.', '/challenges/' || r.id, 'deadline:' || r.id || ':' || r.days_left);
  end loop;

  -- Streak at risk: a running streak, nothing verified this week, and the week is nearly over.
  if extract(isodow from v_today) >= 5 and v_streak >= 1
     and not exists (select 1 from public.verifications v where v.user_id = p_user and v.verified_at >= v_week) then
    perform public.notify(p_user, 'streak_risk', 'Your ' || v_streak || '-week streak is at risk',
      'Verify one challenge before Sunday night to keep your XP bonus.', '/challenges', 'streak:' || v_week);
  end if;

  -- Accountability partner: a missed check-in yesterday, or a missed deadline.
  select case when user_a = p_user then user_b else user_a end, started_at into v_partner, v_started
  from public.accountability_pairs where status = 'active' and p_user in (user_a, user_b) limit 1;
  if v_partner is not null then
    if v_started < (v_today - 1)::timestamptz
       and not exists (select 1 from public.check_ins ci where ci.user_id = v_partner and ci.day = v_today - 1) then
      perform public.notify(p_user, 'partner', public.display_name_of(v_partner) || ' missed yesterday’s check-in',
        'A short message from you can make the difference.', '/squad?tab=partner', 'partner-checkin:' || (v_today - 1));
    end if;
    for r in
      select uc.id, c.title from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
      where uc.user_id = v_partner and uc.status = 'active' and uc.visibility <> 'private'
        and uc.deadline < v_today and uc.deadline >= v_today - 3
    loop
      perform public.notify(p_user, 'partner', public.display_name_of(v_partner) || ' missed a deadline',
        r.title, '/squad?tab=partner', 'partner-deadline:' || r.id);
    end loop;
  end if;

  -- Reports: last week's from Monday, last month's from the 1st — only once there is something to report.
  if exists (select 1 from public.user_challenges where user_id = p_user and status <> 'draft' and created_at < v_week) then
    perform public.notify(p_user, 'report_ready', 'Your weekly report is ready',
      'See what you completed last week and your three priorities for this one.', '/coach?tab=reports', 'weekly:' || (v_week - 7));
    if exists (select 1 from public.user_challenges where user_id = p_user and status <> 'draft'
               and created_at < date_trunc('month', v_today)) then
      perform public.notify(p_user, 'report_ready', 'Your monthly report is ready',
        'A pillar-by-pillar look at last month.', '/coach?tab=reports',
        'monthly:' || (date_trunc('month', v_today) - interval '1 month')::date);
    end if;
  end if;
end;
$$;
revoke execute on function public.generate_due_notifications(uuid, date) from public, anon, authenticated;

-- Called when the person opens the app.
create or replace function public.refresh_my_notifications()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform public.generate_due_notifications(uid);
  return (select count(*) from public.notifications where user_id = uid and in_app and read_at is null);
end;
$$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now()
  where user_id = (select auth.uid()) and read_at is null and (p_ids is null or id = any (p_ids));
$$;

-- For the scheduled job (service role only): everyone's reminders, then the emails waiting to go out.
create or replace function public.run_scheduled_notifications()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  n integer := 0;
begin
  for r in select id from public.profiles where onboarding_completed_at is not null loop
    perform public.generate_due_notifications(r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.pending_notification_emails(p_limit integer default 50)
returns table (id uuid, email text, title text, body text, link text)
language sql security definer set search_path = '' as $$
  select n.id, u.email::text, n.title, n.body, n.link
  from public.notifications n join auth.users u on u.id = n.user_id
  where n.email_status = 'pending' and n.created_at > now() - interval '3 days' and u.email is not null
  order by n.created_at
  limit least(greatest(p_limit, 1), 200);
$$;

create or replace function public.mark_notification_emails(p_ids uuid[], p_status text)
returns void language sql security definer set search_path = '' as $$
  update public.notifications set email_status = p_status
  where id = any (p_ids) and email_status = 'pending' and p_status in ('sent', 'failed');
$$;

revoke execute on function public.run_scheduled_notifications(), public.pending_notification_emails(integer),
  public.mark_notification_emails(uuid[], text) from public, anon, authenticated;
grant execute on function public.run_scheduled_notifications(), public.pending_notification_emails(integer),
  public.mark_notification_emails(uuid[], text) to service_role;
revoke execute on function public.refresh_my_notifications(), public.mark_notifications_read(uuid[]), public.mark_celebrated(),
  public.share_badge(text) from public, anon;
grant execute on function public.refresh_my_notifications(), public.mark_notifications_read(uuid[]), public.mark_celebrated(),
  public.share_badge(text) to authenticated;

-- ───────────────────────────── Book quiz ─────────────────────────────
create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  book text not null check (char_length(btrim(book)) between 2 and 200),
  -- [{ "question": "...", "options": ["a", "b", "c", "d"] }] — five of them.
  questions jsonb not null,
  answer_key smallint[] not null,
  score smallint,
  passed boolean,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index quiz_attempts_challenge_idx on public.quiz_attempts (user_challenge_id, created_at desc);
alter table public.quiz_attempts enable row level security;
create policy "users read their own quiz attempts" on public.quiz_attempts
  for select to authenticated using (user_id = (select auth.uid()));
-- The answer key is never selectable.
revoke all on public.quiz_attempts from anon, authenticated;
grant select (id, user_id, user_challenge_id, book, questions, score, passed, created_at, submitted_at)
  on public.quiz_attempts to authenticated;

-- Quizzes are created by the server only (service role), so nobody can write their own answer key.
create or replace function public.create_quiz_attempt(p_user uuid, p_user_challenge_id uuid, p_book text, p_questions jsonb, p_key smallint[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.user_challenges where id = p_user_challenge_id and user_id = p_user and status = 'active') then
    raise exception 'quizzes can only be taken on a running challenge' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) <> 5 or cardinality(p_key) <> 5
     or exists (select 1 from unnest(p_key) k where k not between 0 and 3) then
    raise exception 'a quiz has five questions with four options each' using errcode = 'P0001';
  end if;
  if (select count(*) from public.quiz_attempts
      where user_challenge_id = p_user_challenge_id and created_at > now() - interval '1 day') >= 3 then
    raise exception 'you can take three quizzes a day on a challenge; try again tomorrow' using errcode = 'P0001';
  end if;
  insert into public.quiz_attempts (user_id, user_challenge_id, book, questions, answer_key)
  values (p_user, p_user_challenge_id, btrim(p_book), p_questions, p_key)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.create_quiz_attempt(uuid, uuid, text, jsonb, smallint[]) from public, anon, authenticated;
grant execute on function public.create_quiz_attempt(uuid, uuid, text, jsonb, smallint[]) to service_role;

-- Grades a quiz once. Four or more correct answers out of five creates the proof.
create or replace function public.submit_quiz(p_attempt uuid, p_answers smallint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  a public.quiz_attempts%rowtype;
  v_score integer := 0;
  v_lessons text[];
  i integer;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into a from public.quiz_attempts where id = p_attempt and user_id = uid for update;
  if not found then raise exception 'quiz not found' using errcode = 'P0001'; end if;
  if a.submitted_at is not null then raise exception 'this quiz has already been answered' using errcode = 'P0001'; end if;
  if cardinality(p_answers) <> 5 then raise exception 'answer all five questions' using errcode = 'P0001'; end if;
  if exists (select 1 from public.user_challenges where id = a.user_challenge_id and verification_requested_at is not null) then
    raise exception 'this challenge is with your squad for verification and cannot be changed right now' using errcode = 'P0001';
  end if;

  for i in 1..5 loop
    if p_answers[i] = a.answer_key[i] then v_score := v_score + 1; end if;
  end loop;
  update public.quiz_attempts set score = v_score, passed = v_score >= 4, submitted_at = now() where id = a.id;

  if v_score >= 4 then
    select array_agg(left(q ->> 'question', 300)) into v_lessons
    from (select q from jsonb_array_elements(a.questions) q limit 3) s;
    insert into public.proofs (user_challenge_id, user_id, kind, body, lessons)
    values (a.user_challenge_id, uid, 'quiz',
      format('ASCEND AI quiz on “%s”: %s of 5 questions answered correctly on %s. The quiz was generated for this book and graded by ASCEND; the answer key was never shown before answering.',
             a.book, v_score, to_char(now(), 'YYYY-MM-DD')),
      v_lessons);
  end if;
  return jsonb_build_object('score', v_score, 'passed', v_score >= 4, 'answers', to_jsonb(a.answer_key));
end;
$$;
revoke execute on function public.submit_quiz(uuid, smallint[]) from public, anon;
grant execute on function public.submit_quiz(uuid, smallint[]) to authenticated;

-- ───────────────────────────── Catch up ─────────────────────────────
-- Award the badges people had already earned before badges were switched on.
do $$
declare
  r record;
begin
  for r in select id from public.profiles loop
    perform public.evaluate_badges(r.id);
  end loop;
end;
$$;
