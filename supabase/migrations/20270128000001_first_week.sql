-- ASCEND: the first week.
-- Run after 20270127000001_follow_on_programmes.sql.
--
-- A person's first seven days decide whether they stay. On days 2 to 7 the morning job sends
-- one short note, only to someone who has not logged anything yet that day. After day 7 the
-- notes stop for good. They have their own switch under Profile → Notifications, and they are
-- never emailed unless the person turns that on.
--
-- Admin → Analytics gets the numbers that say whether it works: who comes back on day 2, who
-- logs on three days of their first week, who is still there in week 2, and how often a note
-- was followed by a log the same day.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270128000001_first_week.sql', 'The first week', 'public.notifications_first_week_idx')
on conflict (file) do update set marker = excluded.marker;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'deadline', 'streak_risk', 'verification_request', 'verification_result',
  'partner', 'ai_suggestion', 'squad_activity', 'report_ready', 'achievement', 'announcement', 'first_week',
  'premium_receipt', 'premium_approved', 'premium_rejected', 'premium_voided', 'premium_changed', 'premium_ending', 'premium_ended'));
alter table public.notification_prefs drop constraint if exists notification_prefs_type_check;
alter table public.notification_prefs add constraint notification_prefs_type_check check (type in (
  'deadline', 'streak_risk', 'verification_request', 'verification_result',
  'partner', 'ai_suggestion', 'squad_activity', 'report_ready', 'achievement', 'announcement', 'first_week',
  'premium_receipt', 'premium_approved', 'premium_rejected', 'premium_voided', 'premium_changed', 'premium_ending', 'premium_ended'));

create index if not exists notifications_first_week_idx on public.notifications (created_at) where type = 'first_week';

-- ───────────────────────────── The notes ─────────────────────────────
-- Called by the scheduled job. Days are counted in Luanda; day 1 is the day the person started.
create or replace function public.first_week_notices(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_local timestamp := p_now at time zone 'Africa/Luanda';
  v_today date := v_local::date;
  r record;
  v_body text;
  n integer := 0;
begin
  -- Never in the night.
  if v_local::time < time '06:00' or v_local::time >= time '21:00' then return 0; end if;
  for r in
    select p.id,
      (v_today - (p.onboarding_completed_at at time zone 'Africa/Luanda')::date + 1) as day_n,
      (select c.title from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
        where uc.user_id = p.id and uc.status = 'active' and uc.paused_at is null
        order by uc.created_at limit 1) as title,
      exists (select 1 from public.user_challenges uc where uc.user_id = p.id and uc.status <> 'draft') as ever
    from public.profiles p
    where p.onboarding_completed_at is not null and p.suspended_at is null
      and (p.onboarding_completed_at at time zone 'Africa/Luanda')::date between v_today - 6 and v_today - 1
      and not public.on_break(p.id)
      and not exists (select 1 from public.progress_logs l where l.user_id = p.id and l.logged_on >= v_today)
  loop
    if r.title is not null then
      v_body := case r.day_n
        when 2 then 'Yesterday you started. One tap today keeps it going.'
        when 3 then 'The third day is where it starts to feel normal.'
        when 4 then 'Halfway through your first week. Today’s share is small.'
        when 5 then 'A few minutes is enough. Log it when it is done.'
        when 6 then 'One more day after this one and it is a full week.'
        else 'The last day of your first week, and the last of these daily notes.' end;
      perform public.notify(r.id, 'first_week', 'Day ' || r.day_n || ': ' || r.title, v_body, '/dashboard', 'first-week:' || r.day_n);
      n := n + 1;
    elsif not r.ever and r.day_n in (2, 4, 7) then
      -- Nothing was ever started: three invitations across the week, not six.
      perform public.notify(r.id, 'first_week', 'Day ' || r.day_n || ': nothing is running yet',
        'Say one thing you want to do, in a line, and it starts.', '/challenges/new', 'first-week:' || r.day_n);
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.first_week_notices(timestamptz) from public, anon, authenticated;
grant execute on function public.first_week_notices(timestamptz) to service_role;

-- ───────────────────────────── The numbers ─────────────────────────────
-- People who started in the last eight weeks. Each step is counted only over those who have
-- been here long enough for it to be possible.
create or replace function public.admin_first_week()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Africa/Luanda')::date;
  v jsonb;
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  with starters as (
    select p.id, (p.onboarding_completed_at at time zone 'Africa/Luanda')::date as d0
    from public.profiles p
    where p.onboarding_completed_at is not null
      and (p.onboarding_completed_at at time zone 'Africa/Luanda')::date > v_today - 56
  ), days as (
    select s.id, s.d0,
      count(distinct l.logged_on) filter (where l.logged_on between s.d0 and s.d0 + 6) as week1_days,
      bool_or(l.logged_on = s.d0) as day1,
      bool_or(l.logged_on = s.d0 + 1) as day2,
      bool_or(l.logged_on between s.d0 + 7 and s.d0 + 13) as week2
    from starters s left join public.progress_logs l on l.user_id = s.id
    group by s.id, s.d0
  ), notes as (
    select x.id, x.user_id, x.created_at, (x.created_at at time zone 'Africa/Luanda')::date as day
    from public.notifications x where x.type = 'first_week' and x.created_at > now() - interval '56 days'
  )
  select jsonb_build_object(
    'since', v_today - 55,
    'started', (select count(*) from days),
    'day1', (select count(*) from days where day1),
    'day2', jsonb_build_object('of', (select count(*) from days where d0 <= v_today - 1), 'n', (select count(*) from days where d0 <= v_today - 1 and day2)),
    'three_days', jsonb_build_object('of', (select count(*) from days where d0 <= v_today - 6), 'n', (select count(*) from days where d0 <= v_today - 6 and week1_days >= 3)),
    'week2', jsonb_build_object('of', (select count(*) from days where d0 <= v_today - 13), 'n', (select count(*) from days where d0 <= v_today - 13 and week2)),
    'notes', jsonb_build_object(
      'sent', (select count(*) from notes),
      'followed', (select count(*) from notes x where exists (
        select 1 from public.progress_logs l where l.user_id = x.user_id and l.logged_on = x.day and l.created_at > x.created_at)))
  ) into v;
  return v;
end;
$$;
revoke execute on function public.admin_first_week() from public, anon;
grant execute on function public.admin_first_week() to authenticated;
