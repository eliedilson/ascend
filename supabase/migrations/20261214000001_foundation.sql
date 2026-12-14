-- ASCEND · Phase 1 · Foundation
-- Profiles, onboarding, pillar scores, levels, challenges (definitions + per-user state), badges.
-- Row-level security is enabled on every table.

-- ───────────────────────────── Types ─────────────────────────────
create type public.pillar as enum ('wealth', 'body', 'mind', 'spirit', 'heart', 'freedom');
create type public.visibility as enum ('private', 'squad', 'public');
create type public.challenge_status as enum ('draft', 'active', 'completed', 'failed', 'abandoned');
create type public.challenge_cadence as enum ('daily', 'weekly', 'monthly', 'quarterly', 'annual', 'life');
create type public.challenge_mode as enum ('individual', 'group', 'duel');
create type public.proof_type as enum ('reflection', 'photo', 'document', 'screenshot', 'book_summary', 'quiz', 'link');
create type public.verification_level as enum ('self', 'proof', 'peer');
create type public.challenge_source as enum ('user', 'ai', 'template');

-- ───────────────────────────── Helpers ─────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Base XP by difficulty: 1 = 50, 2 = 100, 3 = 200, 4 = 400, 5 = 800.
create or replace function public.base_xp(difficulty smallint)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case difficulty
    when 1 then 50 when 2 then 100 when 3 then 200 when 4 then 400 when 5 then 800
  end;
$$;

-- ───────────────────────────── Levels (reference) ─────────────────────────────
create table public.levels (
  level smallint primary key check (level between 1 and 10),
  title text not null unique,
  xp_required integer not null check (xp_required >= 0),
  -- Balance rule: minimum score required in EVERY pillar to hold this level.
  min_pillar_score smallint not null default 0 check (min_pillar_score between 0 and 100)
);
alter table public.levels enable row level security;
create policy "levels are readable by everyone" on public.levels
  for select to anon, authenticated using (true);

-- ───────────────────────────── Profiles ─────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text check (char_length(display_name) <= 60),
  avatar_url text,
  bio text check (char_length(bio) <= 500),
  mission_statement text check (char_length(mission_statement) <= 600),
  short_term_goals text check (char_length(short_term_goals) <= 1000),
  long_term_goals text check (char_length(long_term_goals) <= 1000),
  spiritual_path text check (char_length(spiritual_path) <= 80),
  hours_per_week smallint check (hours_per_week between 1 and 80),
  -- Money amounts are private unless the user chooses otherwise.
  money_visibility public.visibility not null default 'private',
  profile_visibility public.visibility not null default 'squad',
  xp integer not null default 0 check (xp >= 0),
  level smallint not null default 1 references public.levels (level),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
create policy "users read their own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "users update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- XP, level and onboarding completion are earned, never typed in: clients may only
-- update the descriptive columns.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (
  username, display_name, avatar_url, bio, mission_statement, short_term_goals,
  long_term_goals, spiritual_path, hours_per_week, money_visibility, profile_visibility
) on public.profiles to authenticated;

-- ───────────────────────────── Pillar scores ─────────────────────────────
create table public.pillar_scores (
  user_id uuid not null references public.profiles (id) on delete cascade,
  pillar public.pillar not null,
  score smallint not null default 0 check (score between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, pillar)
);
create trigger pillar_scores_updated_at before update on public.pillar_scores
  for each row execute function public.set_updated_at();

alter table public.pillar_scores enable row level security;
create policy "users read their own pillar scores" on public.pillar_scores
  for select to authenticated using (user_id = (select auth.uid()));
-- Scores only change through verified work (server-side functions), never direct writes.
revoke insert, update, delete on public.pillar_scores from anon, authenticated;

