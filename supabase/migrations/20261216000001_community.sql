-- ASCEND · Phase 3 · Community
-- Squads and invites, feed with comments and respect, chat, peer verification,
-- accountability partners, squad missions, leaderboard, reports and blocks.
--
-- Rules enforced here rather than in the app:
--   * a person belongs to at most one squad, and a squad holds at most 15 people;
--   * everything social is visible only inside the squad;
--   * membership, roles, peer approvals and XP change only through functions;
--   * peer verification needs two different squad mates and earns full XP + 10%;
--   * the leaderboard ranks effort (XP earned), never money.

-- ───────────────────────────── Squads ─────────────────────────────
create table public.squads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 40),
  description text not null default '' check (char_length(description) <= 300),
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.squad_members (
  squad_id uuid not null references public.squads (id) on delete cascade,
  -- One squad per person.
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now()
);
create index squad_members_squad_idx on public.squad_members (squad_id, joined_at);

-- Membership helpers. SECURITY DEFINER so policies can use them without recursing
-- into squad_members' own policy.
create or replace function public.my_squad_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select squad_id from public.squad_members where user_id = (select auth.uid());
$$;

create or replace function public.is_squad_mate(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.squad_members m
    where m.user_id = p_user
      and m.squad_id = (select squad_id from public.squad_members where user_id = (select auth.uid()))
  );
$$;

create or replace function public.is_squad_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.squad_members where user_id = (select auth.uid()) and role = 'admin');
$$;
revoke execute on function public.my_squad_id(), public.is_squad_mate(uuid), public.is_squad_admin() from public, anon;
grant execute on function public.my_squad_id(), public.is_squad_mate(uuid), public.is_squad_admin() to authenticated;

alter table public.squads enable row level security;
create policy "members read their squad" on public.squads
  for select to authenticated using (id = (select public.my_squad_id()));
create policy "admins edit their squad" on public.squads
  for update to authenticated
  using (id = (select public.my_squad_id()) and (select public.is_squad_admin()))
  with check (id = (select public.my_squad_id()));
revoke insert, update, delete on public.squads from anon, authenticated;
grant update (name, description) on public.squads to authenticated;

alter table public.squad_members enable row level security;
create policy "members read their squad's members" on public.squad_members
  for select to authenticated using (squad_id = (select public.my_squad_id()));
revoke insert, update, delete on public.squad_members from anon, authenticated;

-- What squad mates may see of each other: identity and earned progress, nothing private.
create view public.squad_profiles as
  select p.id, p.username, p.display_name, p.avatar_url, p.bio, p.level, p.xp
  from public.profiles p
  where p.id = (select auth.uid()) or public.is_squad_mate(p.id);
revoke all on public.squad_profiles from anon, authenticated;
grant select on public.squad_profiles to authenticated;

