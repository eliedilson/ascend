-- ASCEND: seasons (a time-boxed mission the whole community works on) and squad achievements.
-- Run after 20261228000001_moments.sql.
--
-- A season counts verified challenges from the people who chose to join it. It never
-- counts money, never ranks people, and gives no XP: finishing it together earns a badge.

insert into public.migration_files (file, label, marker) values
  ('20261229000001_seasons.sql', 'Seasons and squad achievements', 'public.seasons');

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null default '' check (char_length(description) <= 400),
  -- Null counts verified challenges in any pillar.
  pillar public.pillar,
  starts_on date not null,
  ends_on date not null,
  target integer not null check (target between 5 and 100000),
  badge_id text references public.badges (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (ends_on >= starts_on + 6 and ends_on <= starts_on + 120)
);
create index seasons_dates_idx on public.seasons (starts_on, ends_on);
alter table public.seasons enable row level security;
create policy "seasons are readable by signed-in users" on public.seasons
  for select to authenticated using (true);
revoke all on public.seasons from anon;
revoke insert, update, delete on public.seasons from authenticated;

create table public.season_members (
  season_id uuid not null references public.seasons (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (season_id, user_id)
);
create index season_members_user_idx on public.season_members (user_id);
alter table public.season_members enable row level security;
create policy "users read their own season memberships" on public.season_members
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.season_members from anon;
revoke insert, update, delete on public.season_members from authenticated;

alter table public.admin_actions drop constraint admin_actions_target_type_check;
alter table public.admin_actions add constraint admin_actions_target_type_check
  check (target_type in ('user', 'report', 'template', 'announcement', 'season'));

-- One row per verified challenge that counts toward a season: verified by a member, after
-- they joined, inside the season's dates, in its pillar if it has one. Internal.
create or replace function public.season_contributions(p_season uuid)
returns table (user_id uuid, verified_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select v.user_id, v.verified_at
  from public.seasons s
  join public.season_members m on m.season_id = s.id
  join public.profiles p on p.id = m.user_id and p.suspended_at is null
  join public.verifications v on v.user_id = m.user_id
  join public.user_challenges uc on uc.id = v.user_challenge_id
  join public.challenges c on c.id = uc.challenge_id
  where s.id = p_season
    and v.verified_at >= m.joined_at
    and (v.verified_at at time zone 'UTC')::date between s.starts_on and s.ends_on
    and (s.pillar is null or s.pillar = any (c.pillars));
$$;

-- When the target is met the season is marked complete and everyone who contributed gets
-- its badge. Safe to call any number of times. Internal.
create or replace function public.settle_season(p_season uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.seasons;
  v_count integer;
begin
  select * into s from public.seasons where id = p_season for update;
  if not found then return; end if;
  select count(*) into v_count from public.season_contributions(p_season);
  if s.completed_at is null and v_count >= s.target then
    update public.seasons set completed_at = now() where id = s.id;
    s.completed_at := now();
  end if;
  if s.completed_at is not null and s.badge_id is not null then
    insert into public.user_badges (user_id, badge_id)
    select distinct c.user_id, s.badge_id from public.season_contributions(p_season) c
    on conflict do nothing;
  end if;
end;
$$;

-- The season to show: the one running now, else the next one, else the last one that ended
-- within two weeks. Includes the shared progress and the caller's own part in it.
create or replace function public.current_season()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  s public.seasons;
  v_squad uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into s from public.seasons where starts_on <= current_date and ends_on >= current_date order by starts_on limit 1;
  if not found then
    select * into s from public.seasons where starts_on > current_date order by starts_on limit 1;
  end if;
  if not found then
    select * into s from public.seasons where ends_on < current_date and ends_on >= current_date - 14 order by ends_on desc limit 1;
  end if;
  if not found then return null; end if;
  if s.starts_on <= current_date then perform public.settle_season(s.id); end if;
  select * into s from public.seasons where id = s.id;
  select squad_id into v_squad from public.squad_members where user_id = uid;
  return jsonb_build_object(
    'id', s.id, 'title', s.title, 'description', s.description, 'pillar', s.pillar,
    'starts_on', s.starts_on, 'ends_on', s.ends_on, 'target', s.target,
    'phase', case when s.starts_on > current_date then 'upcoming' when s.ends_on < current_date then 'ended' else 'running' end,
    'completed_at', s.completed_at,
    'progress', (select count(*) from public.season_contributions(s.id)),
    'members', (select count(*) from public.season_members where season_id = s.id),
    'joined', exists (select 1 from public.season_members where season_id = s.id and user_id = uid),
    'mine', (select count(*) from public.season_contributions(s.id) c where c.user_id = uid),
    'badge', (select jsonb_build_object('name', b.name, 'icon', b.icon,
                'earned', exists (select 1 from public.user_badges ub where ub.user_id = uid and ub.badge_id = b.id))
              from public.badges b where b.id = s.badge_id),
    -- The caller's own squad only: squad mates who joined, and what they added.
    'squad', case when v_squad is null then null else (
      select jsonb_build_object(
        'joined', count(*),
        'verified', coalesce(sum((select count(*) from public.season_contributions(s.id) c where c.user_id = sm.user_id)), 0))
      from public.squad_members sm
      join public.season_members m on m.user_id = sm.user_id and m.season_id = s.id
      where sm.squad_id = v_squad) end);
end;
$$;

create or replace function public.join_season(p_season uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  s public.seasons;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into s from public.seasons where id = p_season;
  if not found then raise exception 'that season was not found' using errcode = 'P0001'; end if;
  if s.ends_on < current_date then raise exception 'this season has ended' using errcode = 'P0001'; end if;
  insert into public.season_members (season_id, user_id) values (s.id, uid) on conflict do nothing;
end;
$$;

create or replace function public.leave_season(p_season uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.season_members where season_id = p_season and user_id = uid;
end;
$$;

-- ───────────────────────────── Admin ─────────────────────────────
create or replace function public.admin_create_season(p_title text, p_description text, p_pillar public.pillar, p_starts_on date, p_ends_on date, p_target integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_id uuid := gen_random_uuid();
  v_badge text := 'season_' || replace(left(v_id::text, 13), '-', '');
begin
  if char_length(btrim(coalesce(p_title, ''))) < 3 or char_length(btrim(p_title)) > 80 then
    raise exception 'give the season a title of 3 to 80 characters' using errcode = 'P0001';
  end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on + 6 or p_ends_on > p_starts_on + 120 then
    raise exception 'a season lasts between one week and four months' using errcode = 'P0001';
  end if;
  if p_ends_on < current_date then raise exception 'the season must end in the future' using errcode = 'P0001'; end if;
  if p_target is null or p_target < 5 or p_target > 100000 then
    raise exception 'the shared target is between 5 and 100,000 verified challenges' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.seasons where starts_on <= p_ends_on and ends_on >= p_starts_on) then
    raise exception 'another season already covers those dates' using errcode = 'P0001';
  end if;
  insert into public.badges (id, name, description, icon, pillar, sort_order)
  values (v_badge, btrim(p_title), 'Took part in the community mission “' || btrim(p_title) || '” and helped finish it.', 'users', p_pillar, 900);
  insert into public.seasons (id, title, description, pillar, starts_on, ends_on, target, badge_id, created_by)
  values (v_id, btrim(p_title), left(coalesce(p_description, ''), 400), p_pillar, p_starts_on, p_ends_on, p_target, v_badge, uid);
  perform public.log_admin(uid, 'season_created', 'season', v_id, btrim(p_title));
  return v_id;
end;
$$;

-- A season nobody has joined is deleted. One with members is ended today instead, so
-- nothing people did is thrown away.
create or replace function public.admin_remove_season(p_season uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  s public.seasons;
begin
  select * into s from public.seasons where id = p_season;
  if not found then raise exception 'that season was not found' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.season_members where season_id = s.id) then
    delete from public.seasons where id = s.id;
    delete from public.badges where id = s.badge_id and not exists (select 1 from public.user_badges where badge_id = s.badge_id);
    perform public.log_admin(uid, 'season_deleted', 'season', s.id, s.title);
    return 'deleted';
  end if;
  if s.ends_on < current_date then raise exception 'this season has already ended' using errcode = 'P0001'; end if;
  if s.starts_on + 6 > current_date then
    raise exception 'people have joined; it can be ended once it has run for a week' using errcode = 'P0001';
  end if;
  update public.seasons set ends_on = current_date where id = s.id;
  perform public.log_admin(uid, 'season_ended', 'season', s.id, s.title);
  return 'ended';
end;
$$;

create or replace function public.admin_seasons()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'title', s.title, 'description', s.description, 'pillar', s.pillar, 'starts_on', s.starts_on, 'ends_on', s.ends_on,
      'target', s.target, 'completed_at', s.completed_at,
      'members', (select count(*) from public.season_members where season_id = s.id),
      'progress', (select count(*) from public.season_contributions(s.id))) order by s.starts_on desc)
    from public.seasons s), '[]'::jsonb);
end;
$$;

-- ───────────────────────────── Squad achievements ─────────────────────────────
-- Earned by the squad as a whole and worked out from real rows each time. Only members
-- of the squad can ask.
create or replace function public.squad_achievements()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid;
  v_members integer;
  v_verified integer;
  v_missions integer;
  v_reviews integer;
  v_full_week boolean;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select squad_id into v_squad from public.squad_members where user_id = uid;
  if v_squad is null then return '[]'::jsonb; end if;
  select count(*) into v_members from public.squad_members where squad_id = v_squad;
  -- Verified by current members since each of them joined the squad.
  select count(*) into v_verified
  from public.squad_members sm join public.verifications v on v.user_id = sm.user_id and v.verified_at >= sm.joined_at
  where sm.squad_id = v_squad;
  select count(*) into v_missions from public.squad_missions where squad_id = v_squad and status = 'completed';
  select count(*) into v_reviews
  from public.peer_approvals pa
  join public.squad_members r on r.user_id = pa.reviewer_id and r.squad_id = v_squad
  join public.user_challenges uc on uc.id = pa.user_challenge_id
  join public.squad_members o on o.user_id = uc.user_id and o.squad_id = v_squad;
  -- A week in which every current member verified something (needs at least two members).
  select v_members >= 2 and exists (
    select 1 from (
      select date_trunc('week', v.verified_at at time zone 'UTC') as week, count(distinct v.user_id) as people
      from public.squad_members sm join public.verifications v on v.user_id = sm.user_id and v.verified_at >= sm.joined_at
      where sm.squad_id = v_squad group by 1) w
    where w.people = v_members) into v_full_week;
  return jsonb_build_array(
    jsonb_build_object('key', 'first_verified', 'name', 'First win', 'description', 'A member verified a challenge.', 'value', least(v_verified, 1), 'target', 1),
    jsonb_build_object('key', 'ten_verified', 'name', 'Ten together', 'description', 'Ten challenges verified across the squad.', 'value', least(v_verified, 10), 'target', 10),
    jsonb_build_object('key', 'fifty_verified', 'name', 'Fifty together', 'description', 'Fifty challenges verified across the squad.', 'value', least(v_verified, 50), 'target', 50),
    jsonb_build_object('key', 'full_week', 'name', 'Everyone, one week', 'description', 'Every member verified a challenge in the same week.', 'value', case when v_full_week then 1 else 0 end, 'target', 1),
    jsonb_build_object('key', 'first_mission', 'name', 'Mission accomplished', 'description', 'The squad finished a mission together.', 'value', least(v_missions, 1), 'target', 1),
    jsonb_build_object('key', 'reviewers', 'name', 'Honest reviewers', 'description', 'Ten peer reviews given inside the squad.', 'value', least(v_reviews, 10), 'target', 10));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.current_season()', 'public.join_season(uuid)', 'public.leave_season(uuid)', 'public.squad_achievements()',
    'public.admin_create_season(text, text, public.pillar, date, date, integer)', 'public.admin_remove_season(uuid)', 'public.admin_seasons()'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.season_contributions(uuid)', 'public.settle_season(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
