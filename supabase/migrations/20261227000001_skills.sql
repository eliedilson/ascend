-- ASCEND: skill trees. Inside each pillar, nine skills in three branches.
-- Run after 20261226000001_rhythm.sql.
--
-- Skill points come only from verified challenges and are counted, never stored: one per
-- self-verified challenge in the pillar, two when it was verified with proof or by peers.
-- Skills are recognition. They change no XP, no score and no level.

insert into public.migration_files (file, label, marker) values
  ('20261227000001_skills.sql', 'Pillar journeys and skill trees', 'public.skills');

create table public.skills (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  pillar public.pillar not null,
  branch text not null,
  branch_name text not null,
  tier smallint not null check (tier between 1 and 3),
  name text not null,
  description text not null,
  parent_id text references public.skills (id),
  sort_order smallint not null default 0
);
alter table public.skills enable row level security;
create policy "skills are readable by signed-in users" on public.skills
  for select to authenticated using (true);
revoke all on public.skills from anon;
revoke insert, update, delete on public.skills from authenticated;

create table public.user_skills (
  user_id uuid not null references public.profiles (id) on delete cascade,
  skill_id text not null references public.skills (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, skill_id)
);
alter table public.user_skills enable row level security;
create policy "users read their own skills" on public.user_skills
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.user_skills from anon;
revoke insert, update, delete on public.user_skills from authenticated;