create or replace function public.create_squad(p_name text, p_description text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if exists (select 1 from public.squad_members where user_id = uid) then
    raise exception 'you are already in a squad' using errcode = 'P0001';
  end if;
  insert into public.squads (name, description, created_by)
  values (btrim(p_name), left(btrim(coalesce(p_description, '')), 300), uid)
  returning id into v_id;
  insert into public.squad_members (squad_id, user_id, role) values (v_id, uid, 'admin');
  return v_id;
end;
$$;

-- Lets someone holding an invite link see what they are about to join.
create or replace function public.squad_invite_preview(p_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', s.name,
    'description', s.description,
    'members', (select count(*) from public.squad_members m where m.squad_id = s.id),
    'full', (select count(*) from public.squad_members m where m.squad_id = s.id) >= 15
  )
  from public.squads s where s.invite_code = p_code;
$$;

create or replace function public.join_squad(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if exists (select 1 from public.squad_members where user_id = uid) then
    raise exception 'you are already in a squad' using errcode = 'P0001';
  end if;
  select id into v_id from public.squads where invite_code = p_code for update;
  if not found then
    raise exception 'this invite link is not valid any more' using errcode = 'P0001';
  end if;
  if (select count(*) from public.squad_members where squad_id = v_id) >= 15 then
    raise exception 'this squad is full' using errcode = 'P0001';
  end if;
  insert into public.squad_members (squad_id, user_id) values (v_id, uid);
  return v_id;
end;
$$;

-- Ends open partnerships of someone who is no longer in the squad.
create or replace function public.close_partnerships(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.accountability_pairs set status = 'ended', ended_at = now()
  where status in ('pending', 'active') and p_user in (user_a, user_b);
end;
$$;

create or replace function public.leave_squad()
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  m public.squad_members%rowtype;
begin
  select * into m from public.squad_members where user_id = uid;
  if not found then raise exception 'you are not in a squad' using errcode = 'P0001'; end if;
  perform 1 from public.squads where id = m.squad_id for update;
  delete from public.squad_members where user_id = uid;
  perform public.close_partnerships(uid);
  if not exists (select 1 from public.squad_members where squad_id = m.squad_id) then
    delete from public.squads where id = m.squad_id;
  elsif not exists (select 1 from public.squad_members where squad_id = m.squad_id and role = 'admin') then
    -- The last admin left: the longest-standing member takes over.
    update public.squad_members set role = 'admin'
    where user_id = (select user_id from public.squad_members where squad_id = m.squad_id order by joined_at limit 1);
  end if;
end;
$$;

create or replace function public.remove_member(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if not public.is_squad_admin() then raise exception 'only a squad admin can do this' using errcode = 'P0001'; end if;
  if p_user = uid then raise exception 'use leave squad to remove yourself' using errcode = 'P0001'; end if;
  delete from public.squad_members where user_id = p_user and squad_id = public.my_squad_id();
  if not found then raise exception 'that person is not in your squad' using errcode = 'P0001'; end if;
  perform public.close_partnerships(p_user);
end;
$$;

create or replace function public.set_member_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_squad uuid := public.my_squad_id();
begin
  if not public.is_squad_admin() then raise exception 'only a squad admin can do this' using errcode = 'P0001'; end if;
  if p_role not in ('admin', 'member') then raise exception 'unknown role' using errcode = 'P0001'; end if;
  if p_role = 'member' and (select count(*) from public.squad_members where squad_id = v_squad and role = 'admin' and user_id <> p_user) = 0 then
    raise exception 'a squad needs at least one admin' using errcode = 'P0001';
  end if;
  update public.squad_members set role = p_role where user_id = p_user and squad_id = v_squad;
  if not found then raise exception 'that person is not in your squad' using errcode = 'P0001'; end if;
end;
$$;

create or replace function public.rotate_invite()
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  if not public.is_squad_admin() then raise exception 'only a squad admin can do this' using errcode = 'P0001'; end if;
  update public.squads set invite_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)
  where id = public.my_squad_id() returning invite_code into v_code;
  return v_code;
end;
$$;

-- ───────────────────────────── Feed ─────────────────────────────
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  kind text not null default 'update'
    check (kind in ('update', 'challenge_completed', 'level_up', 'verification_request', 'mission_completed')),
  body text not null default '' check (char_length(body) <= 2000),
  user_challenge_id uuid references public.user_challenges (id) on delete set null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index posts_squad_idx on public.posts (squad_id, created_at desc);
alter table public.posts enable row level security;
create policy "members read their squad's posts" on public.posts
  for select to authenticated using (squad_id = (select public.my_squad_id()));
-- People write plain updates; every other kind of post is written by the system.
create policy "members post updates to their squad" on public.posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid()) and squad_id = (select public.my_squad_id())
    and kind = 'update' and char_length(btrim(body)) >= 1 and user_challenge_id is null and meta = '{}'::jsonb
  );
create policy "authors and admins delete posts" on public.posts
  for delete to authenticated
  using (squad_id = (select public.my_squad_id()) and (author_id = (select auth.uid()) or (select public.is_squad_admin())));
revoke update on public.posts from anon, authenticated;

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post_idx on public.comments (post_id, created_at);
alter table public.comments enable row level security;
create policy "members read comments in their squad" on public.comments
  for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.squad_id = (select public.my_squad_id())));
