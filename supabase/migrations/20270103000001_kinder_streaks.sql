-- Kinder streaks: a missed week lowers the XP bonus by one step instead of resetting it.
--
-- The streak itself (weeks in a row) is counted as before. Only the bonus changes:
--   a week with a verified challenge   raises it one step (+10%), up to +50%
--   a week covered by a planned break  leaves it where it is
--   any other week                     lowers it one step, never below zero
-- Someone who never misses a week gets exactly the bonus they got before.

insert into public.migration_files (file, label, marker) values
  ('20270103000001_kinder_streaks.sql', 'Kinder streaks', 'public.verifications_user_week_idx')
on conflict (file) do nothing;

create index if not exists verifications_user_week_idx
  on public.verifications (user_id, (date_trunc('week', verified_at at time zone 'UTC')));

create or replace function public.streak_bonus_pct(p_user_id uuid, p_now timestamptz default now())
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  this_week date := date_trunc('week', p_now at time zone 'UTC')::date;
  last_week date;
  cursor_week date;
  steps integer := 0;
begin
  select min(date_trunc('week', v.verified_at at time zone 'UTC'))::date into cursor_week
  from public.verifications v where v.user_id = p_user_id;
  if cursor_week is null then return 0; end if;

  -- The week in progress only counts once something is verified in it: it is not missed yet.
  last_week := this_week;
  if not exists (
    select 1 from public.verifications v
    where v.user_id = p_user_id and date_trunc('week', v.verified_at at time zone 'UTC')::date = this_week
  ) then
    last_week := this_week - 7;
  end if;
  -- Ten years is far more than the five steps can remember.
  cursor_week := greatest(cursor_week, last_week - 7 * 520);

  while cursor_week <= last_week loop
    if exists (
      select 1 from public.verifications v
      where v.user_id = p_user_id and date_trunc('week', v.verified_at at time zone 'UTC')::date = cursor_week) then
      steps := least(5, steps + 1);
    elsif not exists (
      select 1 from public.breaks b
      where b.user_id = p_user_id and b.kind = 'break'
        and b.started_on <= cursor_week + 6 and coalesce(b.ended_on, b.until_on) >= cursor_week) then
      steps := greatest(0, steps - 1);
    end if;
    cursor_week := cursor_week + 7;
  end loop;
  return steps * 10;
end;
$$;
revoke execute on function public.streak_bonus_pct(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.streak_bonus_pct(uuid, timestamptz) to service_role;

-- The two functions below are long and change in one place each, so they are patched where
-- they stand instead of being copied here. Running this file twice is safe.
do $$
declare
  def text;
  patched text;
begin
  -- Completing a challenge: the bonus comes from the new rule.
  select pg_catalog.pg_get_functiondef('public.award_completion(uuid)'::regprocedure) into def;
  if position('public.streak_bonus_pct(uid)' in def) = 0 then
    patched := replace(def, 'v_bonus := least(50, v_streak * 10);', 'v_bonus := public.streak_bonus_pct(uid);');
    if patched = def then raise exception 'award_completion is not in the expected form; kinder streaks were not applied'; end if;
    execute patched;
  end if;

  -- The end-of-week reminder: no "at risk", and it says what a missed week really costs.
  select pg_catalog.pg_get_functiondef('public.generate_due_notifications(uuid, date)'::regprocedure) into def;
  if position('keeps it going' in def) = 0 then
    patched := replace(def, $t$'-week streak is at risk'$t$, $t$'-week streak: one verified challenge keeps it going'$t$);
    patched := replace(patched, $t$'Verify one challenge before Sunday night to keep your XP bonus.'$t$,
      $t$'Verify one challenge before Sunday night. A missed week lowers your XP bonus by one step; it never resets.'$t$);
    if patched = def then raise exception 'generate_due_notifications is not in the expected form; kinder streaks were not applied'; end if;
    execute patched;
  end if;
end;
$$;
