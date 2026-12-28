-- ASCEND: 30-day programmes, one per pillar.
-- Run after 20270117000001_reading_link.sql.
--
-- A programme is a ready-made path of four weeks for one pillar. The person sees the whole
-- path, may leave steps out, chooses a pace and starts it once. From then on:
--
--   * each step is an ordinary challenge of their own, so progress, proof, verification, XP,
--     streaks, squads and badges work exactly as they do for any other challenge;
--   * only the current week's steps are running. When they are verified the next week opens;
--   * nothing here closes a step or takes anything away. A step that was closed can be tried
--     again, and the programme waits for as long as it takes;
--   * one programme at a time;
--   * finishing the fourth week earns the programme's badge.
--
-- The programmes are written by the ASCEND team and can be edited in Admin. A person's own
-- programme is private: only they can read it. Squad mates see only that a mate is on a
-- programme and which week, never their progress logs or proofs.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270118000001_programmes.sql', '30-day programmes', 'public.programmes')
on conflict (file) do nothing;

-- ───────────────────────────── The programmes ─────────────────────────────
create table if not exists public.programmes (
  id text primary key check (id ~ '^[a-z0-9_]{3,40}$'),
  pillar public.pillar not null,
  title text not null check (char_length(title) between 3 and 80),
  summary text not null check (char_length(summary) between 10 and 300),
  -- What the person will have at the end, in one sentence.
  outcome text not null check (char_length(outcome) between 10 and 300),
  badge_id text references public.badges (id) on delete set null,
  premium boolean not null default false,
  active boolean not null default true,
  sort_order smallint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.programme_steps (
  id uuid primary key default gen_random_uuid(),
  programme_id text not null references public.programmes (id) on delete cascade,
  -- The week the step opens in, and the week that cannot close without it. A step that runs
  -- for the whole programme opens in week 1 and is due in week 4.
  week smallint not null check (week between 1 and 4),
  due_week smallint not null check (due_week between 1 and 4),
  position smallint not null default 1,
  title text not null check (char_length(title) between 3 and 120),
  description text not null default '' check (char_length(description) <= 600),
  target_value numeric(14, 2) not null check (target_value > 0),
  unit text not null check (char_length(unit) between 1 and 40),
  duration_days integer not null check (duration_days between 1 and 60),
  cadence public.challenge_cadence not null default 'weekly',
  -- Steps are small on purpose: easy enough to be verified by the person's own record.
  difficulty smallint not null default 1 check (difficulty between 1 and 2),
  tag text,
  -- Whether the pace the person chose changes the target.
  scales boolean not null default true,
  constraint due_not_before_open check (due_week >= week),
  unique (programme_id, week, position)
);

create table if not exists public.user_programmes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  programme_id text not null references public.programmes (id) on delete cascade,
  pace text not null default 'steady' check (pace in ('gentle', 'steady', 'strong')),
  status text not null default 'active' check (status in ('active', 'completed', 'left')),
  week smallint not null default 1 check (week between 1 and 4),
  -- Steps the person left out before starting.
  skipped uuid[] not null default '{}',
  started_at timestamptz not null default now(),
  week_opened_at timestamptz not null default now(),
  completed_at timestamptz,
  ended_at timestamptz
);
create unique index if not exists user_programmes_one_active on public.user_programmes (user_id) where status = 'active';
create index if not exists user_programmes_user_idx on public.user_programmes (user_id, started_at desc);

alter table public.user_challenges add column if not exists user_programme_id uuid references public.user_programmes (id) on delete set null;
alter table public.user_challenges add column if not exists programme_step_id uuid references public.programme_steps (id) on delete set null;
create index if not exists user_challenges_programme_idx on public.user_challenges (user_programme_id) where user_programme_id is not null;

alter table public.programmes enable row level security;
alter table public.programme_steps enable row level security;
alter table public.user_programmes enable row level security;