create policy "members comment in their squad" on public.comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.posts p where p.id = post_id and p.squad_id = (select public.my_squad_id()))
  );
create policy "authors and admins delete comments" on public.comments
  for delete to authenticated
  using (
    exists (select 1 from public.posts p where p.id = post_id and p.squad_id = (select public.my_squad_id()))
    and (author_id = (select auth.uid()) or (select public.is_squad_admin()))
  );
revoke update on public.comments from anon, authenticated;

create table public.reactions (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'respect' check (kind = 'respect'),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.reactions enable row level security;
create policy "members read reactions in their squad" on public.reactions
  for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.squad_id = (select public.my_squad_id())));
create policy "members give respect in their squad" on public.reactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.posts p where p.id = post_id and p.squad_id = (select public.my_squad_id()))
  );
create policy "members take back their respect" on public.reactions
  for delete to authenticated using (user_id = (select auth.uid()));
revoke update on public.reactions from anon, authenticated;

-- ───────────────────────────── Chat ─────────────────────────────
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_squad_idx on public.messages (squad_id, created_at desc);
alter table public.messages enable row level security;
create policy "members read their squad's chat" on public.messages
  for select to authenticated using (squad_id = (select public.my_squad_id()));
create policy "members write in their squad's chat" on public.messages
  for insert to authenticated
  with check (author_id = (select auth.uid()) and squad_id = (select public.my_squad_id()));
create policy "authors and admins delete messages" on public.messages
  for delete to authenticated
  using (squad_id = (select public.my_squad_id()) and (author_id = (select auth.uid()) or (select public.is_squad_admin())));
revoke update on public.messages from anon, authenticated;

-- Live chat and feed. Realtime applies the same row-level security as queries.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
    alter publication supabase_realtime add table public.posts;
  end if;
end $$;

-- ───────────────────────────── Completion, shared by all verification levels ─────────────────────────────
alter table public.verifications add column peer_bonus_pct smallint not null default 0;
alter table public.user_challenges
  add column verification_requested_at timestamptz,
  add column verification_feedback text;

