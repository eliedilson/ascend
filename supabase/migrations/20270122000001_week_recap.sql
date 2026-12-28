-- ASCEND: your week in ASCEND.
-- Run after 20270121000001_squad_growth.sql.
--
--   * week_recap(): one person's week as five facts: challenges verified, points earned,
--     the pillar that moved most, the streak, and one proof photo. A week runs Monday to
--     Sunday on Luanda's clock.
--   * recap_notices(): one notification on Sunday evening (18:00 in Luanda), and nothing
--     after it. Someone on a break gets none. Someone who has been away for three weeks
--     gets none either: a recap is not a way to call people back.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270122000001_week_recap.sql', 'Your week in ASCEND', 'public.verifications_verified_at_idx')
on conflict (file) do update set marker = excluded.marker;

create index if not exists verifications_verified_at_idx on public.verifications (verified_at);

create or replace function public.week_recap(p_week date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_this date := date_trunc('week', now() at time zone 'Africa/Luanda')::date;
  v_week date := date_trunc('week', coalesce(p_week, v_this))::date;
  v_from timestamptz;
  v_to timestamptz;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_week > v_this then v_week := v_this; end if;
  v_from := v_week::timestamp at time zone 'Africa/Luanda';
  v_to := v_from + interval '7 days';
  return jsonb_build_object(
    'week_start', v_week,
    'current', v_week = v_this,
    'on_break', v_week = v_this and public.on_break(uid),
    'verified', (select count(*) from public.verifications v where v.user_id = uid and v.verified_at >= v_from and v.verified_at < v_to),
    'xp', (select coalesce(sum(e.amount), 0) from public.xp_events e where e.user_id = uid and e.created_at >= v_from and e.created_at < v_to),
    'logs', (select count(*) from public.progress_logs l where l.user_id = uid and l.created_at >= v_from and l.created_at < v_to),
    'streak', public.weekly_streak(uid, least(now(), v_to - interval '1 second')),
    'pillars', coalesce((
      select jsonb_agg(jsonb_build_object('pillar', x.pillar, 'points', x.points, 'verified', x.n) order by x.points desc, x.n desc, x.pillar)
      from (select p.pillar, sum(v.pillar_points)::int as points, count(*)::int as n
            from public.verifications v
            join public.user_challenges uc on uc.id = v.user_challenge_id
            join public.challenges c on c.id = uc.challenge_id
            cross join lateral unnest(c.pillars) as p(pillar)
            where v.user_id = uid and v.verified_at >= v_from and v.verified_at < v_to
            group by p.pillar) x), '[]'::jsonb),
    'challenges', coalesce((
      select jsonb_agg(jsonb_build_object('id', y.id, 'title', y.title, 'source', y.source) order by y.verified_at)
      from (select uc.id, c.title, c.source, v.verified_at
            from public.verifications v
            join public.user_challenges uc on uc.id = v.user_challenge_id
            join public.challenges c on c.id = uc.challenge_id
            where v.user_id = uid and v.verified_at >= v_from and v.verified_at < v_to
            order by v.verified_at limit 8) y), '[]'::jsonb),
    'photo', (
      select jsonb_build_object('id', pr.id, 'file_path', pr.file_path, 'user_challenge_id', uc.id, 'title', c.title, 'source', c.source)
      from public.proofs pr
      join public.user_challenges uc on uc.id = pr.user_challenge_id
      join public.challenges c on c.id = uc.challenge_id
      where pr.user_id = uid and pr.kind::text in ('photo', 'screenshot') and pr.file_path is not null
        and pr.file_path ~* '\.(jpe?g|png|webp)$'
        and pr.created_at >= v_from and pr.created_at < v_to
      order by pr.created_at desc limit 1)
  );
end;
$$;
revoke execute on function public.week_recap(date) from public, anon;
grant execute on function public.week_recap(date) to authenticated;

-- Called by the scheduled job. On Sunday from 18:00 (Luanda) it tells people their week is ready.
-- If that run was missed, Monday's run does it instead. Once per person per week, whatever happens.
create or replace function public.recap_notices(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_local timestamp := p_now at time zone 'Africa/Luanda';
  v_dow integer := extract(isodow from v_local);
  v_week date;
  v_from timestamptz;
  v_to timestamptz;
  r record;
  n integer := 0;
begin
  if v_dow = 7 and v_local::time >= time '18:00' then v_week := date_trunc('week', v_local)::date;
  elsif v_dow = 1 then v_week := date_trunc('week', v_local)::date - 7;
  else return 0;
  end if;
  v_from := v_week::timestamp at time zone 'Africa/Luanda';
  v_to := v_from + interval '7 days';
  for r in
    select p.id,
      (select count(*) from public.verifications v where v.user_id = p.id and v.verified_at >= v_from and v.verified_at < v_to) as verified,
      (exists (select 1 from public.verifications v where v.user_id = p.id and v.verified_at >= v_to - interval '21 days' and v.verified_at < v_to)
        or exists (select 1 from public.progress_logs l where l.user_id = p.id and l.created_at >= v_to - interval '21 days' and l.created_at < v_to)) as recent
    from public.profiles p
    where p.onboarding_completed_at is not null and not public.on_break(p.id)
      and not exists (select 1 from public.notifications x where x.user_id = p.id and x.dedupe_key = 'recap:' || v_week)
  loop
    if r.verified > 0 then
      perform public.notify(r.id, 'report_ready', 'Your week in ASCEND is ready',
        case when r.verified = 1 then '1 challenge verified this week. See your week, and share it if you like.'
             else r.verified || ' challenges verified this week. See your week, and share it if you like.' end,
        '/recap?week=' || v_week, 'recap:' || v_week);
      n := n + 1;
    elsif r.recent then
      perform public.notify(r.id, 'report_ready', 'Your week in ASCEND',
        'A quiet week is part of the climb too. See where you stand before the next one starts.',
        '/recap?week=' || v_week, 'recap:' || v_week);
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.recap_notices(timestamptz) from public, anon, authenticated;
grant execute on function public.recap_notices(timestamptz) to service_role;