drop policy if exists "programmes are readable by signed-in users" on public.programmes;
create policy "programmes are readable by signed-in users" on public.programmes
  for select to authenticated using (active or public.is_platform_admin());
drop policy if exists "programme steps are readable by signed-in users" on public.programme_steps;
create policy "programme steps are readable by signed-in users" on public.programme_steps
  for select to authenticated using (true);
drop policy if exists "people read their own programmes" on public.user_programmes;
create policy "people read their own programmes" on public.user_programmes
  for select to authenticated using (user_id = (select auth.uid()));

-- Everything is written through the functions below.
revoke insert, update, delete on public.programmes, public.programme_steps, public.user_programmes from anon, authenticated;
grant select on public.programmes, public.programme_steps, public.user_programmes to authenticated;

-- ───────────────────────────── Badges ─────────────────────────────
insert into public.badges (id, name, description, icon, pillar, sort_order) values
  ('programme_know_your_money', 'Knows their money', 'Finished the 30-day programme “Know your money”.', 'wallet', 'wealth', 200),
  ('programme_move_every_day', 'Moves every day', 'Finished the 30-day programme “Move every day”.', 'footprints', 'body', 201),
  ('programme_read_one_book', 'One book, cover to cover', 'Finished the 30-day programme “Read one book”.', 'book-open', 'mind', 202),
  ('programme_quiet_ten', 'A quiet ten minutes', 'Finished the 30-day programme “A quiet ten minutes”.', 'sparkles', 'spirit', 203),
  ('programme_closer_to_my_people', 'Closer to their people', 'Finished the 30-day programme “Closer to my people”.', 'hand-heart', 'heart', 204),
  ('programme_own_my_mornings', 'Owns their mornings', 'Finished the 30-day programme “Own my mornings”.', 'mountain', 'freedom', 205)
on conflict (id) do nothing;

-- ───────────────────────────── The six programmes ─────────────────────────────
insert into public.programmes (id, pillar, title, summary, outcome, badge_id, sort_order) values
  ('know_your_money', 'wealth', 'Know your money',
   'Four weeks to see where your money goes, set one budget and begin to save.',
   'You will know what a month really costs you, and have a budget you chose yourself.', 'programme_know_your_money', 1),
  ('move_every_day', 'body', 'Move every day',
   'From ten minutes of walking to a week of real sessions, one small step at a time.',
   'Moving will be part of your week, and you will have one personal best to your name.', 'programme_move_every_day', 2),
  ('read_one_book', 'mind', 'Read one book',
   'Choose one book from the Library and finish it in a month, a few pages at a time.',
   'You will have read a whole book and written down what you take from it.', 'programme_read_one_book', 3),
  ('quiet_ten', 'spirit', 'A quiet ten minutes',
   'Ten minutes a day of stillness, prayer or reflection, and one act of service.',
   'You will have a quiet habit that is yours, and you will have served someone.', 'programme_quiet_ten', 4),
  ('closer_to_my_people', 'heart', 'Closer to my people',
   'Real conversations, thanks said out loud, and one relationship picked up again.',
   'The people who matter to you will have heard from you, and you from them.', 'programme_closer_to_my_people', 5),
  ('own_my_mornings', 'freedom', 'Own my mornings',
   'A wake-up time you choose, a plan made the night before, and one evening without the phone.',
   'Your mornings will begin the way you decided, not the way they happen to.', 'programme_own_my_mornings', 6)
on conflict (id) do nothing;

insert into public.programme_steps (programme_id, week, due_week, position, title, description, target_value, unit, duration_days, cadence, difficulty, tag, scales)
select v.programme_id, v.week, v.due_week, v.position, v.title, v.description, v.target_value, v.unit, v.duration_days,
       v.cadence::public.challenge_cadence, v.difficulty, v.tag, v.scales