-- Awards a completed challenge to its owner. Internal: callers have already checked
-- that the challenge may be completed.
create or replace function public.award_completion(p_user_challenge_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uc public.user_challenges%rowtype;
  c public.challenges%rowtype;
  uid uuid;
  v_streak integer;
  v_bonus integer;
  v_peer integer;
  v_base integer;
  v_xp integer;
  v_points smallint;
  v_old_level smallint;
  v_new_level smallint;
  v_new_xp integer;
  v_next public.levels%rowtype;
  v_blocking jsonb := '[]'::jsonb;
  v_squad uuid;
begin
  select * into uc from public.user_challenges where id = p_user_challenge_id for update;
  select * into c from public.challenges where id = uc.challenge_id;
  uid := uc.user_id;

  -- Streak before this completion: +10% per consecutive week, up to +50%.
  v_streak := public.weekly_streak(uid);
  v_bonus := least(50, v_streak * 10);
  -- Peer-verified challenges earn a further +10%.
  v_peer := case when c.verification_level = 'peer' then 10 else 0 end;
  -- Self-verified challenges earn half XP and half pillar points.
  v_base := case when c.verification_level = 'self' then c.xp_reward / 2 else c.xp_reward end;
  v_xp := round(v_base * (100 + v_bonus + v_peer) / 100.0);
  v_points := case when c.verification_level = 'self'
    then greatest(1, public.pillar_points(c.difficulty) / 2)
    else public.pillar_points(c.difficulty) end;

  update public.user_challenges
  set status = 'completed', completed_at = now(), verification_requested_at = null
  where id = uc.id;

  insert into public.verifications
    (user_challenge_id, user_id, level, base_xp, streak_weeks, streak_bonus_pct, peer_bonus_pct, xp_awarded, pillar_points)
  values (uc.id, uid, c.verification_level, v_base, v_streak, v_bonus, v_peer, v_xp, v_points);

  insert into public.xp_events (user_id, amount, reason, user_challenge_id)
  values (uid, v_xp, 'challenge_verified', uc.id);

  update public.pillar_scores
  set score = least(100, score + v_points)
  where user_id = uid and pillar = any (c.pillars);

  select level into v_old_level from public.profiles where id = uid;
  update public.profiles set xp = xp + v_xp where id = uid returning xp into v_new_xp;
  v_new_level := public.recompute_level(uid);

  -- If XP is enough for the next level but a pillar holds it back, say which.
  select * into v_next from public.levels where level = v_new_level + 1;
  if found and v_new_xp >= v_next.xp_required then
    select coalesce(jsonb_agg(ps.pillar order by ps.score), '[]'::jsonb) into v_blocking
    from public.pillar_scores ps
    where ps.user_id = uid and ps.score < v_next.min_pillar_score;
  end if;

  -- Share with the squad only what the owner made visible. Peer-verified work is
  -- already known to the squad.
  select squad_id into v_squad from public.squad_members where user_id = uid;
  if v_squad is not null and (uc.visibility <> 'private' or c.verification_level = 'peer') then
    insert into public.posts (squad_id, author_id, kind, user_challenge_id, meta)
    values (v_squad, uid, 'challenge_completed', uc.id,
      jsonb_build_object('title', c.title, 'pillars', to_jsonb(c.pillars), 'xp', v_xp, 'level', c.verification_level));
    if v_new_level > v_old_level then
      insert into public.posts (squad_id, author_id, kind, meta)
      values (v_squad, uid, 'level_up',
        jsonb_build_object('level', v_new_level, 'title', (select title from public.levels where level = v_new_level)));
    end if;
  end if;

  return jsonb_build_object(
    'xp_awarded', v_xp,
    'base_xp', v_base,
    'streak_weeks', v_streak,
    'streak_bonus_pct', v_bonus,
    'peer_bonus_pct', v_peer,
    'pillar_points', v_points,
    'pillars', to_jsonb(c.pillars),
    'new_xp', v_new_xp,
    'old_level', v_old_level,
    'new_level', v_new_level,
    'blocking_pillars', v_blocking
  );
end;
$$;
revoke execute on function public.award_completion(uuid) from public, anon, authenticated;

create or replace function public.complete_challenge(p_user_challenge_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges%rowtype;
  c public.challenges%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into uc from public.user_challenges where id = p_user_challenge_id and user_id = uid for update;
  if not found then raise exception 'challenge not found' using errcode = 'P0002'; end if;
  if uc.status <> 'active' then
    raise exception 'only an active challenge can be completed' using errcode = 'P0001';
  end if;
  select * into c from public.challenges where id = uc.challenge_id;
  if uc.progress < c.target_value then
    raise exception 'the target has not been reached yet' using errcode = 'P0001';
  end if;
  if c.verification_level = 'peer' then
    raise exception 'this challenge is completed by two squad mates approving it' using errcode = 'P0001';
  end if;
  if c.verification_level = 'proof'
     and not exists (select 1 from public.proofs p where p.user_challenge_id = uc.id) then
    raise exception 'add proof before completing this challenge' using errcode = 'P0001';
  end if;
  return public.award_completion(uc.id);
end;
$$;

-- ───────────────────────────── Peer verification ─────────────────────────────
create table public.peer_approvals (
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  approved boolean not null,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (user_challenge_id, reviewer_id)
);
alter table public.peer_approvals enable row level security;
create policy "owners and reviewers read approvals" on public.peer_approvals
  for select to authenticated
  using (
    reviewer_id = (select auth.uid())
    or exists (select 1 from public.user_challenges uc where uc.id = user_challenge_id and uc.user_id = (select auth.uid()))
  );
revoke insert, update, delete on public.peer_approvals from anon, authenticated;

create or replace function public.request_peer_verification(p_user_challenge_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges%rowtype;
  c public.challenges%rowtype;
  v_squad uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into uc from public.user_challenges where id = p_user_challenge_id and user_id = uid for update;
  if not found or uc.status <> 'active' then
    raise exception 'only an active challenge can be sent for verification' using errcode = 'P0001';
  end if;
  select * into c from public.challenges where id = uc.challenge_id;
  if c.verification_level <> 'peer' then
    raise exception 'this challenge is not peer-verified' using errcode = 'P0001';
  end if;
  if uc.verification_requested_at is not null then
    raise exception 'this challenge is already waiting for your squad' using errcode = 'P0001';
  end if;
  if uc.progress < c.target_value then
    raise exception 'the target has not been reached yet' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.proofs p where p.user_challenge_id = uc.id) then
    raise exception 'add proof before asking your squad to verify' using errcode = 'P0001';
  end if;
  select squad_id into v_squad from public.squad_members where user_id = uid;
  if v_squad is null or (select count(*) from public.squad_members where squad_id = v_squad) < 3 then
    raise exception 'peer verification needs a squad with at least two other members' using errcode = 'P0001';
  end if;

  delete from public.peer_approvals where user_challenge_id = uc.id;
  update public.user_challenges set verification_requested_at = now(), verification_feedback = null where id = uc.id;
  insert into public.posts (squad_id, author_id, kind, user_challenge_id, meta)
  values (v_squad, uid, 'verification_request', uc.id, jsonb_build_object('title', c.title, 'pillars', to_jsonb(c.pillars)));
end;
$$;

-- Everything a squad mate needs to judge a request, and nothing else.
create or replace function public.peer_review_detail(p_user_challenge_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges%rowtype;
  c public.challenges%rowtype;
begin
  select * into uc from public.user_challenges where id = p_user_challenge_id;
  if not found or uc.verification_requested_at is null or uc.status <> 'active'
     or uc.user_id = uid or not public.is_squad_mate(uc.user_id) then
    return null;
  end if;
  select * into c from public.challenges where id = uc.challenge_id;
  return jsonb_build_object(
    'id', uc.id,
    'owner_id', uc.user_id,
    'requested_at', uc.verification_requested_at,
    'title', c.title,
    'description', c.description,
    'pillars', to_jsonb(c.pillars),
    'difficulty', c.difficulty,
    'target_value', c.target_value,
    'unit', c.unit,
    'progress', uc.progress,
    'start_date', uc.start_date,
    'deadline', uc.deadline,
    'logs', (select count(*) from public.progress_logs l where l.user_challenge_id = uc.id),
    'proofs', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'body', p.body, 'lessons', to_jsonb(p.lessons),
        'link_url', p.link_url, 'file_path', p.file_path, 'file_name', p.file_name, 'created_at', p.created_at) order by p.created_at)
      from public.proofs p where p.user_challenge_id = uc.id), '[]'::jsonb),
    'approvals', (select count(*) from public.peer_approvals a where a.user_challenge_id = uc.id and a.approved),
    'my_decision', (select a.approved from public.peer_approvals a where a.user_challenge_id = uc.id and a.reviewer_id = uid)
  );
