-- ASCEND: moments on the way (25%, 50%, 75% of a challenge) and personal records.
-- Run after 20261227000001_skills.sql.
--
-- A moment is recorded by the database when logged progress first crosses the mark.
-- Records are worked out from real rows each time; nothing here awards XP.

insert into public.migration_files (file, label, marker) values
  ('20261228000001_moments.sql', 'Milestone moments and personal records', 'public.challenge_moments');

create table public.challenge_moments (
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  percent smallint not null check (percent in (25, 50, 75)),
  reached_on date not null default current_date,
  created_at timestamptz not null default now(),
  primary key (user_challenge_id, percent)
);
create index challenge_moments_user_idx on public.challenge_moments (user_id, reached_on desc);
alter table public.challenge_moments enable row level security;
create policy "users read their own moments" on public.challenge_moments
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.challenge_moments from anon;
revoke insert, update, delete on public.challenge_moments from authenticated;

create or replace function public.record_challenge_moments()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_target numeric;
  t smallint;
begin
  if new.status <> 'active' or new.progress <= old.progress then return new; end if;
  select target_value into v_target from public.challenges where id = new.challenge_id;
  if v_target is null or v_target <= 0 then return new; end if;
  foreach t in array array[25, 50, 75]::smallint[] loop
    if new.progress >= v_target * t / 100.0 then
      insert into public.challenge_moments (user_challenge_id, user_id, percent)
      values (new.id, new.user_id, t) on conflict do nothing;
    end if;
  end loop;
  return new;
end;
$$;
create trigger user_challenges_moments
  after update of progress on public.user_challenges
  for each row execute function public.record_challenge_moments();
revoke execute on function public.record_challenge_moments() from public, anon, authenticated;

-- Challenges already under way: the day each mark was first crossed, from the logs.
insert into public.challenge_moments (user_challenge_id, user_id, percent, reached_on)
select x.user_challenge_id, x.user_id, t.percent, min(x.logged_on)
from (
  select l.user_challenge_id, l.user_id, l.logged_on, c.target_value,
         sum(l.amount) over (partition by l.user_challenge_id order by l.logged_on, l.created_at, l.id) as running
  from public.progress_logs l
  join public.user_challenges uc on uc.id = l.user_challenge_id
  join public.challenges c on c.id = uc.challenge_id
  where c.target_value > 0
) x
cross join (values (25::smallint), (50::smallint), (75::smallint)) as t(percent)
where x.running >= x.target_value * t.percent / 100.0
group by x.user_challenge_id, x.user_id, t.percent
on conflict do nothing;

-- ───────────────────────────── Personal records ─────────────────────────────
-- The person's own bests. Compared with nobody else, and never with money.
create or replace function public.my_records()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r record;
  v_prev date;
  v_run integer := 0;
  v_best integer := 0;
  v_best_end date;
  out jsonb := '[]'::jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;

  -- Longest run of consecutive weeks with a verified challenge (weeks inside a planned break do not end it).
  for r in
    select distinct date_trunc('week', verified_at at time zone 'UTC')::date as week
    from public.verifications where user_id = uid order by 1
  loop
    if v_prev is not null and (r.week = v_prev + 7 or not exists (
         select 1 from generate_series(v_prev + 7, r.week - 7, interval '7 days') g(w)
         where not exists (select 1 from public.breaks b where b.user_id = uid and b.kind = 'break'
                           and b.started_on <= g.w::date + 6 and coalesce(b.ended_on, b.until_on) >= g.w::date))) then
      v_run := v_run + 1;
    else
      v_run := 1;
    end if;
    if v_run > v_best then v_best := v_run; v_best_end := r.week; end if;
    v_prev := r.week;
  end loop;
  if v_best > 0 then
    out := out || jsonb_build_object('key', 'streak', 'value', v_best, 'on', v_best_end + 6);
  end if;

  select date_trunc('week', created_at at time zone 'UTC')::date as week, sum(amount)::integer as total, count(*) over ()::integer as periods into r
  from public.xp_events where user_id = uid group by 1 order by 2 desc, 1 desc limit 1;
  if found and r.total > 0 then out := out || jsonb_build_object('key', 'week_xp', 'value', r.total, 'on', r.week + 6, 'periods', r.periods); end if;

  select date_trunc('week', logged_on)::date as week, count(*)::integer as total, count(distinct logged_on)::integer as days into r
  from public.progress_logs where user_id = uid group by 1 order by 2 desc, 1 desc limit 1;
  if found then out := out || jsonb_build_object('key', 'week_sessions', 'value', r.total, 'on', r.week + 6); end if;

  select date_trunc('week', logged_on)::date as week, count(distinct logged_on)::integer as days into r
  from public.progress_logs where user_id = uid group by 1 order by 2 desc, 1 desc limit 1;
  if found then out := out || jsonb_build_object('key', 'week_days', 'value', r.days, 'on', r.week + 6); end if;

  select date_trunc('month', verified_at at time zone 'UTC')::date as month, count(*)::integer as total, count(*) over ()::integer as periods into r
  from public.verifications where user_id = uid group by 1 order by 2 desc, 1 desc limit 1;
  if found then out := out || jsonb_build_object('key', 'month_verified', 'value', r.total, 'on', (r.month + interval '1 month - 1 day')::date, 'periods', r.periods); end if;

  select c.duration_days as days, c.title, (v.verified_at at time zone 'UTC')::date as day into r
  from public.verifications v
  join public.user_challenges uc on uc.id = v.user_challenge_id
  join public.challenges c on c.id = uc.challenge_id
  where v.user_id = uid order by c.duration_days desc, v.verified_at desc limit 1;
  if found then out := out || jsonb_build_object('key', 'longest', 'value', r.days, 'on', r.day, 'title', r.title); end if;

  return out;
end;
$$;
revoke execute on function public.my_records() from public, anon;
grant execute on function public.my_records() to authenticated;