from (values
  -- Know your money
  ('know_your_money', 1, 1, 1, 'Record what you spend', 'Each day, write what you spent in Money. Days you record there are counted here for you.', 4, 'days', 7, 'daily', 1, 'budget', true),
  ('know_your_money', 2, 2, 1, 'Keep recording every day', 'Keep writing what you spend in Money. The habit matters more than the amounts.', 5, 'days', 7, 'daily', 1, 'budget', true),
  ('know_your_money', 2, 2, 2, 'Set one budget for the month', 'Look at what you recorded, then set a monthly budget in Money that you can truly keep.', 1, 'budget set', 7, 'weekly', 1, null, false),
  ('know_your_money', 3, 3, 1, 'Put something aside', 'Choose a fixed amount, however small, and set it aside this week. Money you already have, never borrowed.', 1, 'deposits', 7, 'weekly', 1, null, false),
  ('know_your_money', 3, 3, 2, 'Record through the week', 'Another week of writing what you spend in Money.', 5, 'days', 7, 'daily', 1, 'budget', true),
  ('know_your_money', 4, 4, 1, 'Live inside your budget', 'Days you record in Money while the month''s spending is still inside your budget are counted here.', 4, 'days on budget', 7, 'daily', 2, 'budget', true),
  ('know_your_money', 4, 4, 2, 'Read your month and decide one change', 'Open your monthly report in Money and write down one thing you will do differently next month.', 1, 'decisions', 7, 'weekly', 1, null, false),
  -- Move every day
  ('move_every_day', 1, 1, 1, 'Walk for ten minutes', 'Ten minutes on foot, at any pace. Log each day you do it.', 4, 'walks', 7, 'daily', 1, null, true),
  ('move_every_day', 2, 2, 1, 'Walk for twenty minutes', 'Twice as long as last week. Log each day you do it.', 4, 'walks', 7, 'daily', 1, null, true),
  ('move_every_day', 3, 3, 1, 'Three longer sessions', 'Thirty minutes of anything that makes you breathe harder: a run, a ride, a game, the gym.', 3, 'sessions', 7, 'weekly', 2, 'workout', true),
  ('move_every_day', 4, 4, 1, 'A full week of sessions', 'Keep the sessions going through the last week.', 4, 'sessions', 7, 'weekly', 2, 'workout', true),
  ('move_every_day', 4, 4, 2, 'Set one personal best', 'Go a little further, faster or longer than you ever have, and write down what it was.', 1, 'personal bests', 7, 'weekly', 1, null, false),
  -- Read one book
  ('read_one_book', 1, 4, 1, 'Finish one book', 'Choose a book below and read it in the Library. It is counted here when you reach the last page.', 1, 'book', 30, 'monthly', 2, 'book', false),
  ('read_one_book', 1, 1, 2, 'Begin your book', 'Read for ten minutes on a few days this week. Log each day you read.', 4, 'reading days', 7, 'daily', 1, null, true),
  ('read_one_book', 2, 2, 1, 'Read most days', 'Ten minutes or more. Log each day you read.', 5, 'reading days', 7, 'daily', 1, null, true),
  ('read_one_book', 3, 3, 1, 'Keep the pages turning', 'You are past the middle. Log each day you read.', 5, 'reading days', 7, 'daily', 1, null, true),
  ('read_one_book', 4, 4, 1, 'Write what you take from it', 'Three things from the book that you want to remember or do. Log each one as you write it.', 3, 'takeaways', 7, 'weekly', 1, null, false),
  -- A quiet ten minutes
  ('quiet_ten', 1, 1, 1, 'Ten quiet minutes', 'Stillness, prayer or reflection, in whatever way is yours. Log each day you keep it.', 4, 'quiet times', 7, 'daily', 1, 'gratitude', true),
  ('quiet_ten', 2, 2, 1, 'Ten quiet minutes, most days', 'The same ten minutes, on more days.', 5, 'quiet times', 7, 'daily', 1, 'gratitude', true),
  ('quiet_ten', 2, 2, 2, 'Write one page', 'One page in a journal about what you noticed in the quiet.', 1, 'journal pages', 7, 'weekly', 1, null, false),
  ('quiet_ten', 3, 3, 1, 'Ten quiet minutes, nearly every day', 'By now it has a time and a place of its own.', 6, 'quiet times', 7, 'daily', 1, 'gratitude', true),
  ('quiet_ten', 4, 4, 1, 'Ten quiet minutes, the whole week', 'The last week. Keep it as often as you can.', 6, 'quiet times', 7, 'daily', 1, 'gratitude', true),
  ('quiet_ten', 4, 4, 2, 'Serve someone', 'Do one thing for someone who cannot repay you.', 1, 'acts of service', 7, 'weekly', 1, 'service', false),
  -- Closer to my people
  ('closer_to_my_people', 1, 1, 1, 'One real conversation', 'Twenty minutes with someone who matters, with the phone put away.', 1, 'conversations', 7, 'weekly', 1, null, false),
  ('closer_to_my_people', 1, 1, 2, 'Say thank you', 'Tell people what they did for you, in a message or out loud.', 3, 'thank-yous', 7, 'weekly', 1, null, true),
  ('closer_to_my_people', 2, 2, 1, 'Two real conversations', 'With two different people this week.', 2, 'conversations', 7, 'weekly', 1, null, false),
  ('closer_to_my_people', 3, 3, 1, 'Reach out to someone you lost touch with', 'One person you have not spoken to in a long time. A message is enough to begin.', 1, 'people', 7, 'weekly', 1, null, false),
  ('closer_to_my_people', 3, 3, 2, 'Keep the conversations going', 'Two more real conversations.', 2, 'conversations', 7, 'weekly', 1, null, false),
  ('closer_to_my_people', 4, 4, 1, 'Share a meal or a visit', 'Time in person with someone who matters to you.', 1, 'visits', 7, 'weekly', 1, null, false),
  ('closer_to_my_people', 4, 4, 2, 'Say one thing you have left unsaid', 'An apology, a thank-you or a truth that someone should hear from you.', 1, 'things said', 7, 'weekly', 2, null, false),
  -- Own my mornings
  ('own_my_mornings', 1, 1, 1, 'Get up at the time you chose', 'Choose one wake-up time and keep it. Log each morning you do.', 4, 'mornings', 7, 'daily', 1, null, true),
  ('own_my_mornings', 2, 2, 1, 'Get up on time, most days', 'The same time, on more mornings.', 5, 'mornings', 7, 'daily', 1, null, true),
  ('own_my_mornings', 2, 2, 2, 'Plan tomorrow the night before', 'Before you sleep, write the three things tomorrow is for.', 4, 'plans', 7, 'daily', 1, null, true),
  ('own_my_mornings', 3, 3, 1, 'A first hour that is yours', 'Decide what your first hour holds, and keep the phone out of it.', 5, 'mornings', 7, 'daily', 2, null, true),
  ('own_my_mornings', 4, 4, 1, 'A whole week of your mornings', 'The last week. Keep your first hour as often as you can.', 6, 'mornings', 7, 'daily', 2, null, true),
  ('own_my_mornings', 4, 4, 2, 'One evening without your phone', 'From dinner until you sleep, the phone stays in another room.', 1, 'evenings', 7, 'weekly', 1, null, false)
) as v (programme_id, week, due_week, position, title, description, target_value, unit, duration_days, cadence, difficulty, tag, scales)
where not exists (select 1 from public.programme_steps s where s.programme_id = v.programme_id);