insert into public.skills (id, pillar, branch, branch_name, tier, name, description, parent_id, sort_order) values
  ('wealth_earn_1', 'wealth', 'earn', 'Earn', 1, 'Reliable Income', 'You show up for the work that pays you, week after week.', null, 1),
  ('wealth_earn_2', 'wealth', 'earn', 'Earn', 2, 'Valued Skills', 'You have built a skill other people will pay for.', 'wealth_earn_1', 2),
  ('wealth_earn_3', 'wealth', 'earn', 'Earn', 3, 'Multiple Streams', 'Your income no longer rests on a single source.', 'wealth_earn_2', 3),
  ('wealth_manage_1', 'wealth', 'manage', 'Manage', 1, 'Know Your Numbers', 'You know what comes in and what goes out.', null, 11),
  ('wealth_manage_2', 'wealth', 'manage', 'Manage', 2, 'Living Within Means', 'You spend less than you earn, on purpose.', 'wealth_manage_1', 12),
  ('wealth_manage_3', 'wealth', 'manage', 'Manage', 3, 'Debt-Wise', 'You treat borrowing with care and pay down what you owe.', 'wealth_manage_2', 13),
  ('wealth_grow_1', 'wealth', 'grow', 'Grow', 1, 'First Reserve', 'You have started a reserve for the unexpected.', null, 21),
  ('wealth_grow_2', 'wealth', 'grow', 'Grow', 2, 'Patient Saver', 'Saving is a habit, not an event.', 'wealth_grow_1', 22),
  ('wealth_grow_3', 'wealth', 'grow', 'Grow', 3, 'Long-Term Thinker', 'You make money decisions with years in mind.', 'wealth_grow_2', 23),
  ('body_move_1', 'body', 'move', 'Move', 1, 'Daily Mover', 'Movement is part of an ordinary day.', null, 1),
  ('body_move_2', 'body', 'move', 'Move', 2, 'Consistent Trainer', 'You train on a schedule you can keep.', 'body_move_1', 2),
  ('body_move_3', 'body', 'move', 'Move', 3, 'Enduring Athlete', 'You have built endurance that lasts.', 'body_move_2', 3),
  ('body_fuel_1', 'body', 'fuel', 'Fuel', 1, 'Mindful Eater', 'You notice what and when you eat.', null, 11),
  ('body_fuel_2', 'body', 'fuel', 'Fuel', 2, 'Kitchen Regular', 'You cook for yourself more often than not.', 'body_fuel_1', 12),
  ('body_fuel_3', 'body', 'fuel', 'Fuel', 3, 'Steady Nutrition', 'Eating well is your default, without extremes.', 'body_fuel_2', 13),
  ('body_recover_1', 'body', 'recover', 'Recover', 1, 'Sleep Keeper', 'You protect your sleep.', null, 21),
  ('body_recover_2', 'body', 'recover', 'Recover', 2, 'Rest Planner', 'Rest days are part of the plan.', 'body_recover_1', 22),
  ('body_recover_3', 'body', 'recover', 'Recover', 3, 'Resilient Body', 'You recover well and stay free of avoidable injury.', 'body_recover_2', 23),
  ('mind_read_1', 'mind', 'read', 'Read', 1, 'Regular Reader', 'Reading has a place in your week.', null, 1),
  ('mind_read_2', 'mind', 'read', 'Read', 2, 'Deep Reader', 'You finish demanding books and remember them.', 'mind_read_1', 2),
  ('mind_read_3', 'mind', 'read', 'Read', 3, 'Lifelong Scholar', 'Learning is a permanent part of your life.', 'mind_read_2', 3),
  ('mind_create_1', 'mind', 'create', 'Create', 1, 'First Draft', 'You make things, even rough ones.', null, 11),
  ('mind_create_2', 'mind', 'create', 'Create', 2, 'Steady Maker', 'You create on a rhythm, not only when inspired.', 'mind_create_1', 12),
  ('mind_create_3', 'mind', 'create', 'Create', 3, 'Finished Work', 'You bring creative work to a finish and share it.', 'mind_create_2', 13),
  ('mind_solve_1', 'mind', 'solve', 'Solve', 1, 'Curious Mind', 'You ask why and go looking for the answer.', null, 21),
  ('mind_solve_2', 'mind', 'solve', 'Solve', 2, 'Structured Thinker', 'You break hard problems into parts.', 'mind_solve_1', 22),
  ('mind_solve_3', 'mind', 'solve', 'Solve', 3, 'Problem Solver', 'You have solved problems that once looked out of reach.', 'mind_solve_2', 23),
  ('spirit_reflect_1', 'spirit', 'reflect', 'Reflect', 1, 'Quiet Minutes', 'You make room for stillness.', null, 1),
  ('spirit_reflect_2', 'spirit', 'reflect', 'Reflect', 2, 'Honest Journal', 'You write truthfully about your own life.', 'spirit_reflect_1', 2),
  ('spirit_reflect_3', 'spirit', 'reflect', 'Reflect', 3, 'Clear Values', 'You can name what you stand for.', 'spirit_reflect_2', 3),
  ('spirit_practice_1', 'spirit', 'practice', 'Practice', 1, 'Daily Practice', 'Your faith or philosophy has a daily form.', null, 11),
  ('spirit_practice_2', 'spirit', 'practice', 'Practice', 2, 'Rooted Routine', 'Your practice holds through busy and hard weeks.', 'spirit_practice_1', 12),
  ('spirit_practice_3', 'spirit', 'practice', 'Practice', 3, 'Deep Roots', 'Your convictions shape how you live.', 'spirit_practice_2', 13),
  ('spirit_serve_1', 'spirit', 'serve', 'Serve', 1, 'Small Kindness', 'You do good without being asked.', null, 21),
  ('spirit_serve_2', 'spirit', 'serve', 'Serve', 2, 'Regular Giver', 'You give time or resources on a rhythm.', 'spirit_serve_1', 22),
  ('spirit_serve_3', 'spirit', 'serve', 'Serve', 3, 'Purpose in Action', 'Your sense of purpose shows in what you do for others.', 'spirit_serve_2', 23),
  ('heart_connect_1', 'heart', 'connect', 'Connect', 1, 'Reaching Out', 'You make the first move to stay in touch.', null, 1),
  ('heart_connect_2', 'heart', 'connect', 'Connect', 2, 'Reliable Friend', 'People can count on you.', 'heart_connect_1', 2),
  ('heart_connect_3', 'heart', 'connect', 'Connect', 3, 'Community Builder', 'You bring people together.', 'heart_connect_2', 3),
  ('heart_communicate_1', 'heart', 'communicate', 'Communicate', 1, 'Good Listener', 'You listen to understand.', null, 11),
  ('heart_communicate_2', 'heart', 'communicate', 'Communicate', 2, 'Honest Words', 'You say what is true, kindly.', 'heart_communicate_1', 12),
  ('heart_communicate_3', 'heart', 'communicate', 'Communicate', 3, 'Hard Conversations', 'You can have the conversation most people avoid.', 'heart_communicate_2', 13),
  ('heart_steady_1', 'heart', 'steady', 'Steady', 1, 'Naming Feelings', 'You can tell what you feel and say it.', null, 21),
  ('heart_steady_2', 'heart', 'steady', 'Steady', 2, 'Calm Under Pressure', 'You stay steady when things heat up.', 'heart_steady_1', 22),
  ('heart_steady_3', 'heart', 'steady', 'Steady', 3, 'Emotional Maturity', 'You respond rather than react.', 'heart_steady_2', 23),
  ('freedom_independence_1', 'freedom', 'independence', 'Independence', 1, 'Own Decisions', 'You make your own choices and own the results.', null, 1),
  ('freedom_independence_2', 'freedom', 'independence', 'Independence', 2, 'Self-Reliant', 'You can look after yourself and your responsibilities.', 'freedom_independence_1', 2),
  ('freedom_independence_3', 'freedom', 'independence', 'Independence', 3, 'Life by Design', 'Your days look the way you chose.', 'freedom_independence_2', 3),
  ('freedom_experience_1', 'freedom', 'experience', 'Experience', 1, 'New Places', 'You go and see for yourself.', null, 11),
  ('freedom_experience_2', 'freedom', 'experience', 'Experience', 2, 'Meaningful Adventures', 'You plan experiences that matter to you.', 'freedom_experience_1', 12),
  ('freedom_experience_3', 'freedom', 'experience', 'Experience', 3, 'Stories Worth Telling', 'You have lived things you will remember.', 'freedom_experience_2', 13),
  ('freedom_ambition_1', 'freedom', 'ambition', 'Ambition', 1, 'A Clear Dream', 'You know what you are building toward.', null, 21),
  ('freedom_ambition_2', 'freedom', 'ambition', 'Ambition', 2, 'Milestones Met', 'You have reached real milestones on the way.', 'freedom_ambition_1', 22),
  ('freedom_ambition_3', 'freedom', 'ambition', 'Ambition', 3, 'Dream Realised', 'You have made a dream real.', 'freedom_ambition_2', 23);

