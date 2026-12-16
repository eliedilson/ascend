-- ASCEND: a kinder rhythm. Pause a mission, take a break, quiet hours, and coming back.
-- Run after 20261225000001_comments_monitoring.sql.
--
-- Nothing here takes anything away from anyone: a pause or a break moves dates forward,
-- holds the streak, and silences reminders. XP rules are unchanged.

-- ───────────────────────────── Which files have been run ─────────────────────────────
-- From here on each migration adds its own row, so the launch check no longer needs
-- rewriting every time. The app holds the list it expects and compares.
create table public.migration_files (
  file text primary key,
  label text not null,
  marker text not null
);
alter table public.migration_files enable row level security;
revoke all on public.migration_files from anon, authenticated;
insert into public.migration_files (file, label, marker) values
  ('20261214000001_foundation.sql', 'Foundation', 'public.profiles'),
  ('20261215000001_challenge_engine.sql', 'Challenge engine', 'public.verifications'),
  ('20261216000001_community.sql', 'Squads', 'public.squads'),
  ('20261217000001_dream_builder.sql', 'Dream Builder', 'public.dreams'),
  ('20261218000001_coach.sql', 'Coach and notifications', 'public.notifications'),
  ('20261219000001_spec_gaps.sql', 'Duels and templates', 'public.template_uses'),
  ('20261220000001_admin.sql', 'Admin dashboard', 'public.platform_admins'),
  ('20261221000001_integrations.sql', 'Connected apps', 'public.integrations'),
  ('20261222000001_public_community.sql', 'Public community', 'public.community_posts'),
  ('20261223000001_push.sql', 'Push notifications', 'public.push_subscriptions'),
  ('20261224000001_launch.sql', 'Launch readiness', 'public.job_runs'),
  ('20261225000001_comments_monitoring.sql', 'Comments and monitoring', 'public.error_events'),
  ('20261226000001_rhythm.sql', 'Pause, breaks and quiet hours', 'public.breaks');

-- ───────────────────────────── Columns ─────────────────────────────
alter table public.user_challenges add column paused_at timestamptz;

alter table public.profiles
  add column quiet_start smallint check (quiet_start between 0 and 23),
  add column quiet_end smallint check (quiet_end between 0 and 23),
  add column timezone text not null default 'UTC' check (char_length(timezone) <= 64);

-- A planned break ('break') holds the streak for the weeks it covers. Coming back after
-- time away ('return') only moves dates; it is recorded so it cannot be applied twice.
create table public.breaks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'break' check (kind in ('break', 'return')),
  started_on date not null,
  until_on date not null,
  ended_on date,
  days_moved integer not null default 0,
  created_at timestamptz not null default now(),
  check (until_on >= started_on)
);
create index breaks_user_idx on public.breaks (user_id, started_on desc);
create unique index breaks_one_open on public.breaks (user_id) where ended_on is null;
alter table public.breaks enable row level security;
create policy "users read their own breaks" on public.breaks
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.breaks from anon;
revoke insert, update, delete on public.breaks from authenticated;

-- ───────────────────────────── Dates may move, but only through these functions ─────────────────────────────
create or replace function public.protect_running_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'draft' and new.status = 'draft' then
    raise exception 'a started challenge cannot go back to draft' using errcode = 'P0001';
  end if;
  -- Pausing, resuming, a break and coming back move dates from inside the database.
  if coalesce(current_setting('ascend.moving_dates', true), '') = 'on' then
    return new;
  end if;
  if new.paused_at is distinct from old.paused_at then
    raise exception 'use pause and resume to change this' using errcode = 'P0001';
  end if;
  if old.status = 'active' and new.status = 'active'
     and (new.deadline, new.start_date) is distinct from (old.deadline, old.start_date)
     and new.extended_at is not distinct from old.extended_at then
    raise exception 'use an extension to change the deadline of a running challenge' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.on_break(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.breaks where user_id = p_user and kind = 'break' and ended_on is null);
$$;