-- ───────────────────────────── Onboarding answers ─────────────────────────────
create table public.onboarding_answers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  who_am_i text check (char_length(who_am_i) <= 2000),
  who_i_become text check (char_length(who_i_become) <= 2000),
  financial_freedom text check (char_length(financial_freedom) <= 2000),
  biggest_dreams text check (char_length(biggest_dreams) <= 2000),
  skills_to_develop text check (char_length(skills_to_develop) <= 2000),
  habits_to_build text check (char_length(habits_to_build) <= 2000),
  rating_body smallint check (rating_body between 1 and 10),
  rating_spirit smallint check (rating_spirit between 1 and 10),
  rating_heart smallint check (rating_heart between 1 and 10),
  rating_finances smallint check (rating_finances between 1 and 10),
  hours_per_week smallint check (hours_per_week between 1 and 80),
  past_obstacles text check (char_length(past_obstacles) <= 2000),
  current_step smallint not null default 0,
  -- The latest AI-generated draft (mission, starting scores, starter challenges),
  -- kept so the review screen survives a reload. Nothing here counts until accepted.
  generated_plan jsonb,
  plan_generated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger onboarding_answers_updated_at before update on public.onboarding_answers
  for each row execute function public.set_updated_at();

alter table public.onboarding_answers enable row level security;
create policy "users read their own onboarding answers" on public.onboarding_answers
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users insert their own onboarding answers" on public.onboarding_answers
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "users update their own onboarding answers" on public.onboarding_answers
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ───────────────────────────── Challenges (definitions) ─────────────────────────────
create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references public.profiles (id) on delete cascade, -- null = ASCEND template
  title text not null check (char_length(title) between 3 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  pillars public.pillar[] not null
    check (cardinality(pillars) between 1 and 3),
  difficulty smallint not null check (difficulty between 1 and 5),
  cadence public.challenge_cadence not null default 'monthly',
  mode public.challenge_mode not null default 'individual',
  target_value numeric(14, 2) not null check (target_value > 0),
  unit text not null check (char_length(unit) between 1 and 40),
  duration_days integer not null check (duration_days between 1 and 3650),
  proof_type public.proof_type not null default 'reflection',
  verification_level public.verification_level not null default 'proof',
  xp_reward integer generated always as (public.base_xp(difficulty)) stored,
  source public.challenge_source not null default 'user',
  is_template boolean not null default false,
  parent_challenge_id uuid references public.challenges (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Self-verification is only allowed on low-difficulty challenges.
  constraint self_verified_only_when_easy
    check (verification_level <> 'self' or difficulty <= 2),
  constraint templates_have_no_owner
    check ((is_template and creator_id is null) or (not is_template and creator_id is not null))
);
create index challenges_creator_idx on public.challenges (creator_id);
create index challenges_template_idx on public.challenges (is_template) where is_template;
create trigger challenges_updated_at before update on public.challenges
  for each row execute function public.set_updated_at();

alter table public.challenges enable row level security;
create policy "users read their own challenges and templates" on public.challenges
  for select to authenticated
  using (is_template or creator_id = (select auth.uid()));
create policy "users create their own challenges" on public.challenges
  for insert to authenticated
  with check (creator_id = (select auth.uid()) and not is_template);
create policy "users update their own challenges" on public.challenges
  for update to authenticated
  using (creator_id = (select auth.uid()) and not is_template)
  with check (creator_id = (select auth.uid()) and not is_template);
create policy "users delete their own challenges" on public.challenges
  for delete to authenticated
  using (creator_id = (select auth.uid()) and not is_template);

-- ───────────────────────────── User challenges (per-user state) ─────────────────────────────
create table public.user_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  status public.challenge_status not null default 'draft',
  visibility public.visibility not null default 'private',
  -- Why this challenge matters: every challenge connects to a goal the user chose.
  goal_link text check (char_length(goal_link) <= 300),
  progress numeric(14, 2) not null default 0 check (progress >= 0),
  start_date date,
  deadline date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, challenge_id),
  constraint active_challenges_have_dates
    check (status = 'draft' or (start_date is not null and deadline is not null)),
  constraint deadline_after_start check (deadline is null or start_date is null or deadline >= start_date)
);
create index user_challenges_user_status_idx on public.user_challenges (user_id, status);
create trigger user_challenges_updated_at before update on public.user_challenges
  for each row execute function public.set_updated_at();

alter table public.user_challenges enable row level security;
create policy "users read their own user challenges" on public.user_challenges
  for select to authenticated using (user_id = (select auth.uid()));
