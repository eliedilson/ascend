-- ASCEND: a second month for each programme.
-- Run after 20270126000001_quick_start.sql.
--
-- Someone who finishes a 30-day programme is offered the month that follows it, on the same
-- pillar. A second month is listed only once the first is finished, and cannot be started
-- before then. An admin can mark any of them as premium under Admin, Programmes.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270127000001_follow_on_programmes.sql', 'Second-month programmes', 'public.programmes_follows_idx')
on conflict (file) do update set marker = excluded.marker;

alter table public.programmes add column if not exists follows text references public.programmes (id) on delete set null;
create index if not exists programmes_follows_idx on public.programmes (follows) where follows is not null;

insert into public.badges (id, name, description, icon, pillar, sort_order) values
  ('programme_grow_your_savings', 'Keeps saving', 'Finished the second-month programme “Grow your savings”.', 'coins', 'wealth', 210),
  ('programme_stronger_every_week', 'Stronger every week', 'Finished the second-month programme “Stronger every week”.', 'dumbbell', 'body', 211),
  ('programme_read_a_second_book', 'Two books, cover to cover', 'Finished the second-month programme “Read a second book”.', 'book-open', 'mind', 212),
  ('programme_fifteen_quiet_minutes', 'Fifteen quiet minutes', 'Finished the second-month programme “Fifteen quiet minutes”.', 'sparkles', 'spirit', 213),
  ('programme_show_up_for_my_people', 'Shows up for their people', 'Finished the second-month programme “Show up for my people”.', 'hand-heart', 'heart', 214),
  ('programme_own_my_evenings', 'Owns their evenings', 'Finished the second-month programme “Own my evenings”.', 'moon', 'freedom', 215)
on conflict (id) do nothing;

insert into public.programmes (id, pillar, title, summary, outcome, badge_id, sort_order, follows) values
  ('grow_your_savings', 'wealth', 'Grow your savings',
   'A second month: a deposit every week, one cost cut, and a number to save from now on.',
   'You will have saved three weeks in a row and know what you can set aside every month.', 'programme_grow_your_savings', 11, 'know_your_money'),
  ('stronger_every_week', 'body', 'Stronger every week',
   'A second month: three sessions a week, then four, and a new personal best.',
   'Four sessions a week will feel normal, and you will have beaten your own best.', 'programme_stronger_every_week', 12, 'move_every_day'),
  ('read_a_second_book', 'mind', 'Read a second book',
   'A second month: another whole book, a little more each day, and one idea passed on.',
   'You will have read two books in two months and explained one idea to someone else.', 'programme_read_a_second_book', 13, 'read_one_book'),
  ('fifteen_quiet_minutes', 'spirit', 'Fifteen quiet minutes',
   'A second month: five minutes more each day, one page written, and one act of service.',
   'Your quiet time will be longer and steadier, and you will have served someone again.', 'programme_fifteen_quiet_minutes', 14, 'quiet_ten'),
  ('show_up_for_my_people', 'heart', 'Show up for my people',
   'A second month: more conversations, real help given, and the next visit planned.',
   'The people who matter to you will have had your time, your help and a date to meet again.', 'programme_show_up_for_my_people', 15, 'closer_to_my_people'),
  ('own_my_evenings', 'freedom', 'Own my evenings',
   'A second month: the phone away before sleep, a bedtime you choose, and one evening that is yours.',
   'Your evenings will end the way you decided, and your mornings will be easier for it.', 'programme_own_my_evenings', 16, 'own_my_mornings')
on conflict (id) do nothing;

insert into public.programme_steps (programme_id, week, due_week, position, title, description, target_value, unit, duration_days, cadence, difficulty, tag, scales)
select v.programme_id, v.week, v.due_week, v.position, v.title, v.description, v.target_value, v.unit, v.duration_days,
       v.cadence::public.challenge_cadence, v.difficulty, v.tag, v.scales