-- Points earned in a pillar, from verified challenges only. Internal.
create or replace function public.skill_points_earned(p_user uuid, p_pillar public.pillar)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when v.level = 'self' then 1 else 2 end), 0)::integer
  from public.verifications v
  join public.user_challenges uc on uc.id = v.user_challenge_id
  join public.challenges c on c.id = uc.challenge_id
  where v.user_id = p_user and p_pillar = any (c.pillars);
$$;

create or replace function public.skill_points_spent(p_user uuid, p_pillar public.pillar)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(s.tier), 0)::integer
  from public.user_skills us join public.skills s on s.id = us.skill_id
  where us.user_id = p_user and s.pillar = p_pillar;
$$;

-- The whole tree for one pillar, with what the person has unlocked and can afford.
create or replace function public.my_skill_tree(p_pillar public.pillar)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_earned integer;
  v_spent integer;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  v_earned := public.skill_points_earned(uid, p_pillar);
  v_spent := public.skill_points_spent(uid, p_pillar);
  return jsonb_build_object(
    'earned', v_earned, 'spent', v_spent, 'available', greatest(0, v_earned - v_spent),
    'skills', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'branch', s.branch, 'branch_name', s.branch_name, 'tier', s.tier, 'name', s.name,
        'description', s.description, 'parent_id', s.parent_id, 'cost', s.tier,
        'unlocked_at', us.unlocked_at) order by s.sort_order), '[]'::jsonb)
      from public.skills s
      left join public.user_skills us on us.skill_id = s.id and us.user_id = uid
      where s.pillar = p_pillar));
