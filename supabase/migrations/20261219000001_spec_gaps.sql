-- ASCEND — closing the gaps left from the spec:
--   challenge tags (exact badge rules), profile frames, special missions unlocked by level,
--   community templates, duels, reporting of comments / messages / members / templates,
--   and a recall quiz that works without the AI provider.
-- Row-level security stays on for every table.

-- ───────────────────────────── Challenge tags ─────────────────────────────
-- What a challenge counts toward. Badges read this instead of guessing from the wording.
alter table public.challenges
  add column tag text check (tag in ('revenue', 'budget', 'workout', 'sleep', 'gratitude', 'service', 'book', 'none')),
  add column min_level smallint not null default 1 references public.levels (level),
  add column author_id uuid references public.profiles (id) on delete cascade,
  add column published_from uuid references public.challenges (id) on delete set null;
create unique index challenges_published_once on public.challenges (author_id, published_from) where author_id is not null;
create index challenges_author_idx on public.challenges (author_id) where author_id is not null;

-- The starting suggestion for a new challenge's tag. Stored once, shown to the person, editable while it is a draft.
create or replace function public.suggest_challenge_tag(p_title text, p_description text, p_unit text, p_pillars public.pillar[])
returns text language sql immutable set search_path = '' as $$
  select case
    when 'wealth' = any (p_pillars) and (lower(p_title) ~ '(revenue|first sale|paying customer|first client|first customer)'
         or lower(p_unit) ~ '(revenue|sale|customer|client)') then 'revenue'
    when 'wealth' = any (p_pillars) and lower(p_title) ~ '(budget|expense|spending)' then 'budget'
    when 'body' = any (p_pillars) and lower(p_title) ~ 'sleep' then 'sleep'
    when 'body' = any (p_pillars) and lower(p_unit) ~ '(workout|session|run|training|gym|swim|ride)' then 'workout'
    when lower(p_unit) ~ '^books?$' then 'book'
    when lower(p_title) ~ '(serve|volunteer|help |mentor|donat)' or lower(p_description) ~ '(volunteer|serve others|serving|mentor)' then 'service'
    when lower(p_title) ~ '(gratitude|grateful|reflect|journal|pray|meditat)' then 'gratitude'
    else null
  end;
$$;

-- One-time backfill for challenges created before tags existed.
update public.challenges set tag = public.suggest_challenge_tag(title, description, unit, pillars) where tag is null;

create or replace function public.challenge_defaults()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tag is null then
    new.tag := public.suggest_challenge_tag(new.title, new.description, new.unit, new.pillars);
  end if;
  -- Level locks and authorship belong to library templates only.
  if not new.is_template then
    new.min_level := 1;
    new.author_id := null;
    new.published_from := null;
  end if;
  return new;
end;
$$;
create trigger challenges_defaults before insert or update on public.challenges
  for each row execute function public.challenge_defaults();

-- The tag is part of the definition: frozen once the challenge has been started.
create or replace function public.freeze_started_challenges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.title, new.description, new.pillars, new.difficulty, new.cadence, new.mode, new.target_value,
      new.unit, new.duration_days, new.proof_type, new.verification_level, new.parent_challenge_id, new.tag)
     is distinct from
     (old.title, old.description, old.pillars, old.difficulty, old.cadence, old.mode, old.target_value,
      old.unit, old.duration_days, old.proof_type, old.verification_level, old.parent_challenge_id, old.tag)
     and exists (select 1 from public.user_challenges uc where uc.challenge_id = old.id and uc.status <> 'draft')
  then
    raise exception 'a challenge cannot be edited after it has been started' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop function public.verified_work(uuid);
create function public.verified_work(p_user uuid)
returns table (id uuid, tag text, pillars text[], duration_days integer, level text, progress numeric, target numeric)
language sql stable security definer set search_path = '' as $$
  select uc.id, c.tag, c.pillars::text[], c.duration_days::integer, v.level::text, uc.progress, c.target_value
  from public.user_challenges uc
  join public.challenges c on c.id = uc.challenge_id
  join public.verifications v on v.user_challenge_id = uc.id
  where uc.user_id = p_user and uc.status = 'completed';
$$;
revoke execute on function public.verified_work(uuid) from public, anon, authenticated;