-- ───────────────────────────── How a programme moves ─────────────────────────────

-- The target a step has at a given pace. A daily count never asks for more days than the step lasts.
create or replace function public.programme_target(p_target numeric, p_scales boolean, p_days integer, p_pace text)
returns numeric language sql immutable set search_path = '' as $$
  select case
    when not p_scales or p_pace = 'steady' then p_target
    when p_pace = 'gentle' then greatest(1, floor(p_target * 0.75))
    else least(p_days, ceil(p_target * 1.25))
  end;
$$;

-- Starts one step as a challenge of the person's own, running from today.
create or replace function public.programme_open_step(p_user_programme uuid, p_step uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  up public.user_programmes%rowtype;
  s public.programme_steps%rowtype;
  p public.programmes%rowtype;
  v_challenge uuid;
  v_row uuid;
begin
  select * into up from public.user_programmes where id = p_user_programme;
  select * into s from public.programme_steps where id = p_step and programme_id = up.programme_id;
  if up.id is null or s.id is null then return null; end if;
  select * into p from public.programmes where id = up.programme_id;

  insert into public.challenges (creator_id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days,
                                 proof_type, verification_level, source, tag)
  values (up.user_id, s.title, s.description, array[p.pillar], s.difficulty, s.cadence,
          public.programme_target(s.target_value, s.scales, s.duration_days, up.pace), s.unit, s.duration_days,
          'reflection', 'self', 'template', s.tag)
  returning id into v_challenge;

  insert into public.user_challenges (user_id, challenge_id, status, goal_link, start_date, deadline, user_programme_id, programme_step_id)
  values (up.user_id, v_challenge, 'active', null, current_date, current_date + s.duration_days, up.id, s.id)
  returning id into v_row;
  return v_row;
end;
$$;
revoke execute on function public.programme_open_step(uuid, uuid) from public, anon, authenticated;

-- Opens every step of the programme's current week that was not left out and is not there yet.
create or replace function public.programme_open_week(p_user_programme uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  up public.user_programmes%rowtype;
  s record;
  v_count integer := 0;
begin
  select * into up from public.user_programmes where id = p_user_programme;
  if up.id is null or up.status <> 'active' then return 0; end if;
  for s in
    select st.id from public.programme_steps st
    where st.programme_id = up.programme_id and st.week = up.week and st.id <> all (up.skipped)
      and not exists (select 1 from public.user_challenges uc where uc.user_programme_id = up.id and uc.programme_step_id = st.id)
    order by st.position
  loop
    perform public.programme_open_step(up.id, s.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.programme_open_week(uuid) from public, anon, authenticated;

-- After a step is verified: when everything due this week is done, open the next week, or finish.
create or replace function public.programme_advance(p_user_programme uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  up public.user_programmes%rowtype;
  p public.programmes%rowtype;
  v_waiting integer;
begin
  select * into up from public.user_programmes where id = p_user_programme for update;
  if up.id is null or up.status <> 'active' then return; end if;
  select * into p from public.programmes where id = up.programme_id;

  loop
    select count(*) into v_waiting from public.programme_steps st
    where st.programme_id = up.programme_id and st.due_week = up.week and st.id <> all (up.skipped)
      and not exists (select 1 from public.user_challenges uc
                      where uc.user_programme_id = up.id and uc.programme_step_id = st.id and uc.status = 'completed');
    exit when v_waiting > 0;

    if up.week >= 4 then
      update public.user_programmes set status = 'completed', completed_at = now(), ended_at = now() where id = up.id;
      if p.badge_id is not null then
        insert into public.user_badges (user_id, badge_id) values (up.user_id, p.badge_id) on conflict do nothing;
      end if;
      perform public.notify(up.user_id, 'achievement', 'Programme finished: ' || p.title,
                            'Thirty days, step by step. See what you did, and what could come next.',
                            '/programmes/' || p.id, 'programme_done:' || up.id);
      return;
    end if;

    up.week := up.week + 1;
    update public.user_programmes set week = up.week, week_opened_at = now() where id = up.id;
    perform public.programme_open_week(up.id);
    perform public.notify(up.user_id, 'achievement', 'Week ' || up.week || ' of “' || p.title || '” is open',
                          'Last week is done. Your next steps are ready whenever you are.',
                          '/programmes/' || p.id, 'programme_week:' || up.id || ':' || up.week);
  end loop;
end;
$$;
revoke execute on function public.programme_advance(uuid) from public, anon, authenticated;

create or replace function public.programme_on_challenge_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_programme_id is not null and new.status = 'completed' and old.status is distinct from 'completed' then
    perform public.programme_advance(new.user_programme_id);
  end if;
  return new;
end;
$$;
drop trigger if exists user_challenges_programme on public.user_challenges;
create trigger user_challenges_programme after update of status on public.user_challenges
  for each row execute function public.programme_on_challenge_change();

-- ───────────────────────────── What a person can do ─────────────────────────────

-- Starts a programme. `p_skip` lists steps to leave out: every week must keep at least one step.
create or replace function public.start_programme(p_programme text, p_pace text default 'steady', p_skip uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p public.programmes%rowtype;
  v_skip uuid[];
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into p from public.programmes where id = p_programme and active;
  if p.id is null then raise exception 'that programme is not available' using errcode = 'P0001'; end if;
  if coalesce(p_pace, '') not in ('gentle', 'steady', 'strong') then
    raise exception 'choose a pace: gentle, steady or strong' using errcode = 'P0001';
  end if;
  if p.premium and not public.is_premium(uid) then
    raise exception 'this programme is part of premium' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_programmes where user_id = uid and status = 'active') then
    raise exception 'you are already on a programme; finish it or leave it before starting another' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(s.id), '{}') into v_skip from public.programme_steps s
  where s.programme_id = p.id and s.id = any (coalesce(p_skip, '{}'));
  if exists (
    select 1 from generate_series(1, 4) w
    where not exists (select 1 from public.programme_steps s
                      where s.programme_id = p.id and s.due_week = w and s.id <> all (v_skip))
  ) then
    raise exception 'keep at least one step in every week' using errcode = 'P0001';
  end if;

  insert into public.user_programmes (user_id, programme_id, pace, skipped)
  values (uid, p.id, p_pace, v_skip) returning id into v_id;
  perform public.programme_open_week(v_id);
  return v_id;
end;
$$;
revoke execute on function public.start_programme(text, text, uuid[]) from public, anon;
grant execute on function public.start_programme(text, text, uuid[]) to authenticated;

-- Leaves the programme. Steps that are running stay as ordinary challenges of the person's own.
create or replace function public.leave_programme()
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.user_programmes set status = 'left', ended_at = now() where user_id = uid and status = 'active';
  if not found then raise exception 'you are not on a programme' using errcode = 'P0001'; end if;
end;
$$;
revoke execute on function public.leave_programme() from public, anon;
grant execute on function public.leave_programme() to authenticated;

-- A step that was closed without being verified can be started again, as often as needed.
create or replace function public.retry_programme_step(p_step uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  up public.user_programmes%rowtype;
  s public.programme_steps%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into up from public.user_programmes where user_id = uid and status = 'active' for update;
  if up.id is null then raise exception 'you are not on a programme' using errcode = 'P0001'; end if;
  select * into s from public.programme_steps where id = p_step and programme_id = up.programme_id;
  if s.id is null or s.week > up.week or s.id = any (up.skipped) then
    raise exception 'that step is not open yet' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_challenges uc
             where uc.user_programme_id = up.id and uc.programme_step_id = s.id and uc.status in ('active', 'completed')) then
    raise exception 'that step is already running or done' using errcode = 'P0001';
  end if;
  return public.programme_open_step(up.id, s.id);
end;
$$;
revoke execute on function public.retry_programme_step(uuid) from public, anon;
grant execute on function public.retry_programme_step(uuid) to authenticated;

-- Squad mates who are on a programme, and which week. Nothing else about their work is shown.
create or replace function public.squad_programmes()
returns table (user_id uuid, display_name text, username text, programme_id text, week smallint, started_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select pr.id, pr.display_name, pr.username, up.programme_id, up.week, up.started_at
  from public.squad_members me
  join public.squad_members sm on sm.squad_id = me.squad_id and sm.user_id <> me.user_id
  join public.user_programmes up on up.user_id = sm.user_id and up.status = 'active'
  join public.profiles pr on pr.id = sm.user_id
  where me.user_id = (select auth.uid()) and pr.suspended_at is null
  order by up.started_at;
$$;
revoke execute on function public.squad_programmes() from public, anon;
grant execute on function public.squad_programmes() to authenticated;

-- Tells the person's squad that they started a programme, once per programme, so mates can join.
create or replace function public.invite_squad_to_programme()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  up public.user_programmes%rowtype;
  p public.programmes%rowtype;
  v_name text;
  m record;
  v_count integer := 0;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into up from public.user_programmes where user_id = uid and status = 'active';
  if up.id is null then raise exception 'you are not on a programme' using errcode = 'P0001'; end if;
  select * into p from public.programmes where id = up.programme_id;
  select coalesce(nullif(display_name, ''), username) into v_name from public.profiles where id = uid;
  for m in
    select sm.user_id from public.squad_members me
    join public.squad_members sm on sm.squad_id = me.squad_id and sm.user_id <> me.user_id
    where me.user_id = uid
      and not exists (select 1 from public.user_programmes o where o.user_id = sm.user_id and o.status = 'active')
  loop
    perform public.notify(m.user_id, 'squad_activity', v_name || ' started “' || p.title || '”',
                          'Thirty days, one small step at a time. Start it too and do it together.',
                          '/programmes/' || p.id, 'programme_invite:' || up.id || ':' || m.user_id);
    v_count := v_count + 1;
  end loop;
  if v_count = 0 and not exists (select 1 from public.squad_members where user_id = uid) then
    raise exception 'you are not in a squad yet' using errcode = 'P0001';
  end if;
  return v_count;
end;
$$;
revoke execute on function public.invite_squad_to_programme() from public, anon;
grant execute on function public.invite_squad_to_programme() to authenticated;

-- ───────────────────────────── Admin ─────────────────────────────
create or replace function public.admin_save_programme(p_id text, p_title text, p_summary text, p_outcome text, p_active boolean, p_premium boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  update public.programmes set title = btrim(p_title), summary = btrim(p_summary), outcome = btrim(p_outcome),
    active = p_active, premium = p_premium, updated_at = now() where id = p_id;
  if not found then raise exception 'that programme was not found' using errcode = 'P0001'; end if;
end;
$$;
revoke execute on function public.admin_save_programme(text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.admin_save_programme(text, text, text, text, boolean, boolean) to authenticated;

-- Changes a step for people who start it from now on. Steps already running keep what they began with.
create or replace function public.admin_save_programme_step(p_step uuid, p_title text, p_description text, p_target numeric, p_unit text, p_days integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  update public.programme_steps set title = btrim(p_title), description = btrim(p_description), target_value = p_target,
    unit = btrim(p_unit), duration_days = p_days where id = p_step;
  if not found then raise exception 'that step was not found' using errcode = 'P0001'; end if;
end;
$$;
revoke execute on function public.admin_save_programme_step(uuid, text, text, numeric, text, integer) from public, anon;
grant execute on function public.admin_save_programme_step(uuid, text, text, numeric, text, integer) to authenticated;

-- How many people are on each programme, and how many finished it.
create or replace function public.admin_programme_counts()
returns table (programme_id text, active bigint, completed bigint, left_early bigint)
language sql stable security definer set search_path = '' as $$
  select up.programme_id,
         count(*) filter (where up.status = 'active'),
         count(*) filter (where up.status = 'completed'),
         count(*) filter (where up.status = 'left')
  from public.user_programmes up
  where public.is_platform_admin()
  group by up.programme_id;
$$;
revoke execute on function public.admin_programme_counts() from public, anon;
grant execute on function public.admin_programme_counts() to authenticated;