end;
$$;

create or replace function public.review_peer_verification(p_user_challenge_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges%rowtype;
  c public.challenges%rowtype;
  v_yes integer;
  v_no integer;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into uc from public.user_challenges where id = p_user_challenge_id for update;
  if not found or uc.status <> 'active' or uc.verification_requested_at is null then
    raise exception 'this challenge is not waiting for verification' using errcode = 'P0001';
  end if;
  if uc.user_id = uid then
    raise exception 'you cannot verify your own challenge' using errcode = 'P0001';
  end if;
  if not public.is_squad_mate(uc.user_id) then
    raise exception 'only squad mates can verify this challenge' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.peer_approvals where user_challenge_id = uc.id and reviewer_id = uid) then
    raise exception 'you have already reviewed this request' using errcode = 'P0001';
  end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 10 then
    raise exception 'say what is missing so they can fix it' using errcode = 'P0001';
  end if;

  insert into public.peer_approvals (user_challenge_id, reviewer_id, approved, note)
  values (uc.id, uid, p_approve, nullif(btrim(left(coalesce(p_note, ''), 500)), ''));

  select count(*) filter (where approved), count(*) filter (where not approved) into v_yes, v_no
  from public.peer_approvals where user_challenge_id = uc.id;

  if v_yes >= 2 then
    select * into c from public.challenges where id = uc.challenge_id;
    -- The evidence must still be there at the moment of approval.
    if uc.progress < c.target_value or not exists (select 1 from public.proofs p where p.user_challenge_id = uc.id) then
      raise exception 'the progress or proof for this challenge has changed; ask them to request again' using errcode = 'P0001';
    end if;
    perform public.award_completion(uc.id);
    return jsonb_build_object('status', 'verified');
  elsif v_no >= 2 then
    update public.user_challenges
    set verification_requested_at = null,
        verification_feedback = (select string_agg(a.note, E'\n' order by a.created_at)
                                 from public.peer_approvals a where a.user_challenge_id = uc.id and not a.approved)
    where id = uc.id;
    return jsonb_build_object('status', 'returned');
  end if;
  return jsonb_build_object('status', 'pending', 'approvals', v_yes);
