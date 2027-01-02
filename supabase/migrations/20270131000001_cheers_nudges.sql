-- ASCEND: cheers and nudges.
-- Run after 20270130000001_feedback_reply.sql.
--
-- Two one-tap signals between squad mates, each about something real:
--   a cheer, for a mate who has logged today;
--   a nudge, for a mate who has not logged yet today.
-- Neither carries free text, neither can reach anyone outside the squad, and a blocked
-- person can send neither. A person receives at most ONE nudge a day from the whole squad,
-- never on a break and never at night, so it cannot turn into nagging. Both arrive as
-- "Squad activity" notifications, which each person can switch off.
--
-- Nothing about what was logged is shown: only whether a mate has logged today.
-- Days are counted in Luanda, as everywhere else.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270131000001_cheers_nudges.sql', 'Cheers and nudges', 'public.squad_signals')
on conflict (file) do update set marker = excluded.marker;

-- Signed-out visitors need nothing from the tables except the public list of levels. The
-- launch file removed what they held at the time; this does the same for every table made
-- since, so that nothing a later file left open stays open.
do $$
declare
  t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v', 'p') and c.relname <> 'levels' loop
    execute format('revoke all on public.%I from anon', t.relname);
    execute format('revoke truncate, trigger, references on public.%I from authenticated', t.relname);
  end loop;
end $$;

create table if not exists public.squad_signals (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('cheer', 'nudge')),
  day date not null,
  created_at timestamptz not null default now(),
  check (from_id <> to_id),
  unique (from_id, to_id, kind, day)
);
create index if not exists squad_signals_to_idx on public.squad_signals (to_id, day);
alter table public.squad_signals enable row level security;
revoke all on public.squad_signals from anon, authenticated;

-- Today in the caller's squad: one row per mate (never the caller, never anyone blocked
-- either way), plus who cheered the caller today.
create or replace function public.squad_today()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid := public.my_squad_id();
  v_today date := (now() at time zone 'Africa/Luanda')::date;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_squad is null then return jsonb_build_object('mates', '[]'::jsonb, 'cheered_by', '[]'::jsonb, 'logged', false); end if;
  return jsonb_build_object(
    'logged', exists (select 1 from public.progress_logs l where l.user_id = uid and l.logged_on = v_today),
    'cheered_by', coalesce((select jsonb_agg(public.display_name_of(s.from_id) order by s.created_at)
      from public.squad_signals s where s.to_id = uid and s.kind = 'cheer' and s.day = v_today
        and not exists (select 1 from public.blocks b where b.blocker_id = uid and b.blocked_id = s.from_id)), '[]'::jsonb),
    'mates', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id,
        'logged', exists (select 1 from public.progress_logs l where l.user_id = m.user_id and l.logged_on = v_today),
        'on_break', public.on_break(m.user_id),
        'cheered', exists (select 1 from public.squad_signals s where s.from_id = uid and s.to_id = m.user_id and s.kind = 'cheer' and s.day = v_today),
        'nudged_by', (select case when s.from_id = uid then 'you' else public.display_name_of(s.from_id) end
          from public.squad_signals s where s.to_id = m.user_id and s.kind = 'nudge' and s.day = v_today order by s.created_at limit 1)
      ) order by m.joined_at)
      from public.squad_members m
      join public.profiles p on p.id = m.user_id
      where m.squad_id = v_squad and m.user_id <> uid and p.suspended_at is null
        and not exists (select 1 from public.blocks b where (b.blocker_id = uid and b.blocked_id = m.user_id) or (b.blocker_id = m.user_id and b.blocked_id = uid))), '[]'::jsonb));
end;
$$;
revoke execute on function public.squad_today() from public, anon;
grant execute on function public.squad_today() to authenticated;

-- The rules, with the sender and the moment passed in so that they can be checked at any hour.
-- Not callable by anyone signed in: send_squad_signal below is the only way in.
create or replace function public.squad_signal_at(p_from uuid, p_user uuid, p_kind text, p_now timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_local timestamp := p_now at time zone 'Africa/Luanda';
  v_today date := v_local::date;
  v_logged boolean;
  v_name text;
begin
  if p_kind not in ('cheer', 'nudge') then raise exception 'not found' using errcode = 'P0002'; end if;
  if p_from is null or p_user is null or p_user = p_from
     or not exists (select 1 from public.squad_members a join public.squad_members b on b.squad_id = a.squad_id where a.user_id = p_from and b.user_id = p_user)
     or exists (select 1 from public.profiles p where p.id = p_user and p.suspended_at is not null)
     or exists (select 1 from public.blocks b where (b.blocker_id = p_from and b.blocked_id = p_user) or (b.blocker_id = p_user and b.blocked_id = p_from)) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  v_logged := exists (select 1 from public.progress_logs l where l.user_id = p_user and l.logged_on = v_today);
  v_name := public.display_name_of(p_from);

  if p_kind = 'cheer' then
    if not v_logged then raise exception 'a cheer is for someone who has logged today' using errcode = 'P0001'; end if;
    insert into public.squad_signals (from_id, to_id, kind, day) values (p_from, p_user, 'cheer', v_today) on conflict do nothing;
    if found then
      perform public.notify(p_user, 'squad_activity', v_name || ' cheered you on', 'They saw you logged today.', '/squad', 'cheer:' || p_from || ':' || v_today);
    end if;
    return;
  end if;

  if v_logged then raise exception 'they have already logged today' using errcode = 'P0001'; end if;
  if public.on_break(p_user) then raise exception 'they are on a break' using errcode = 'P0001'; end if;
  if v_local::time < time '07:00' or v_local::time >= time '21:00' then
    raise exception 'nudges go out between 07:00 and 21:00' using errcode = 'P0001';
  end if;
  -- One nudge a day for each person, whoever sends it.
  perform pg_advisory_xact_lock(hashtext('nudge:' || p_user::text));
  if exists (select 1 from public.squad_signals s where s.to_id = p_user and s.kind = 'nudge' and s.day = v_today) then
    raise exception 'they have already been nudged today' using errcode = 'P0001';
  end if;
  insert into public.squad_signals (from_id, to_id, kind, day) values (p_from, p_user, 'nudge', v_today);
  perform public.notify(p_user, 'squad_activity', v_name || ' is thinking of you', 'One tap today keeps your rhythm going.', '/dashboard', 'nudge:' || v_today);
end;
$$;
revoke execute on function public.squad_signal_at(uuid, uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public.send_squad_signal(p_user uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  perform public.squad_signal_at(uid, p_user, p_kind, now());
end;
$$;
revoke execute on function public.send_squad_signal(uuid, text) from public, anon;
grant execute on function public.send_squad_signal(uuid, text) to authenticated;