-- Moves every running, un-paused deadline forward. Internal.
create or replace function public.move_open_dates(p_user uuid, p_days integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer := 0;
begin
  if p_days is null or p_days <= 0 then return 0; end if;
  perform set_config('ascend.moving_dates', 'on', true);
  update public.user_challenges set deadline = deadline + p_days
  where user_id = p_user and status = 'active' and paused_at is null and deadline is not null;
  get diagnostics n = row_count;
  perform set_config('ascend.moving_dates', 'off', true);
  return n;
end;
$$;

-- ───────────────────────────── Pause and resume one mission ─────────────────────────────
create or replace function public.pause_challenge(p_user_challenge_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into uc from public.user_challenges where id = p_user_challenge_id and user_id = uid for update;
  if not found then raise exception 'challenge not found' using errcode = 'P0001'; end if;
  if uc.status <> 'active' then raise exception 'only a running challenge can be paused' using errcode = 'P0001'; end if;
  if uc.paused_at is not null then raise exception 'this challenge is already paused' using errcode = 'P0001'; end if;
  if uc.verification_requested_at is not null then
    raise exception 'this challenge is with your squad for review' using errcode = 'P0001';
  end if;
  perform set_config('ascend.moving_dates', 'on', true);
  update public.user_challenges set paused_at = now() where id = uc.id;
  perform set_config('ascend.moving_dates', 'off', true);
end;
$$;

-- Resuming gives back every day the mission was paused.
create or replace function public.resume_challenge(p_user_challenge_id uuid)
returns date language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges;
  v_days integer;
  v_deadline date;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into uc from public.user_challenges where id = p_user_challenge_id and user_id = uid for update;
  if not found then raise exception 'challenge not found' using errcode = 'P0001'; end if;
  if uc.status <> 'active' or uc.paused_at is null then
    raise exception 'this challenge is not paused' using errcode = 'P0001';
  end if;
  v_days := greatest(0, current_date - (uc.paused_at at time zone 'UTC')::date);
  v_deadline := uc.deadline + v_days;
  perform set_config('ascend.moving_dates', 'on', true);
  update public.user_challenges set paused_at = null, deadline = v_deadline where id = uc.id;
  perform set_config('ascend.moving_dates', 'off', true);
  return v_deadline;
end;
$$;

-- ───────────────────────────── Break mode ─────────────────────────────
create or replace function public.start_break(p_days integer)
returns date language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_days is null or p_days < 1 or p_days > 60 then
    raise exception 'a break lasts between 1 and 60 days' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.breaks where user_id = uid and ended_on is null) then
    raise exception 'you are already on a break' using errcode = 'P0001';
  end if;
  insert into public.breaks (user_id, kind, started_on, until_on) values (uid, 'break', current_date, current_date + p_days);
  return current_date + p_days;
end;
$$;

-- Ends the break and moves every running date forward by the days actually taken.
create or replace function public.finish_break(p_user uuid, p_today date)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  b public.breaks;
  v_end date;
  v_days integer;
begin
  select * into b from public.breaks where user_id = p_user and kind = 'break' and ended_on is null for update;
  if not found then return 0; end if;
  v_end := least(greatest(p_today, b.started_on), b.until_on);
  v_days := v_end - b.started_on;
  update public.breaks set ended_on = v_end, days_moved = v_days where id = b.id;
  perform public.move_open_dates(p_user, v_days);
  return v_days;
end;
$$;

create or replace function public.end_break()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.on_break(uid) then raise exception 'you are not on a break' using errcode = 'P0001'; end if;
  return public.finish_break(uid, current_date);
end;
$$;

-- A break that has run its course ends by itself. Internal; safe to call any number of times.
create or replace function public.settle_break(p_user uuid, p_today date default current_date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.breaks where user_id = p_user and kind = 'break' and ended_on is null and until_on < p_today) then
    perform public.finish_break(p_user, p_today);
  end if;
end;
$$;

-- ───────────────────────────── Coming back after time away ─────────────────────────────
-- The last day anything happened: a logged step, a verification, a challenge created,
-- or the end of a break or of an earlier return.
create or replace function public.last_active_on(p_user uuid)
returns date language sql stable security definer set search_path = '' as $$
  select max(d) from (
    select max(logged_on) as d from public.progress_logs where user_id = p_user
    union all select max((verified_at at time zone 'UTC')::date) from public.verifications where user_id = p_user
    union all select max((created_at at time zone 'UTC')::date) from public.user_challenges where user_id = p_user
    union all select max(coalesce(ended_on, until_on)) from public.breaks where user_id = p_user
  ) x;
$$;

-- What the app needs to know to greet someone: an open break, and days away.
create or replace function public.my_rhythm()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.breaks;
  v_last date;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform public.settle_break(uid);
  select * into b from public.breaks where user_id = uid and kind = 'break' and ended_on is null;
  v_last := public.last_active_on(uid);
  return jsonb_build_object(
    'break', case when b.id is null then null else jsonb_build_object('started_on', b.started_on, 'until_on', b.until_on) end,
    'away_days', case when b.id is not null or v_last is null then 0 else greatest(0, current_date - v_last) end,
    'open', (select count(*) from public.user_challenges where user_id = uid and status = 'active' and paused_at is null),
    'held', coalesce((select jsonb_agg(jsonb_build_object('from', started_on, 'to', coalesce(ended_on, until_on)))
                      from public.breaks where user_id = uid and kind = 'break'), '[]'::jsonb));
end;
$$;

-- After a week or more away: move every running date forward by the days away, or keep
-- the dates as they are. Either way the gap is closed and is not offered again.
create or replace function public.welcome_back(p_move boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_last date;
  v_gap integer;
  v_days integer := 0;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.on_break(uid) then raise exception 'you are on a break; end it first' using errcode = 'P0001'; end if;
  v_last := public.last_active_on(uid);
  v_gap := current_date - v_last;
  if v_last is null or v_gap < 7 then raise exception 'there is nothing to move' using errcode = 'P0001'; end if;
  if p_move then v_days := least(v_gap, 90); end if;
  insert into public.breaks (user_id, kind, started_on, until_on, ended_on, days_moved)
  values (uid, 'return', v_last, current_date, current_date, v_days);
  perform public.move_open_dates(uid, v_days);
  return v_days;
end;
$$;

-- ───────────────────────────── Streak: a planned break holds it ─────────────────────────────
-- Same rule as before, except that a week covered by a planned break neither adds to
-- the streak nor ends it.
create or replace function public.weekly_streak(p_user_id uuid, p_now timestamptz default now())
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  cursor_week date := date_trunc('week', p_now at time zone 'UTC')::date;
  streak integer := 0;
  guard integer := 0;
  has_week boolean;
begin
  if not exists (
    select 1 from public.verifications v
    where v.user_id = p_user_id and date_trunc('week', v.verified_at at time zone 'UTC')::date = cursor_week
  ) then
    cursor_week := cursor_week - 7;
  end if;
  loop
    guard := guard + 1;
    exit when guard > 600;
    has_week := exists (
      select 1 from public.verifications v
      where v.user_id = p_user_id and date_trunc('week', v.verified_at at time zone 'UTC')::date = cursor_week);
    if has_week then
      streak := streak + 1;
    elsif not exists (
      select 1 from public.breaks b
      where b.user_id = p_user_id and b.kind = 'break'
        and b.started_on <= cursor_week + 6 and coalesce(b.ended_on, b.until_on) >= cursor_week) then
      exit;
    end if;
    cursor_week := cursor_week - 7;
  end loop;
  return streak;
end;
$$;

-- ───────────────────────────── Quiet hours ─────────────────────────────
create or replace function public.set_quiet_hours(p_start integer, p_end integer, p_timezone text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if (p_start is null) <> (p_end is null) then
    raise exception 'set both a start and an end, or neither' using errcode = 'P0001';
  end if;
  if p_start is not null and (p_start < 0 or p_start > 23 or p_end < 0 or p_end > 23 or p_start = p_end) then
    raise exception 'choose two different hours' using errcode = 'P0001';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'that time zone is not recognised' using errcode = 'P0001';
  end if;
  update public.profiles set quiet_start = p_start, quiet_end = p_end, timezone = p_timezone where id = uid;
end;
$$;

create or replace function public.in_quiet_hours(p_user uuid, p_now timestamptz default now())
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  p record;
  h integer;
begin
  select quiet_start, quiet_end, timezone into p from public.profiles where id = p_user;
  if not found or p.quiet_start is null or p.quiet_end is null then return false; end if;
  begin
    h := extract(hour from p_now at time zone p.timezone)::integer;
  exception when others then
    h := extract(hour from p_now at time zone 'UTC')::integer;
  end;
  if p.quiet_start < p.quiet_end then return h >= p.quiet_start and h < p.quiet_end; end if;
  return h >= p.quiet_start or h < p.quiet_end;
end;
$$;

-- Pushes wait while it is quiet for the person; they go out with the next send after.
create or replace function public.claim_pending_pushes(p_limit integer default 50)
returns table (id uuid, title text, body text, link text, endpoint text, p256dh text, auth text)
language sql security definer set search_path = '' as $$
  with picked as (
    select n.id from public.notifications n
    where n.push_status = 'pending' and n.created_at > now() - interval '1 day'
      and not public.in_quiet_hours(n.user_id)
    order by n.created_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  ), claimed as (
    update public.notifications n set push_status = 'sent' from picked where n.id = picked.id
    returning n.id, n.user_id, n.title, n.body, n.link
  )
  select c.id, c.title, c.body, c.link, s.endpoint, s.p256dh, s.auth
  from claimed c
  join public.push_subscriptions s on s.user_id = c.user_id
  join public.profiles p on p.id = c.user_id and p.suspended_at is null;
$$;

create or replace function public.pending_notification_emails(p_limit integer default 50)
returns table (id uuid, email text, title text, body text, link text)
language sql security definer set search_path = '' as $$
  select n.id, u.email::text, n.title, n.body, n.link
  from public.notifications n join auth.users u on u.id = n.user_id
  where n.email_status = 'pending' and n.created_at > now() - interval '3 days' and u.email is not null
    and not public.in_quiet_hours(n.user_id)
  order by n.created_at
  limit least(greatest(p_limit, 1), 200);
$$;

-- ───────────────────────────── Reminders respect pauses and breaks ─────────────────────────────
create or replace function public.generate_due_notifications(p_user uuid, p_today date default current_date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_today date := p_today;
  v_week date := date_trunc('week', p_today)::date;
  v_streak integer := public.weekly_streak(p_user, p_today::timestamp at time zone 'UTC' + interval '12 hours');
  v_partner uuid;
  v_started timestamptz;
  v_break boolean;
begin
  perform public.settle_break(p_user, p_today);
  v_break := public.on_break(p_user);
  -- Deadlines: three days before, one day before, and on the day.
  for r in
    select uc.id, c.title, (uc.deadline - v_today) as days_left
    from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
    where uc.user_id = p_user and uc.status = 'active' and uc.deadline is not null and (uc.deadline - v_today) in (0, 1, 3)
      and uc.paused_at is null and not v_break
  loop
    perform public.notify(p_user, 'deadline',
      case r.days_left when 0 then 'Due today: ' when 1 then 'Due tomorrow: ' else 'Due in 3 days: ' end || r.title,
      'Log your progress and add your proof before the deadline.', '/challenges/' || r.id, 'deadline:' || r.id || ':' || r.days_left);
  end loop;

  -- Streak at risk: a running streak, nothing verified this week, and the week is nearly over.
  if not v_break and extract(isodow from v_today) >= 5 and v_streak >= 1
     and not exists (select 1 from public.verifications v where v.user_id = p_user and v.verified_at >= v_week) then
    perform public.notify(p_user, 'streak_risk', 'Your ' || v_streak || '-week streak is at risk',
      'Verify one challenge before Sunday night to keep your XP bonus.', '/challenges', 'streak:' || v_week);
  end if;

  -- Accountability partner: a missed check-in yesterday, or a missed deadline.
  select case when user_a = p_user then user_b else user_a end, started_at into v_partner, v_started
  from public.accountability_pairs where status = 'active' and p_user in (user_a, user_b) limit 1;
  -- A partner who is on a break has not missed anything.
  if v_partner is not null and not public.on_break(v_partner) then
    if v_started < (v_today - 1)::timestamptz
       and not exists (select 1 from public.check_ins ci where ci.user_id = v_partner and ci.day = v_today - 1) then
      perform public.notify(p_user, 'partner', public.display_name_of(v_partner) || ' missed yesterday’s check-in',
        'A short message from you can make the difference.', '/squad?tab=partner', 'partner-checkin:' || (v_today - 1));
    end if;
    for r in
      select uc.id, c.title from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
      where uc.user_id = v_partner and uc.status = 'active' and uc.visibility <> 'private'
        and uc.deadline < v_today and uc.deadline >= v_today - 3 and uc.paused_at is null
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

-- ───────────────────────────── Launch check reads the list of files ─────────────────────────────
create or replace function public.admin_launch_check()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return jsonb_build_object(
    -- One marker per migration file: if the marker exists, the file was run.
    'migrations', (
      select jsonb_agg(jsonb_build_object('file', m.file, 'label', m.label, 'ok', to_regclass(m.marker) is not null) order by m.file)
      from public.migration_files m),
    'seed', jsonb_build_object(
      'levels', (select count(*) from public.levels),
      'badges', (select count(*) from public.badges),
      'templates', (select count(*) from public.challenges where is_template and author_id is null and retired_at is null)),
    'buckets', (
      select jsonb_agg(jsonb_build_object('id', b.id, 'ok', exists (select 1 from storage.buckets s where s.id = b.id)) order by b.id)
      from (values ('avatars'), ('proofs'), ('dreams')) as b(id)),
    -- The check that locks suspended accounts out of every request.
    'request_check', exists (
      select 1 from pg_catalog.pg_db_role_setting s join pg_catalog.pg_roles r on r.oid = s.setrole
      where r.rolname = 'authenticator' and exists (select 1 from unnest(s.setconfig) c where c like 'pgrst.db_pre_request=%check_request%')),
    'tables_without_rls', coalesce((
      select jsonb_agg(c.relname order by c.relname) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), '[]'::jsonb),
    'visitor_table_access', coalesce((
      select jsonb_agg(distinct g.table_name) from information_schema.role_table_grants g
      where g.grantee = 'anon' and g.table_schema = 'public' and g.table_name <> 'levels'), '[]'::jsonb),
    'admins', (select count(*) from public.platform_admins),
    'people', (select count(*) from public.profiles where onboarding_completed_at is not null),
    'job', jsonb_build_object(
      'last', (select jsonb_build_object('ran_at', j.ran_at, 'ok', j.ok, 'trigger', j.trigger, 'summary', j.summary)
               from public.job_runs j where j.job = 'daily' order by j.ran_at desc limit 1),
      'last_scheduled', (select max(ran_at) from public.job_runs where job = 'daily' and trigger = 'schedule'),
      'runs_7d', (select count(*) from public.job_runs where job = 'daily' and ran_at > now() - interval '7 days'),
      'failed_7d', (select count(*) from public.job_runs where job = 'daily' and not ok and ran_at > now() - interval '7 days')),
    'email', jsonb_build_object(
      'pending', (select count(*) from public.notifications where email_status = 'pending' and created_at > now() - interval '3 days'),
      'sent_7d', (select count(*) from public.notifications where email_status = 'sent' and created_at > now() - interval '7 days'),
      'failed_7d', (select count(*) from public.notifications where email_status = 'failed' and created_at > now() - interval '7 days')),
    'push', jsonb_build_object(
      'devices', (select count(*) from public.push_subscriptions),
      'pending', (select count(*) from public.notifications where push_status = 'pending' and created_at > now() - interval '1 day'),
      'sent_7d', (select count(*) from public.notifications where push_status = 'sent' and created_at > now() - interval '7 days')),
    'errors', jsonb_build_object(
      'open', (select count(*) from public.error_events where resolved_at is null),
      'new_24h', (select count(*) from public.error_events where first_seen > now() - interval '1 day')),
    -- The backup workflow records each run here.
    'backup', jsonb_build_object(
      'last', (select jsonb_build_object('ran_at', j.ran_at, 'ok', j.ok, 'summary', j.summary)
               from public.job_runs j where j.job = 'backup' order by j.ran_at desc limit 1),
      'last_ok', (select max(ran_at) from public.job_runs where job = 'backup' and ok)));
end;
$$;
-- ───────────────────────────── Who may call what ─────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.pause_challenge(uuid)', 'public.resume_challenge(uuid)', 'public.start_break(integer)',
    'public.end_break()', 'public.my_rhythm()', 'public.welcome_back(boolean)',
    'public.set_quiet_hours(integer, integer, text)', 'public.admin_launch_check()'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'public.on_break(uuid)', 'public.move_open_dates(uuid, integer)', 'public.finish_break(uuid, date)',
    'public.settle_break(uuid, date)', 'public.last_active_on(uuid)', 'public.in_quiet_hours(uuid, timestamptz)',
    'public.weekly_streak(uuid, timestamptz)', 'public.generate_due_notifications(uuid, date)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['public.claim_pending_pushes(integer)', 'public.pending_notification_emails(integer)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