end;
$$;

-- Unlock one skill: the one before it must be unlocked, and the points must be there.
create or replace function public.unlock_skill(p_skill text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  s public.skills;
  v_available integer;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- One unlock at a time per person, so two requests cannot spend the same points.
  perform pg_advisory_xact_lock(hashtextextended('skills:' || uid::text, 0));
  select * into s from public.skills where id = p_skill;
  if not found then raise exception 'that skill was not found' using errcode = 'P0001'; end if;
  if exists (select 1 from public.user_skills where user_id = uid and skill_id = s.id) then
    raise exception 'you have already unlocked this skill' using errcode = 'P0001';
  end if;
  if s.parent_id is not null and not exists (select 1 from public.user_skills where user_id = uid and skill_id = s.parent_id) then
    raise exception 'unlock the skill before it first' using errcode = 'P0001';
  end if;
  v_available := public.skill_points_earned(uid, s.pillar) - public.skill_points_spent(uid, s.pillar);
  if v_available < s.tier then
    raise exception 'this skill needs % skill point%; verify more challenges in this pillar to earn them',
      s.tier, case when s.tier = 1 then '' else 's' end using errcode = 'P0001';
  end if;
  insert into public.user_skills (user_id, skill_id) values (uid, s.id);
  return jsonb_build_object('id', s.id, 'name', s.name, 'available', v_available - s.tier);
end;
$$;

-- Everything the pillar page shows that is not already loaded elsewhere: verified work in
-- this pillar, week by week, and the totals.
create or replace function public.my_pillar_journey(p_pillar public.pillar)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_week date := date_trunc('week', now() at time zone 'UTC')::date;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return (
    with mine as (
      select v.verified_at, v.level, v.xp_awarded, v.pillar_points, c.title, uc.id as user_challenge_id
      from public.verifications v
      join public.user_challenges uc on uc.id = v.user_challenge_id
      join public.challenges c on c.id = uc.challenge_id
      where v.user_id = uid and p_pillar = any (c.pillars)
    ), weeks as (
      select w::date as week from generate_series(v_week - 77, v_week, interval '7 days') w
    )
    select jsonb_build_object(
      'verified', (select count(*) from mine),
      'with_proof', (select count(*) from mine where level <> 'self'),
      'points', (select coalesce(sum(pillar_points), 0) from mine),
      'xp', (select coalesce(sum(xp_awarded), 0) from mine),
      'first_at', (select min(verified_at) from mine),
      'sessions', (select count(*) from public.progress_logs l
                   join public.user_challenges uc on uc.id = l.user_challenge_id
                   join public.challenges c on c.id = uc.challenge_id
                   where l.user_id = uid and p_pillar = any (c.pillars)),
      'weeks', (select jsonb_agg(jsonb_build_object('week', w.week,
                  'points', (select coalesce(sum(m.pillar_points), 0) from mine m
                             where date_trunc('week', m.verified_at at time zone 'UTC')::date = w.week),
                  'verified', (select count(*) from mine m
                               where date_trunc('week', m.verified_at at time zone 'UTC')::date = w.week)) order by w.week)
                from weeks w),
      'history', (select coalesce(jsonb_agg(jsonb_build_object('at', m.verified_at, 'title', m.title, 'points', m.pillar_points,
                    'xp', m.xp_awarded, 'level', m.level, 'id', m.user_challenge_id) order by m.verified_at desc), '[]'::jsonb)
                  from (select * from mine order by verified_at desc limit 8) m)));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.my_skill_tree(public.pillar)', 'public.unlock_skill(text)', 'public.my_pillar_journey(public.pillar)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.skill_points_earned(uuid, public.pillar)', 'public.skill_points_spent(uuid, public.pillar)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
