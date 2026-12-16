-- ASCEND: squad board for a season.
-- Run after 20270103000001_kinder_streaks.sql.
--
-- Squads are placed side by side for one season, by what their members verified in it.
-- It counts exactly what the season already counts for a person (season_contributions:
-- verified challenges, by people who joined the season, after they joined, inside its
-- dates, in its pillar if it has one, suspended accounts left out), added up per squad.
--
--   * It never reads money, and it never returns a person: no ids, names or per-person
--     numbers. A row is a squad's name, its place, its total, how many of its members
--     are taking part and the average per member taking part.
--   * Squads are ranked by that average, so a squad of three is not behind a squad of
--     fifteen for being smaller.
--   * Squads have no public setting, so another squad is only listed once at least two of
--     its members are taking part: a number that belongs to one person is never shown to
--     people outside their squad. The caller's own squad is always returned to them.

insert into public.migration_files (file, label, marker) values
  ('20270104000001_squad_seasons.sql', 'Squad season board', 'public.season_members_season_joined_idx')
on conflict (file) do nothing;

create index if not exists season_members_season_joined_idx
  on public.season_members (season_id, joined_at);

-- p_season null means the season the app is showing: the one running now, else the next
-- one, else the last one that ended within two weeks (the same choice as current_season).
create or replace function public.season_squad_board(p_season uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.seasons;
  v_squad uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_season is not null then
    select * into s from public.seasons where id = p_season;
    if not found then raise exception 'that season was not found' using errcode = 'P0001'; end if;
  else
    select * into s from public.seasons where starts_on <= current_date and ends_on >= current_date order by starts_on limit 1;
    if not found then
      select * into s from public.seasons where starts_on > current_date order by starts_on limit 1;
    end if;
    if not found then
      select * into s from public.seasons where ends_on < current_date and ends_on >= current_date - 14 order by ends_on desc limit 1;
    end if;
    if not found then return null; end if;
  end if;
  select sm.squad_id into v_squad from public.squad_members sm where sm.user_id = uid;

  return (
    with per_user as (
      select c.user_id, count(*) as verified
      from public.season_contributions(s.id) c
      group by c.user_id
    ), taking_part as (
      -- One row per squad with at least one member in the season.
      select sm.squad_id,
             count(*)::integer as members,
             coalesce(sum(pu.verified), 0)::integer as total
      from public.squad_members sm
      join public.season_members m on m.user_id = sm.user_id and m.season_id = s.id
      join public.profiles p on p.id = sm.user_id and p.suspended_at is null
      left join per_user pu on pu.user_id = sm.user_id
      group by sm.squad_id
    ), scored as (
      select tp.squad_id, sq.name, tp.members, tp.total,
             round(tp.total::numeric / tp.members, 1) as per_member
      from taking_part tp
      join public.squads sq on sq.id = tp.squad_id
    ), ranked as (
      select sc.squad_id, sc.name, sc.members, sc.total, sc.per_member,
             rank() over (order by sc.per_member desc, sc.total desc) as place
      from scored sc
      where sc.members >= 2 and sc.total > 0
    )
    select jsonb_build_object(
      'season_id', s.id,
      'phase', case when s.starts_on > current_date then 'upcoming' when s.ends_on < current_date then 'ended' else 'running' end,
      'has_squad', v_squad is not null,
      'squads', (select count(*) from ranked),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'rank', r.place, 'name', r.name, 'total', r.total, 'members', r.members, 'per_member', r.per_member,
                 'is_own', coalesce(r.squad_id = v_squad, false))
               order by r.place, r.name)
        from (select * from ranked rk order by rk.place, rk.name limit 10) r), '[]'::jsonb),
      -- The caller's own squad, whether or not it is in the list above. No rank until two
      -- of its members are taking part and something has been verified.
      'own', case when v_squad is null then null else (
        select jsonb_build_object(
                 'rank', (select rk.place from ranked rk where rk.squad_id = v_squad),
                 'name', sq.name,
                 'total', coalesce(sc.total, 0),
                 'members', coalesce(sc.members, 0),
                 'per_member', coalesce(sc.per_member, 0))
        from public.squads sq
        left join scored sc on sc.squad_id = sq.id
        where sq.id = v_squad) end)
  );
end;
$$;

revoke execute on function public.season_squad_board(uuid) from public, anon;
grant execute on function public.season_squad_board(uuid) to authenticated;