-- Awards every badge the person has earned and does not have yet. Safe to call at any time.
create or replace function public.evaluate_badges(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  earned text[] := '{}';
  v_days integer;
  v_books numeric;
begin
  if exists (select 1 from public.verified_work(p_user)) then earned := array_append(earned, 'first_challenge'); end if;
  if public.weekly_streak(p_user) >= 4 then earned := array_append(earned, 'streak_4_weeks'); end if;
  if exists (select 1 from public.verified_work(p_user) where level = 'peer') then earned := array_append(earned, 'first_peer_verify'); end if;
  if (select count(distinct p) from public.verified_work(p_user) w, unnest(w.pillars) p) >= 6 then earned := array_append(earned, 'all_pillars'); end if;

  -- Books: a challenge counted in books contributes the books read; any other challenge proven with a
  -- book summary or quiz contributes one.
  select coalesce(sum(case when w.tag = 'book' then floor(least(w.progress, w.target)) else 1 end), 0) into v_books
  from public.verified_work(p_user) w
  where w.tag = 'book'
     or exists (select 1 from public.proofs pr where pr.user_challenge_id = w.id and pr.kind in ('book_summary', 'quiz'));
  if v_books >= 10 then earned := array_append(earned, 'ten_books'); end if;

  if exists (select 1 from public.verified_work(p_user) where tag = 'revenue') then earned := array_append(earned, 'first_revenue'); end if;
  if exists (select 1 from public.verified_work(p_user) where tag = 'budget' and duration_days >= 30) then earned := array_append(earned, 'budget_30'); end if;
  if (select coalesce(sum(l.amount), 0) from public.progress_logs l join public.verified_work(p_user) d on d.id = l.user_challenge_id
      where d.tag = 'workout') >= 20 then
    earned := array_append(earned, 'twenty_workouts');
  end if;
  if exists (select 1 from public.verified_work(p_user) where tag = 'sleep' and duration_days >= 21) then earned := array_append(earned, 'sleep_21'); end if;
  if exists (select 1 from public.verified_work(p_user) where tag = 'gratitude' and duration_days >= 30) then earned := array_append(earned, 'gratitude_30'); end if;
  if exists (select 1 from public.verified_work(p_user) where tag = 'service') then earned := array_append(earned, 'served_others'); end if;

  if exists (select 1 from public.dreams where user_id = p_user and progress >= 25) then earned := array_append(earned, 'dream_25'); end if;
  if (select count(*) from public.pillar_scores where user_id = p_user and score >= 10) >= 6 then earned := array_append(earned, 'balanced_10'); end if;

  -- Longest run of consecutive daily check-ins.
  select coalesce(max(run), 0) into v_days from (
    select count(*) as run from (
      select day, day - (row_number() over (order by day))::integer as grp from public.check_ins where user_id = p_user
    ) s group by grp
  ) r;
  if v_days >= 30 then earned := array_append(earned, 'streak_30_days'); end if;

  insert into public.user_badges (user_id, badge_id)
  select p_user, b.id from public.badges b where b.id = any (earned)
  on conflict do nothing;
end;
$$;
revoke execute on function public.evaluate_badges(uuid) from public, anon, authenticated;

-- ───────────────────────────── Profile frames ─────────────────────────────
-- Each level unlocks the frame of that level. A person wears any frame up to their level.
alter table public.profiles add column frame smallint not null default 1 references public.levels (level);
grant update (frame) on public.profiles to authenticated;

create or replace function public.enforce_frame()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.frame > new.level then
    raise exception 'that frame unlocks at level %', new.frame using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger profiles_frame before insert or update of frame on public.profiles
  for each row execute function public.enforce_frame();

create or replace view public.squad_profiles as
  select p.id, p.username, p.display_name, p.avatar_url, p.bio, p.level, p.xp, p.frame
  from public.profiles p
  where p.id = (select auth.uid()) or public.is_squad_mate(p.id);
revoke all on public.squad_profiles from anon, authenticated;
grant select on public.squad_profiles to authenticated;

-- ───────────────────────────── Library: special missions and community templates ─────────────────────────────
-- Templates are ASCEND's (author_id null) or published by a person for their squad.
drop policy "users read their own challenges and templates" on public.challenges;
create policy "users read their own challenges and templates" on public.challenges
  for select to authenticated
  using (
    creator_id = (select auth.uid())
    or (is_template and (
      author_id is null
      or author_id = (select auth.uid())
      or (public.is_squad_mate(author_id)
          and not exists (select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = author_id))
    ))
  );

create table public.template_uses (
  template_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (template_id, user_id)
);
alter table public.template_uses enable row level security;
create policy "people read uses of templates they can see" on public.template_uses
  for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.challenges c where c.id = template_id));
revoke insert, update, delete on public.template_uses from anon, authenticated;