end;
$$;

-- While a request is open the evidence is frozen.
create or replace function public.freeze_evidence_under_review()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_uc uuid;
begin
  if tg_op = 'DELETE' then v_uc := old.user_challenge_id; else v_uc := new.user_challenge_id; end if;
  if (select auth.uid()) is not null and exists (
    select 1 from public.user_challenges uc where uc.id = v_uc and uc.verification_requested_at is not null
  ) then
    raise exception 'this challenge is with your squad for verification and cannot be changed right now' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger proofs_frozen_under_review before insert or delete on public.proofs
  for each row execute function public.freeze_evidence_under_review();
create trigger logs_frozen_under_review before insert or delete on public.progress_logs
  for each row execute function public.freeze_evidence_under_review();

-- Reviewers may open the proof files of a request they are allowed to review.
create or replace function public.can_review_proof_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.proofs p
    join public.user_challenges uc on uc.id = p.user_challenge_id
    where p.file_path = p_name and uc.verification_requested_at is not null and uc.status = 'active'
      and uc.user_id <> (select auth.uid()) and public.is_squad_mate(uc.user_id)
  );
$$;
revoke execute on function public.can_review_proof_file(text) from public, anon;
grant execute on function public.can_review_proof_file(text) to authenticated;
create policy "squad mates read proof files under review" on storage.objects
  for select to authenticated
  using (bucket_id = 'proofs' and public.can_review_proof_file(name));

-- ───────────────────────────── Accountability partners ─────────────────────────────
create table public.accountability_pairs (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  requested_by uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'ended')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  check (user_a <> user_b)
);
create index accountability_pairs_a_idx on public.accountability_pairs (user_a, status);
create index accountability_pairs_b_idx on public.accountability_pairs (user_b, status);
alter table public.accountability_pairs enable row level security;
create policy "partners read their pairs" on public.accountability_pairs
  for select to authenticated using ((select auth.uid()) in (user_a, user_b));
revoke insert, update, delete on public.accountability_pairs from anon, authenticated;

create or replace function public.my_partner_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select case when user_a = (select auth.uid()) then user_b else user_a end
  from public.accountability_pairs
  where status = 'active' and (select auth.uid()) in (user_a, user_b)
  limit 1;
$$;
revoke execute on function public.my_partner_id() from public, anon;
grant execute on function public.my_partner_id() to authenticated;

