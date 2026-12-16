-- Admin analytics: weekly activity, retention by sign-up week, the first-week funnel.
-- Counts only. Nothing here exposes money, proofs, messages or what anyone wrote.
--
-- "Active" means the person did something real that week: logged progress, submitted proof,
-- started or completed a challenge, checked in, or added a dream. Opening the app does not count.
-- Weeks run Monday to Sunday, UTC.

create index if not exists progress_logs_created_idx on public.progress_logs (created_at);

insert into public.migration_files (file, label, marker) values
  ('20261231000001_analytics.sql', 'Admin analytics', 'public.progress_logs_created_idx');

create or replace function public.admin_analytics()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_today date := (now() at time zone 'utc')::date;
  v_week date := date_trunc('week', (now() at time zone 'utc'))::date;
  v jsonb;
begin
  with ev as materialized (
    select user_id, (created_at at time zone 'utc')::date as d from public.progress_logs
    union all select user_id, (created_at at time zone 'utc')::date from public.proofs
    union all select user_id, (created_at at time zone 'utc')::date from public.user_challenges where status <> 'draft'
    union all select user_id, (completed_at at time zone 'utc')::date from public.user_challenges where completed_at is not null
    union all select user_id, day from public.check_ins
    union all select user_id, (created_at at time zone 'utc')::date from public.dreams
  ),
  act as materialized (
    select distinct user_id, d, date_trunc('week', d::timestamp)::date as wk from ev where d <= v_today
  ),
  people as materialized (
    select p.id, (p.created_at at time zone 'utc')::date as joined,
           date_trunc('week', (p.created_at at time zone 'utc'))::date as cohort,
           p.created_at, p.onboarding_completed_at
    from public.profiles p
  ),
  weeks as (select (v_week - 7 * n) as wk from generate_series(0, 11) n),
  weekly as (
    select w.wk,
      (select count(distinct a.user_id) from act a where a.wk = w.wk) as active,
      (select count(*) from people p where p.cohort = w.wk) as signups,
      (select count(*) from public.user_challenges uc
        where uc.status = 'completed' and date_trunc('week', (uc.completed_at at time zone 'utc'))::date = w.wk) as verified,
      (select count(*) from act a where a.wk = w.wk) as active_days
    from weeks w
  ),
  cohorts as (
    select c.wk, (select count(*) from people p where p.cohort = c.wk) as size,
      (select jsonb_agg((select count(distinct a.user_id) from act a join people p on p.id = a.user_id
                         where p.cohort = c.wk and a.wk = c.wk + 7 * k) order by k)
       from generate_series(0, least(7, (v_week - c.wk) / 7)) k) as kept
    from (select (v_week - 7 * n) as wk from generate_series(0, 7) n) c
  ),
  firsts as (
    select p.id, p.created_at, p.onboarding_completed_at,
      (select min(l.created_at) from public.progress_logs l where l.user_id = p.id) as first_log
    from people p
  )
  select jsonb_build_object(
    'week_start', v_week,
    'active_7d', (select count(distinct user_id) from act where d > v_today - 7),
    'active_prev_7d', (select count(distinct user_id) from act where d > v_today - 14 and d <= v_today - 7),
    'active_28d', (select count(distinct user_id) from act where d > v_today - 28),
    'quiet', (select count(*) from public.profiles p
              where p.onboarding_completed_at is not null
                and exists (select 1 from public.user_challenges uc where uc.user_id = p.id and uc.status = 'active')
                and not exists (select 1 from act a where a.user_id = p.id and a.d > v_today - 14)),
    'weekly', (select jsonb_agg(jsonb_build_object('week', wk, 'active', active, 'signups', signups, 'verified', verified,
                 'days_each', case when active = 0 then 0 else round(active_days::numeric / active, 1) end) order by wk) from weekly),
    'cohorts', (select jsonb_agg(jsonb_build_object('week', wk, 'size', size, 'kept', kept) order by wk desc) from cohorts),
    'funnel', jsonb_build_object(
      'signed_up', (select count(*) from people),
      'onboarded', (select count(*) from people where onboarding_completed_at is not null),
      'started', (select count(distinct uc.user_id) from public.user_challenges uc where uc.status <> 'draft'),
      'logged', (select count(*) from people p where exists (select 1 from public.progress_logs l where l.user_id = p.id)
                   or exists (select 1 from public.user_challenges uc where uc.user_id = p.id and uc.status = 'completed')),
      'verified', (select count(distinct uc.user_id) from public.user_challenges uc where uc.status = 'completed'),
      'squad', (select count(*) from public.squad_members)),
    'hours_to_onboard', (select round((percentile_cont(0.5) within group (order by extract(epoch from onboarding_completed_at - created_at) / 3600))::numeric, 1)
                         from firsts where onboarding_completed_at is not null),
    'hours_to_first_log', (select round((percentile_cont(0.5) within group (order by extract(epoch from first_log - created_at) / 3600))::numeric, 1)
                           from firsts where first_log is not null)
  ) into v;
  return v;
end;
$$;

revoke execute on function public.admin_analytics() from public, anon;
grant execute on function public.admin_analytics() to authenticated;