-- Copies a library template into the person's drafts. Special missions need the level that unlocks them.
create or replace function public.use_template(p_template uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  t public.challenges%rowtype;
  v_level smallint;
  v_challenge uuid;
  v_row uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into t from public.challenges where id = p_template and is_template;
  if not found
     or (t.author_id is not null and t.author_id <> uid
         and (not public.is_squad_mate(t.author_id)
              or exists (select 1 from public.blocks b where b.blocker_id = uid and b.blocked_id = t.author_id))) then
    raise exception 'that template was not found' using errcode = 'P0001';
  end if;
  select level into v_level from public.profiles where id = uid;
  if t.min_level > v_level then
    raise exception 'this special mission unlocks at level %', t.min_level using errcode = 'P0001';
  end if;

  insert into public.challenges (creator_id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days,
                                 proof_type, verification_level, source, tag)
  values (uid, t.title, t.description, t.pillars, t.difficulty, t.cadence, t.target_value, t.unit, t.duration_days,
          t.proof_type, t.verification_level, 'template', coalesce(t.tag, 'none'))
  returning id into v_challenge;
  insert into public.user_challenges (user_id, challenge_id, status) values (uid, v_challenge, 'draft') returning id into v_row;

  if t.author_id is not null and t.author_id <> uid then
    insert into public.template_uses (template_id, user_id) values (t.id, uid) on conflict do nothing;
    if found then
      perform public.notify(t.author_id, 'squad_activity', public.display_name_of(uid) || ' is using your template',
        t.title, '/challenges?tab=library', 'template-use:' || t.id || ':' || uid);
    end if;
  end if;
  return v_row;
end;
$$;

-- Publishes one of the person's own challenges to their squad's library.
create or replace function public.publish_template(p_user_challenge_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  c public.challenges%rowtype;
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select ch.* into c from public.user_challenges uc join public.challenges ch on ch.id = uc.challenge_id
  where uc.id = p_user_challenge_id and uc.user_id = uid and ch.creator_id = uid;
  if not found then raise exception 'that challenge was not found' using errcode = 'P0001'; end if;
  if c.source = 'template' then raise exception 'this challenge came from the library, so it is already there' using errcode = 'P0001'; end if;
  if c.mode = 'duel' then raise exception 'a duel cannot be published as a template' using errcode = 'P0001'; end if;
  if exists (select 1 from public.challenges where author_id = uid and published_from = c.id) then
    raise exception 'you have already published this challenge' using errcode = 'P0001';
  end if;
  if (select count(*) from public.challenges where author_id = uid) >= 20 then
    raise exception 'you can publish up to 20 templates; remove one first' using errcode = 'P0001';
  end if;

  insert into public.challenges (creator_id, author_id, published_from, is_template, title, description, pillars, difficulty, cadence,
                                 target_value, unit, duration_days, proof_type, verification_level, source, tag)
  values (null, uid, c.id, true, c.title, c.description, c.pillars, c.difficulty, c.cadence,
          c.target_value, c.unit, c.duration_days, case when c.proof_type = 'quiz' then 'book_summary' else c.proof_type end,
          c.verification_level, 'template', coalesce(c.tag, 'none'))
  returning id into v_id;
  return v_id;
end;
$$;

-- The author takes a template down; a squad admin can remove one published by a member of their squad.
create or replace function public.unpublish_template(p_template uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.challenges
  where id = p_template and is_template and author_id is not null
    and (author_id = uid or (public.is_squad_admin() and public.is_squad_mate(author_id)));
  if not found then raise exception 'only the author or a squad admin can remove this template' using errcode = 'P0001'; end if;
end;
$$;

-- Community templates the person can see, with how many people have used each.
create or replace function public.community_templates()
returns table (id uuid, author_id uuid, published_from uuid, uses integer)
language sql stable security definer set search_path = '' as $$
  select c.id, c.author_id, c.published_from, (select count(*)::integer from public.template_uses u where u.template_id = c.id)
  from public.challenges c
  where c.is_template and c.author_id is not null
    and (c.author_id = (select auth.uid())
         or (public.is_squad_mate(c.author_id)
             and not exists (select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = c.author_id)));
$$;

-- ───────────────────────────── Duels ─────────────────────────────
-- A friendly 1v1 inside a squad: the same challenge for both, first to verify it wins.
create table public.duels (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  challenger_id uuid not null references public.profiles (id) on delete cascade,
  opponent_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  pillar public.pillar not null,
  target_value numeric(14, 2) not null check (target_value > 0),
  unit text not null check (char_length(btrim(unit)) between 1 and 40),
  duration_days integer not null check (duration_days between 3 and 90),
  difficulty smallint not null default 2 check (difficulty between 1 and 3),
  status text not null default 'pending' check (status in ('pending', 'active', 'declined', 'cancelled', 'finished')),
  challenger_uc uuid references public.user_challenges (id) on delete set null,
  opponent_uc uuid references public.user_challenges (id) on delete set null,
  start_date date,
  deadline date,
  -- null on a finished duel means a draw
  winner_id uuid references public.profiles (id) on delete set null,
  outcome text check (outcome in ('first_to_finish', 'ahead_at_deadline', 'forfeit', 'draw')),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  check (challenger_id <> opponent_id)
);
create index duels_squad_idx on public.duels (squad_id, created_at desc);
create index duels_people_idx on public.duels (challenger_id, opponent_id);
alter table public.duels enable row level security;
create policy "squad members read their squad's duels" on public.duels
  for select to authenticated using (squad_id = (select public.my_squad_id()));
revoke insert, update, delete on public.duels from anon, authenticated;
-- Targets can be money amounts: only the two people in a duel may read them (through squad_duels()).
revoke select on public.duels from anon, authenticated;
grant select (id, squad_id, challenger_id, opponent_id, title, description, pillar, duration_days, difficulty, status,
              start_date, deadline, winner_id, outcome, finished_at, created_at) on public.duels to authenticated;

alter table public.posts drop constraint posts_kind_check;
alter table public.posts add constraint posts_kind_check
  check (kind in ('update', 'challenge_completed', 'level_up', 'verification_request', 'mission_completed', 'badge', 'duel'));

create or replace function public.open_duels_of(p_user uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.duels
  where status = 'active' and (challenger_id = p_user or opponent_id = p_user);
$$;
revoke execute on function public.open_duels_of(uuid) from public, anon, authenticated;

create or replace function public.create_duel(
  p_opponent uuid, p_title text, p_description text, p_pillar public.pillar,
  p_target numeric, p_unit text, p_days integer, p_difficulty smallint
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid;
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select squad_id into v_squad from public.squad_members where user_id = uid;
  if v_squad is null then raise exception 'join a squad to start a duel' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 3 and 120 or char_length(btrim(coalesce(p_unit, ''))) not between 1 and 40
     or p_target is null or p_target <= 0 or p_days is null or p_days not between 3 and 90
     or p_difficulty is null or p_difficulty not between 1 and 3 then
    raise exception 'a duel needs a title, a target above zero, a unit, 3 to 90 days and a difficulty from 1 to 3' using errcode = 'P0001';
  end if;
  if p_opponent = uid
     or not exists (select 1 from public.squad_members where user_id = p_opponent and squad_id = v_squad)
     or exists (select 1 from public.blocks where (blocker_id = uid and blocked_id = p_opponent) or (blocker_id = p_opponent and blocked_id = uid)) then
    raise exception 'that person cannot be challenged right now' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.duels where status in ('pending', 'active')
             and ((challenger_id = uid and opponent_id = p_opponent) or (challenger_id = p_opponent and opponent_id = uid))) then
    raise exception 'you already have an open duel with this person' using errcode = 'P0001';
  end if;
  if (select count(*) from public.duels where challenger_id = uid and status = 'pending') >= 3 then
    raise exception 'you have three duel requests waiting for an answer already' using errcode = 'P0001';
  end if;
  if public.open_duels_of(uid) >= 3 then
    raise exception 'you are in three duels already; finish one first' using errcode = 'P0001';
  end if;

  insert into public.duels (squad_id, challenger_id, opponent_id, title, description, pillar, target_value, unit, duration_days, difficulty)
  values (v_squad, uid, p_opponent, btrim(p_title), btrim(coalesce(p_description, '')), p_pillar, p_target, btrim(p_unit), p_days, p_difficulty)
  returning id into v_id;
  perform public.notify(p_opponent, 'squad_activity', public.display_name_of(uid) || ' challenged you to a duel',
    btrim(p_title), '/squad?tab=duels', 'duel-request:' || v_id);
  return v_id;
end;
$$;

-- Gives one side of a duel its own running copy of the challenge.
create or replace function public.start_duel_side(d public.duels, p_user uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_challenge uuid;
  v_row uuid;
begin
  insert into public.challenges (creator_id, title, description, pillars, difficulty, cadence, mode, target_value, unit, duration_days,
                                 proof_type, verification_level, source)
  values (p_user, d.title, d.description, array[d.pillar], d.difficulty,
          (case when d.duration_days <= 7 then 'weekly' when d.duration_days <= 45 then 'monthly' else 'quarterly' end)::public.challenge_cadence,
          'duel', d.target_value, d.unit, d.duration_days, 'reflection', 'proof', 'user')
  returning id into v_challenge;
  insert into public.user_challenges (user_id, challenge_id, status, visibility, goal_link, start_date, deadline)
  values (p_user, v_challenge, 'active', 'squad', 'A friendly duel with a squad mate.', current_date, current_date + d.duration_days)
  returning id into v_row;
  return v_row;
end;
$$;
revoke execute on function public.start_duel_side(public.duels, uuid) from public, anon, authenticated;

create or replace function public.respond_duel(p_duel uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  d public.duels%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into d from public.duels where id = p_duel and opponent_id = uid and status = 'pending' for update;
  if not found then raise exception 'that duel request is no longer open' using errcode = 'P0001'; end if;

  if not p_accept then
    update public.duels set status = 'declined', finished_at = now() where id = d.id;
    perform public.notify(d.challenger_id, 'squad_activity', public.display_name_of(uid) || ' passed on your duel', d.title,
      '/squad?tab=duels', 'duel-answer:' || d.id);
    return;
  end if;

  if not exists (select 1 from public.squad_members where user_id = d.challenger_id and squad_id = d.squad_id)
     or not exists (select 1 from public.squad_members where user_id = uid and squad_id = d.squad_id) then
    update public.duels set status = 'cancelled', finished_at = now() where id = d.id;
    raise exception 'that duel request is no longer open' using errcode = 'P0001';
  end if;
  if public.open_duels_of(uid) >= 3 then raise exception 'you are in three duels already; finish one first' using errcode = 'P0001'; end if;
  if public.open_duels_of(d.challenger_id) >= 3 then
    raise exception 'the other person is in three duels already; try again when one of theirs ends' using errcode = 'P0001';
  end if;

  update public.duels
  set status = 'active', start_date = current_date, deadline = current_date + d.duration_days,
      challenger_uc = public.start_duel_side(d, d.challenger_id),
      opponent_uc = public.start_duel_side(d, d.opponent_id)
  where id = d.id;
  perform public.notify(d.challenger_id, 'squad_activity', public.display_name_of(uid) || ' accepted your duel', d.title,
    '/squad?tab=duels', 'duel-answer:' || d.id);
end;
$$;

create or replace function public.cancel_duel(p_duel uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.duels set status = 'cancelled', finished_at = now() where id = p_duel and challenger_id = uid and status = 'pending';
  if not found then raise exception 'only a request that has not been answered can be withdrawn' using errcode = 'P0001'; end if;
end;
$$;

-- Closes an active duel, tells both people and posts the result to the squad feed.
create or replace function public.finish_duel(p_duel uuid, p_winner uuid, p_outcome text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.duels%rowtype;
  v_loser uuid;
begin
  update public.duels set status = 'finished', winner_id = p_winner, outcome = p_outcome, finished_at = now()
  where id = p_duel and status = 'active' returning * into d;
  if not found then return; end if;

  if p_winner is null then
    perform public.notify(d.challenger_id, 'squad_activity', 'Your duel ended in a draw', d.title, '/squad?tab=duels', 'duel-result:' || d.id);
    perform public.notify(d.opponent_id, 'squad_activity', 'Your duel ended in a draw', d.title, '/squad?tab=duels', 'duel-result:' || d.id);
  else
    v_loser := case when p_winner = d.challenger_id then d.opponent_id else d.challenger_id end;
    perform public.notify(p_winner, 'squad_activity', 'You won your duel with ' || public.display_name_of(v_loser), d.title,
      '/squad?tab=duels', 'duel-result:' || d.id);
    perform public.notify(v_loser, 'squad_activity', public.display_name_of(p_winner) || ' won your duel', d.title,
      '/squad?tab=duels', 'duel-result:' || d.id);
  end if;
  insert into public.posts (squad_id, author_id, kind, meta)
  values (d.squad_id, coalesce(p_winner, d.challenger_id), 'duel',
    jsonb_build_object('title', d.title, 'pillar', d.pillar, 'outcome', p_outcome,
                       'other', case when coalesce(p_winner, d.challenger_id) = d.challenger_id then d.opponent_id else d.challenger_id end));
end;
$$;
revoke execute on function public.finish_duel(uuid, uuid, text) from public, anon, authenticated;

-- First to verify wins; stepping out of the challenge hands the duel to the other side.
create or replace function public.duel_after_challenge_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  d public.duels%rowtype;
begin
  if old.status = 'active' and new.status in ('completed', 'failed', 'abandoned') then
    select * into d from public.duels where status = 'active' and (challenger_uc = new.id or opponent_uc = new.id) for update;
    if found then
      if new.status = 'completed' then
        perform public.finish_duel(d.id, new.user_id, 'first_to_finish');
      else
        perform public.finish_duel(d.id, case when new.user_id = d.challenger_id then d.opponent_id else d.challenger_id end, 'forfeit');
      end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger user_challenges_duel after update of status on public.user_challenges
  for each row execute function public.duel_after_challenge_change();

create or replace function public.duel_pct(p_uc uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select least(100, floor(uc.progress / c.target_value * 100))::integer
  from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id where uc.id = p_uc;
$$;
revoke execute on function public.duel_pct(uuid) from public, anon, authenticated;

-- Past the deadline with nobody finished: whoever is further along wins; level is a draw.
-- Requests nobody answered within 14 days lapse.
create or replace function public.settle_duels(p_user uuid, p_today date default current_date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.duels%rowtype;
  a integer;
  b integer;
begin
  for d in select * from public.duels where status = 'active' and deadline < p_today and (challenger_id = p_user or opponent_id = p_user) for update loop
    a := coalesce(public.duel_pct(d.challenger_uc), 0);
    b := coalesce(public.duel_pct(d.opponent_uc), 0);
    if a = b then
      perform public.finish_duel(d.id, null, 'draw');
    else
      perform public.finish_duel(d.id, case when a > b then d.challenger_id else d.opponent_id end, 'ahead_at_deadline');
    end if;
  end loop;
  update public.duels set status = 'cancelled', finished_at = now()
  where status = 'pending' and created_at < p_today - 14 and (challenger_id = p_user or opponent_id = p_user);
end;
$$;
revoke execute on function public.settle_duels(uuid, date) from public, anon, authenticated;

-- Leaving a squad ends the person's open duels there. Their own challenges carry on.
create or replace function public.close_duels_on_leave()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.duels set status = 'cancelled', finished_at = now()
  where squad_id = old.squad_id and status in ('pending', 'active') and (challenger_id = old.user_id or opponent_id = old.user_id);
  return old;
end;
$$;
create trigger squad_members_close_duels after delete on public.squad_members
  for each row execute function public.close_duels_on_leave();

-- The squad's duels. Everyone sees who, what and each side's percentage; only the two people in a
-- duel see the target (it can be a money amount) and the link to their own challenge.
create or replace function public.squad_duels()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform public.settle_duels(uid);
  select squad_id into v_squad from public.squad_members where user_id = uid;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', d.id, 'challenger_id', d.challenger_id, 'opponent_id', d.opponent_id, 'title', d.title, 'description', d.description,
      'pillar', d.pillar, 'duration_days', d.duration_days, 'difficulty', d.difficulty, 'status', d.status,
      'start_date', d.start_date, 'deadline', d.deadline, 'winner_id', d.winner_id, 'outcome', d.outcome,
      'finished_at', d.finished_at, 'created_at', d.created_at,
      'challenger_pct', coalesce(public.duel_pct(d.challenger_uc), 0), 'opponent_pct', coalesce(public.duel_pct(d.opponent_uc), 0),
      'target_value', case when uid in (d.challenger_id, d.opponent_id) then d.target_value end,
      'unit', case when uid in (d.challenger_id, d.opponent_id) then d.unit end,
      'my_challenge', case when uid = d.challenger_id then d.challenger_uc when uid = d.opponent_id then d.opponent_uc end
    ) order by d.created_at desc)
    from public.duels d
    where d.squad_id = v_squad and (d.status in ('active', 'finished') or uid in (d.challenger_id, d.opponent_id))
      and d.created_at > now() - interval '180 days'
  ), '[]'::jsonb);
end;
$$;

-- Duels are settled whenever a person opens the app, and for everyone by the scheduled job.
create or replace function public.refresh_my_notifications()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform public.settle_duels(uid);
  perform public.generate_due_notifications(uid);
  return (select count(*) from public.notifications where user_id = uid and in_app and read_at is null);
end;
$$;

create or replace function public.run_scheduled_notifications()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  n integer := 0;
begin
  for r in select id from public.profiles where onboarding_completed_at is not null loop
    perform public.settle_duels(r.id);
    perform public.generate_due_notifications(r.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.run_scheduled_notifications() from public, anon, authenticated;
grant execute on function public.run_scheduled_notifications() to service_role;

-- ───────────────────────────── Reports ─────────────────────────────
-- Reports now go through report_content(), which checks the target and keeps a copy of what was reported.
alter table public.reports_moderation
  add column excerpt text check (char_length(excerpt) <= 300),
  add column target_user_id uuid references public.profiles (id) on delete set null,
  add column resolution text check (resolution in ('removed', 'dismissed'));
alter table public.reports_moderation drop constraint reports_moderation_target_type_check;
alter table public.reports_moderation add constraint reports_moderation_target_type_check
  check (target_type in ('post', 'comment', 'message', 'member', 'template'));
create unique index reports_one_open_per_target on public.reports_moderation (reporter_id, target_type, target_id) where status = 'open';
drop policy "members report within their squad" on public.reports_moderation;
drop policy "admins resolve reports" on public.reports_moderation;
revoke insert, update, delete on public.reports_moderation from anon, authenticated;

create or replace function public.report_content(p_type text, p_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid;
  v_author uuid;
  v_excerpt text;
  v_id uuid;
  m record;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select squad_id into v_squad from public.squad_members where user_id = uid;
  if v_squad is null then raise exception 'join a squad first' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    raise exception 'say briefly what is wrong (5 to 500 characters)' using errcode = 'P0001';
  end if;

  if p_type = 'post' then
    select author_id, left(coalesce(nullif(body, ''), meta ->> 'title', kind), 300) into v_author, v_excerpt
    from public.posts where id = p_id and squad_id = v_squad;
  elsif p_type = 'comment' then
    select c.author_id, left(c.body, 300) into v_author, v_excerpt
    from public.comments c join public.posts p on p.id = c.post_id where c.id = p_id and p.squad_id = v_squad;
  elsif p_type = 'message' then
    select author_id, left(body, 300) into v_author, v_excerpt from public.messages where id = p_id and squad_id = v_squad;
  elsif p_type = 'member' then
    select user_id, public.display_name_of(user_id) into v_author, v_excerpt
    from public.squad_members where user_id = p_id and squad_id = v_squad;
  elsif p_type = 'template' then
    select author_id, left(title, 300) into v_author, v_excerpt
    from public.challenges where id = p_id and is_template and author_id is not null
      and exists (select 1 from public.squad_members where user_id = author_id and squad_id = v_squad);
  else
    raise exception 'that cannot be reported' using errcode = 'P0001';
  end if;
  if v_excerpt is null then raise exception 'that was not found; it may already have been removed' using errcode = 'P0001'; end if;
  if v_author = uid then raise exception 'you cannot report your own content; delete it instead' using errcode = 'P0001'; end if;
  if exists (select 1 from public.reports_moderation where reporter_id = uid and target_type = p_type and target_id = p_id and status = 'open') then
    raise exception 'you have already reported this; your squad admins can see it' using errcode = 'P0001';
  end if;

  insert into public.reports_moderation (squad_id, reporter_id, target_type, target_id, reason, excerpt, target_user_id)
  values (v_squad, uid, p_type, p_id, btrim(p_reason), v_excerpt, v_author)
  returning id into v_id;

  for m in select user_id from public.squad_members where squad_id = v_squad and role = 'admin' and user_id <> uid loop
    perform public.notify(m.user_id, 'squad_activity', 'Something was reported in your squad',
      'A ' || p_type || ' was reported. Review it under Members.', '/squad?tab=members', 'report:' || v_id);
  end loop;
  return v_id;
end;
$$;

-- An admin closes a report, optionally removing the reported post, comment, message or template.
-- Removing a member stays a separate, deliberate action.
create or replace function public.resolve_report(p_report uuid, p_remove boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r public.reports_moderation%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into r from public.reports_moderation
  where id = p_report and status = 'open' and squad_id = public.my_squad_id() for update;
  if not found or not public.is_squad_admin() then
    raise exception 'only a squad admin can resolve reports' using errcode = 'P0001';
  end if;
  if r.target_user_id = uid and p_remove is not true then
    raise exception 'this report is about your own content; another admin has to dismiss it, or you can remove the content' using errcode = 'P0001';
  end if;

  if p_remove then
    if r.target_type = 'post' then delete from public.posts where id = r.target_id and squad_id = r.squad_id;
    elsif r.target_type = 'comment' then
      delete from public.comments c using public.posts p where c.id = r.target_id and p.id = c.post_id and p.squad_id = r.squad_id;
    elsif r.target_type = 'message' then delete from public.messages where id = r.target_id and squad_id = r.squad_id;
    elsif r.target_type = 'template' then delete from public.challenges where id = r.target_id and is_template and author_id is not null;
    else raise exception 'use Remove in the member list to remove a member' using errcode = 'P0001';
    end if;
  end if;
  -- Every open report about the same thing is closed together.
  update public.reports_moderation
  set status = 'resolved', resolved_at = now(), resolution = case when p_remove then 'removed' else 'dismissed' end
  where squad_id = r.squad_id and target_type = r.target_type and target_id = r.target_id and status = 'open';
end;
$$;

-- ───────────────────────────── Recall quiz (works without the AI provider) ─────────────────────────────
-- Five open questions answered from memory. ASCEND checks that each answer is real writing,
-- not whether it is correct, and says so on the proof.
create or replace function public.submit_recall_quiz(p_user_challenge_id uuid, p_book text, p_answers text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_questions constant text[] := array[
    'What is the book’s central idea, in your own words?',
    'Which chapter, story or example stayed with you most, and why?',
    'Name one idea in the book you disagree with or doubt, and say why.',
    'What is one thing you will do differently because of this book?',
    'Who would you recommend it to, and what would you tell them first?'
  ];
  v_body text;
  v_id uuid;
  i integer;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.user_challenges where id = p_user_challenge_id and user_id = uid and status = 'active') then
    raise exception 'quizzes can only be taken on a running challenge' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_challenges where id = p_user_challenge_id and verification_requested_at is not null) then
    raise exception 'this challenge is with your squad for verification and cannot be changed right now' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_book, ''))) not between 2 and 200 then raise exception 'enter the book’s title' using errcode = 'P0001'; end if;
  if cardinality(p_answers) is distinct from 5 then raise exception 'answer all five questions' using errcode = 'P0001'; end if;
  for i in 1..5 loop
    if char_length(btrim(coalesce(p_answers[i], ''))) < 60 then
      raise exception 'answer % needs at least 60 characters', i using errcode = 'P0001';
    end if;
    if char_length(p_answers[i]) > 800 then raise exception 'keep each answer under 800 characters' using errcode = 'P0001'; end if;
    if array_length(regexp_split_to_array(btrim(p_answers[i]), '\s+'), 1) < 10 then
      raise exception 'answer % needs at least ten words', i using errcode = 'P0001';
    end if;
  end loop;
  if (select count(distinct lower(btrim(a))) from unnest(p_answers) a) < 5 then
    raise exception 'each answer has to be different' using errcode = 'P0001';
  end if;
  if (select count(*) from public.proofs where user_challenge_id = p_user_challenge_id and kind = 'quiz' and created_at > now() - interval '1 day') >= 3 then
    raise exception 'you can submit three quizzes a day on a challenge; try again tomorrow' using errcode = 'P0001';
  end if;

  v_body := format('Recall quiz on “%s”, answered from memory on %s. This quiz was built in (ASCEND AI was unavailable): ASCEND checked that every answer was written out, not whether it is correct.',
                   btrim(p_book), to_char(now(), 'YYYY-MM-DD'));
  for i in 1..5 loop
    v_body := v_body || E'\n\n' || i || '. ' || v_questions[i] || E'\n' || btrim(p_answers[i]);
  end loop;
  insert into public.proofs (user_challenge_id, user_id, kind, body, lessons)
  values (p_user_challenge_id, uid, 'quiz', v_body,
          array[left(btrim(p_answers[1]), 300), left(btrim(p_answers[2]), 300), left(btrim(p_answers[4]), 300)])
  returning id into v_id;
  return v_id;
end;
$$;

-- ───────────────────────────── Function privileges ─────────────────────────────
revoke execute on function
  public.use_template(uuid), public.publish_template(uuid), public.unpublish_template(uuid), public.community_templates(),
  public.create_duel(uuid, text, text, public.pillar, numeric, text, integer, smallint), public.respond_duel(uuid, boolean),
  public.cancel_duel(uuid), public.squad_duels(), public.report_content(text, uuid, text), public.resolve_report(uuid, boolean),
  public.submit_recall_quiz(uuid, text, text[]), public.refresh_my_notifications()
from public, anon;
grant execute on function
  public.use_template(uuid), public.publish_template(uuid), public.unpublish_template(uuid), public.community_templates(),
  public.create_duel(uuid, text, text, public.pillar, numeric, text, integer, smallint), public.respond_duel(uuid, boolean),
  public.cancel_duel(uuid), public.squad_duels(), public.report_content(text, uuid, text), public.resolve_report(uuid, boolean),
  public.submit_recall_quiz(uuid, text, text[]), public.refresh_my_notifications()
to authenticated;

-- ───────────────────────────── Catch up ─────────────────────────────
-- Re-check badges under the new rules. Badges already earned are never taken away.
do $$
declare
  r record;
begin
  for r in select id from public.profiles loop
    perform public.evaluate_badges(r.id);
  end loop;
end;
$$;