create or replace function public.request_partner(p_user uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_user = uid or not public.is_squad_mate(p_user) then
    raise exception 'choose someone from your squad' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.accountability_pairs where status in ('pending', 'active') and uid in (user_a, user_b)) then
    raise exception 'you already have a partner or an open request' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.accountability_pairs where status in ('pending', 'active') and p_user in (user_a, user_b)) then
    raise exception 'they already have a partner or an open request' using errcode = 'P0001';
  end if;
  insert into public.accountability_pairs (user_a, user_b, requested_by) values (uid, p_user, uid) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.respond_partner(p_pair uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  update public.accountability_pairs
  set status = case when p_accept then 'active' else 'ended' end,
      started_at = case when p_accept then now() end,
      ended_at = case when p_accept then null else now() end
  where id = p_pair and status = 'pending' and uid in (user_a, user_b) and requested_by <> uid;
  if not found then raise exception 'that request is no longer open' using errcode = 'P0001'; end if;
end;
$$;

create or replace function public.end_partnership(p_pair uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.accountability_pairs set status = 'ended', ended_at = now()
  where id = p_pair and status in ('pending', 'active') and (select auth.uid()) in (user_a, user_b);
  if not found then raise exception 'that partnership is not open' using errcode = 'P0001'; end if;
end;
$$;

create table public.check_ins (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.check_ins enable row level security;
create policy "people read their own and their partner's check-ins" on public.check_ins
  for select to authenticated
  using (user_id = (select auth.uid()) or user_id = (select public.my_partner_id()));
revoke insert, update, delete on public.check_ins from anon, authenticated;

-- One check-in per day; checking in again the same day updates the note.
create or replace function public.check_in(p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into public.check_ins (user_id, day, note) values (uid, current_date, left(btrim(coalesce(p_note, '')), 500))
  on conflict (user_id, day) do update set note = excluded.note;
end;
$$;

-- What a partner may know about the other's deadlines: counts, never private details.
create or replace function public.partner_deadlines()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'active', count(*) filter (where uc.status = 'active'),
    'overdue', count(*) filter (where uc.status = 'active' and uc.deadline < current_date),
    'due_soon', count(*) filter (where uc.status = 'active' and uc.deadline between current_date and current_date + 3)
  )
  from public.user_challenges uc
  where uc.user_id = public.my_partner_id();
$$;

-- ───────────────────────────── Squad missions ─────────────────────────────
create table public.squad_missions (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  pillar public.pillar not null,
  target_value numeric(14, 2) not null check (target_value > 0),
  unit text not null check (char_length(btrim(unit)) between 1 and 40),
  deadline date not null,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  progress numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index squad_missions_squad_idx on public.squad_missions (squad_id, created_at desc);
alter table public.squad_missions enable row level security;
create policy "members read their squad's missions" on public.squad_missions
  for select to authenticated using (squad_id = (select public.my_squad_id()));
create policy "members start missions for their squad" on public.squad_missions
  for insert to authenticated
  with check (
    created_by = (select auth.uid()) and squad_id = (select public.my_squad_id())
    and status = 'active' and progress = 0 and completed_at is null and deadline >= current_date
  );
create policy "creators and admins cancel missions" on public.squad_missions
  for update to authenticated
  using (squad_id = (select public.my_squad_id()) and status = 'active'
         and (created_by = (select auth.uid()) or (select public.is_squad_admin())))
  with check (squad_id = (select public.my_squad_id()) and status = 'cancelled');
revoke update, delete on public.squad_missions from anon, authenticated;
grant update (status) on public.squad_missions to authenticated;

create table public.mission_contributions (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.squad_missions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index mission_contributions_mission_idx on public.mission_contributions (mission_id, created_at desc);
alter table public.mission_contributions enable row level security;
create policy "members read contributions in their squad" on public.mission_contributions
  for select to authenticated
  using (exists (select 1 from public.squad_missions m where m.id = mission_id and m.squad_id = (select public.my_squad_id())));
create policy "members contribute to active missions" on public.mission_contributions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.squad_missions m
                where m.id = mission_id and m.squad_id = (select public.my_squad_id()) and m.status = 'active')
  );
create policy "members remove their own contributions from active missions" on public.mission_contributions
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.squad_missions m where m.id = mission_id and m.status = 'active')
  );
revoke update on public.mission_contributions from anon, authenticated;

create or replace function public.sync_mission_progress()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_mission uuid := coalesce(new.mission_id, old.mission_id);
  m public.squad_missions%rowtype;
  v_total numeric(14, 2);
begin
  select * into m from public.squad_missions where id = v_mission for update;
  if not found then return coalesce(new, old); end if;
  select coalesce(sum(amount), 0) into v_total from public.mission_contributions where mission_id = v_mission;
  if m.status = 'active' and v_total >= m.target_value then
    update public.squad_missions set progress = v_total, status = 'completed', completed_at = now() where id = v_mission;
    insert into public.posts (squad_id, author_id, kind, meta)
    values (m.squad_id, null, 'mission_completed', jsonb_build_object('title', m.title, 'pillar', m.pillar));
  else
    update public.squad_missions set progress = v_total where id = v_mission;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger mission_contributions_sync after insert or delete on public.mission_contributions
  for each row execute function public.sync_mission_progress();

-- ───────────────────────────── Leaderboard ─────────────────────────────
-- Ranks effort: XP earned from verified challenges. Money is never part of it.
create or replace function public.squad_leaderboard()
returns table (user_id uuid, xp_week bigint, xp_month bigint, xp_total integer, verified_month bigint, level smallint, streak_weeks integer)
language sql stable security definer set search_path = '' as $$
  select m.user_id,
    coalesce((select sum(e.amount) from public.xp_events e where e.user_id = m.user_id and e.created_at >= date_trunc('week', now())), 0),
    coalesce((select sum(e.amount) from public.xp_events e where e.user_id = m.user_id and e.created_at >= date_trunc('month', now())), 0),
    p.xp,
    (select count(*) from public.verifications v where v.user_id = m.user_id and v.verified_at >= date_trunc('month', now())),
    p.level,
    public.weekly_streak(m.user_id)
  from public.squad_members m
  join public.profiles p on p.id = m.user_id
  where m.squad_id = public.my_squad_id();
$$;

-- ───────────────────────────── Safety: reports and blocks ─────────────────────────────
create table public.reports_moderation (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'message', 'member')),
  target_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index reports_squad_idx on public.reports_moderation (squad_id, status, created_at desc);