from (values
  ('grow_your_savings', 1, 1, 1, 'Name what you are saving for', 'One thing, with an amount and a date. Write it down where you will see it.', 1, 'goals', 7, 'weekly', 1, null::text, false),
  ('grow_your_savings', 1, 1, 2, 'Look at your budget twice', 'Open Money twice this week and see how the month is going.', 2, 'checks', 7, 'weekly', 1, null::text, true),
  ('grow_your_savings', 2, 2, 1, 'Put something aside', 'A fixed amount, however small. Money you already have, never borrowed.', 1, 'deposits', 7, 'weekly', 1, null::text, false),
  ('grow_your_savings', 2, 2, 2, 'One day without spending', 'Choose a day and spend nothing on it. Plan it the night before.', 1, 'no-spend days', 7, 'weekly', 1, null::text, true),
  ('grow_your_savings', 3, 3, 1, 'Put something aside again', 'The same amount as last week, or a little more.', 1, 'deposits', 7, 'weekly', 1, null::text, false),
  ('grow_your_savings', 3, 3, 2, 'Find one cost to cut', 'Look through the month and choose one thing you pay for and can do without.', 1, 'decisions', 7, 'weekly', 1, null::text, false),
  ('grow_your_savings', 4, 4, 1, 'A third deposit', 'Three weeks in a row makes it a habit.', 1, 'deposits', 7, 'weekly', 2, null::text, false),
  ('grow_your_savings', 4, 4, 2, 'Count what you saved', 'Add up the month and decide the amount you will set aside every month from now on.', 1, 'decisions', 7, 'weekly', 1, null::text, false),
  ('stronger_every_week', 1, 1, 1, 'Three sessions', 'Thirty minutes of anything that makes you breathe harder.', 3, 'sessions', 7, 'weekly', 2, 'workout', true),
  ('stronger_every_week', 2, 2, 1, 'Three sessions again', 'The same three, a little harder than last week.', 3, 'sessions', 7, 'weekly', 2, 'workout', true),
  ('stronger_every_week', 2, 2, 2, 'One long walk', 'An hour on foot, at any pace.', 1, 'walks', 7, 'weekly', 1, null::text, false),
  ('stronger_every_week', 3, 3, 1, 'Four sessions', 'One more than before. Spread them through the week.', 4, 'sessions', 7, 'weekly', 2, 'workout', true),
  ('stronger_every_week', 4, 4, 1, 'Four sessions, the last week', 'Keep the four going to the end.', 4, 'sessions', 7, 'weekly', 2, 'workout', true),
  ('stronger_every_week', 4, 4, 2, 'Beat your personal best', 'Go further, faster or longer than the best you set last month.', 1, 'personal bests', 7, 'weekly', 1, null::text, false),
  ('read_a_second_book', 1, 4, 1, 'Finish a second book', 'Choose a book and read it in the Library. It is counted here when you reach the last page.', 1, 'book', 30, 'monthly', 2, 'book', false),
  ('read_a_second_book', 1, 1, 2, 'Read most days', 'Ten minutes or more. Log each day you read.', 5, 'reading days', 7, 'daily', 1, null::text, true),
  ('read_a_second_book', 2, 2, 1, 'Fifteen minutes a day', 'A little longer each time. Log each day you read.', 5, 'reading days', 7, 'daily', 1, null::text, true),
  ('read_a_second_book', 3, 3, 1, 'Keep the pages turning', 'You are past the middle. Log each day you read.', 5, 'reading days', 7, 'daily', 1, null::text, true),
  ('read_a_second_book', 4, 4, 1, 'Tell someone one idea from it', 'Explain one thing from the book to another person, in your own words.', 1, 'conversations', 7, 'weekly', 1, null::text, false),
  ('fifteen_quiet_minutes', 1, 1, 1, 'Fifteen quiet minutes', 'Five minutes more than before, in the way that is yours. Log each day you keep it.', 5, 'quiet times', 7, 'daily', 1, 'gratitude', true),
  ('fifteen_quiet_minutes', 2, 2, 1, 'Fifteen quiet minutes, most days', 'The same fifteen minutes, at the same time of day.', 5, 'quiet times', 7, 'daily', 1, 'gratitude', true),
  ('fifteen_quiet_minutes', 2, 2, 2, 'Write one page', 'One page in a journal about what you noticed in the quiet.', 1, 'journal pages', 7, 'weekly', 1, null::text, false),
  ('fifteen_quiet_minutes', 3, 3, 1, 'Fifteen quiet minutes, nearly every day', 'Let it be the first thing or the last thing of the day.', 6, 'quiet times', 7, 'daily', 1, 'gratitude', true),
  ('fifteen_quiet_minutes', 4, 4, 1, 'Fifteen quiet minutes, the whole week', 'The last week. Keep it as often as you can.', 6, 'quiet times', 7, 'daily', 1, 'gratitude', true),
  ('fifteen_quiet_minutes', 4, 4, 2, 'Serve someone', 'Do one thing for someone who cannot repay you.', 1, 'acts of service', 7, 'weekly', 1, 'service', false),
  ('show_up_for_my_people', 1, 1, 1, 'Two real conversations', 'Twenty minutes each, with the phone put away.', 2, 'conversations', 7, 'weekly', 1, null::text, false),
  ('show_up_for_my_people', 2, 2, 1, 'Help someone with something real', 'Give an hour to something another person needs done.', 1, 'acts of service', 7, 'weekly', 1, 'service', false),
  ('show_up_for_my_people', 2, 2, 2, 'Say thank you', 'Tell people what they did for you, in a message or out loud.', 3, 'thank-yous', 7, 'weekly', 1, null::text, true),
  ('show_up_for_my_people', 3, 3, 1, 'Reach out to someone you lost touch with', 'One person you have not spoken to in a long time. A message is enough to begin.', 1, 'people', 7, 'weekly', 1, null::text, false),
  ('show_up_for_my_people', 3, 3, 2, 'Keep the conversations going', 'Two more real conversations.', 2, 'conversations', 7, 'weekly', 1, null::text, false),
  ('show_up_for_my_people', 4, 4, 1, 'Share a meal or a visit', 'Time in person with someone who matters to you.', 1, 'visits', 7, 'weekly', 1, null::text, false),
  ('show_up_for_my_people', 4, 4, 2, 'Plan the next time', 'Before you part, agree when you will see each other again.', 1, 'plans', 7, 'weekly', 1, null::text, false),
  ('own_my_evenings', 1, 1, 1, 'Phone away an hour before sleep', 'Put it in another room for the last hour of the day. Log each evening you do.', 4, 'evenings', 7, 'daily', 1, null::text, true),
  ('own_my_evenings', 2, 2, 1, 'Phone away, most evenings', 'The same last hour, on more evenings.', 5, 'evenings', 7, 'daily', 1, null::text, true),
  ('own_my_evenings', 2, 2, 2, 'Plan tomorrow the night before', 'Before you sleep, write the three things tomorrow is for.', 4, 'plans', 7, 'daily', 1, null::text, true),
  ('own_my_evenings', 3, 3, 1, 'In bed at the time you chose', 'Choose a bedtime and keep it. Log each night you do.', 5, 'nights', 7, 'daily', 2, null::text, true),
  ('own_my_evenings', 4, 4, 1, 'A whole week of your evenings', 'The last week. Keep your bedtime as often as you can.', 6, 'nights', 7, 'daily', 2, null::text, true),
  ('own_my_evenings', 4, 4, 2, 'One whole evening for yourself', 'No phone and no work: a book, a walk, a meal, people you like.', 1, 'evenings', 7, 'weekly', 1, null::text, false)
) as v (programme_id, week, due_week, position, title, description, target_value, unit, duration_days, cadence, difficulty, tag, scales)
where not exists (select 1 from public.programme_steps s where s.programme_id = v.programme_id);

-- Starting: as before, and a second month only after its first.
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
  if p.follows is not null and not exists (
    select 1 from public.user_programmes where user_id = uid and programme_id = p.follows and status = 'completed'
  ) then
    raise exception 'this is a second month: finish the first programme before starting it' using errcode = 'P0001';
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