-- A challenge is never completed by a direct write: "completed" and "failed" are set
-- by the verification flow (Phase 2). Clients can draft, activate and abandon.
create policy "users add their own user challenges" on public.user_challenges
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status in ('draft', 'active')
    and progress = 0
    and completed_at is null
  );
create policy "users update their own open user challenges" on public.user_challenges
  for update to authenticated
  using (user_id = (select auth.uid()) and status in ('draft', 'active'))
  with check (
    user_id = (select auth.uid())
    and status in ('draft', 'active', 'abandoned')
    and completed_at is null
  );
create policy "users delete their own drafts" on public.user_challenges
  for delete to authenticated
  using (user_id = (select auth.uid()) and status = 'draft');
revoke update on public.user_challenges from anon, authenticated;
grant update (status, visibility, goal_link, start_date, deadline) on public.user_challenges to authenticated;

-- ───────────────────────────── Badges (reference) ─────────────────────────────
create table public.badges (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  name text not null,
  description text not null,
  icon text not null,
  pillar public.pillar,
  sort_order smallint not null default 0
);
alter table public.badges enable row level security;
create policy "badges are readable by signed-in users" on public.badges
  for select to authenticated using (true);

create table public.user_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge_id text not null references public.badges (id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
alter table public.user_badges enable row level security;
create policy "users read their own badges" on public.user_badges
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.user_badges from anon, authenticated;

-- ───────────────────────────── New-user bootstrap ─────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text;
  candidate text;
begin
  base := lower(regexp_replace(split_part(coalesce(new.email, 'explorer'), '@', 1), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(base) < 3 then
    base := 'explorer';
  end if;
  base := left(base, 16);
  candidate := base;
  while exists (select 1 from public.profiles where username = candidate) loop
    candidate := base || '_' || substr(md5(gen_random_uuid()::text), 1, 5);
  end loop;

  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    candidate,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), 60),
    new.raw_user_meta_data ->> 'avatar_url'
  );

  insert into public.pillar_scores (user_id, pillar)
  select new.id, p from unnest(enum_range(null::public.pillar)) as p;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────────── Onboarding completion ─────────────────────────────
-- Applies the outcome of onboarding in one transaction: mission statement, hours,
-- and (first time only) the starting pillar baseline.
--
-- The baseline is capped at 9 so a self-assessment can never satisfy a level gate on
-- its own (the first gate is 10 in every pillar). Redoing onboarding never resets
-- scores that were earned through verified work.
create or replace function public.complete_onboarding(
  p_mission_statement text,
  p_starting_scores jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  first_time boolean;
  p public.pillar;
  raw numeric;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_mission_statement is null or char_length(btrim(p_mission_statement)) < 10
     or char_length(p_mission_statement) > 600 then
    raise exception 'mission statement must be between 10 and 600 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.onboarding_answers where user_id = uid) then
    raise exception 'onboarding answers are missing' using errcode = '22023';
  end if;

  select onboarding_completed_at is null into first_time
  from public.profiles where id = uid for update;

  if first_time then
    foreach p in array enum_range(null::public.pillar) loop
      raw := coalesce((p_starting_scores ->> p::text)::numeric, 0);
      update public.pillar_scores
      set score = least(9, greatest(0, round(raw)))::smallint
      where user_id = uid and pillar = p;
    end loop;
  end if;

  update public.profiles
  set mission_statement = btrim(p_mission_statement),
      hours_per_week = coalesce(
        (select hours_per_week from public.onboarding_answers where user_id = uid),
        hours_per_week
      ),
      onboarding_completed_at = coalesce(onboarding_completed_at, now())
  where id = uid;
end;
$$;

revoke execute on function public.complete_onboarding(text, jsonb) from public, anon;
grant execute on function public.complete_onboarding(text, jsonb) to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ───────────────────────────── Storage: avatars ─────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars are publicly readable" on storage.objects
  for select to anon, authenticated using (bucket_id = 'avatars');
create policy "users upload their own avatar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "users replace their own avatar" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "users delete their own avatar" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