alter table public.reports_moderation enable row level security;
create policy "reporters and admins read reports" on public.reports_moderation
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (squad_id = (select public.my_squad_id()) and (select public.is_squad_admin())));
create policy "members report within their squad" on public.reports_moderation
  for insert to authenticated
  with check (reporter_id = (select auth.uid()) and squad_id = (select public.my_squad_id()) and status = 'open' and resolved_at is null);
create policy "admins resolve reports" on public.reports_moderation
  for update to authenticated
  using (squad_id = (select public.my_squad_id()) and (select public.is_squad_admin()))
  with check (squad_id = (select public.my_squad_id()));
revoke update, delete on public.reports_moderation from anon, authenticated;
grant update (status, resolved_at) on public.reports_moderation to authenticated;

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.blocks enable row level security;
create policy "people read their own blocks" on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy "people block others" on public.blocks
  for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy "people unblock others" on public.blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));
revoke update on public.blocks from anon, authenticated;

-- ───────────────────────────── Function privileges ─────────────────────────────
revoke execute on function
  public.create_squad(text, text), public.squad_invite_preview(text), public.join_squad(text), public.leave_squad(),
  public.remove_member(uuid), public.set_member_role(uuid, text), public.rotate_invite(),
  public.request_peer_verification(uuid), public.peer_review_detail(uuid), public.review_peer_verification(uuid, boolean, text),
  public.request_partner(uuid), public.respond_partner(uuid, boolean), public.end_partnership(uuid),
  public.check_in(text), public.partner_deadlines(), public.squad_leaderboard(), public.complete_challenge(uuid)
from public, anon;
grant execute on function
  public.create_squad(text, text), public.squad_invite_preview(text), public.join_squad(text), public.leave_squad(),
  public.remove_member(uuid), public.set_member_role(uuid, text), public.rotate_invite(),
  public.request_peer_verification(uuid), public.peer_review_detail(uuid), public.review_peer_verification(uuid, boolean, text),
  public.request_partner(uuid), public.respond_partner(uuid, boolean), public.end_partnership(uuid),
  public.check_in(text), public.partner_deadlines(), public.squad_leaderboard(), public.complete_challenge(uuid)
to authenticated;
revoke execute on function public.close_partnerships(uuid) from public, anon, authenticated;
