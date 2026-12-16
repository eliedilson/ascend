-- ASCEND — Public community
-- "Public" means visible to every signed-in ASCEND member, never to the open internet.
-- A person is in the community only while their profile visibility is Public. They then appear
-- in the member list and leaderboard, get a public profile, and what they marked Public
-- (challenges, dreams) is shown there. Money amounts are never part of any of it.
--
-- Everything is read and written through the functions below; the tables have no client access.

-- Until now "Public" had no effect, so nobody chose it knowing what it would do.
-- Everyone starts outside the community and joins deliberately.
update public.profiles set profile_visibility = 'squad' where profile_visibility = 'public';

alter table public.profiles
  add column community_hidden_at timestamptz,
  add column community_hidden_reason text check (char_length(community_hidden_reason) <= 300);

create or replace function public.is_public_member(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = p_user and profile_visibility = 'public' and onboarding_completed_at is not null
                   and suspended_at is null and community_hidden_at is null);
$$;

-- Whether the caller may see this member in the community: public, and neither has blocked the other.
create or replace function public.can_see_member(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user = (select auth.uid())
      or (public.is_public_member(p_user)
          and not exists (select 1 from public.blocks b
                          where (b.blocker_id = (select auth.uid()) and b.blocked_id = p_user)
                             or (b.blocker_id = p_user and b.blocked_id = (select auth.uid()))));
$$;
revoke execute on function public.is_public_member(uuid), public.can_see_member(uuid) from public, anon;
grant execute on function public.is_public_member(uuid), public.can_see_member(uuid) to authenticated;

-- ───────────────────────────── Joining and leaving ─────────────────────────────
create or replace function public.join_community(p_join boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_join and exists (select 1 from public.profiles where id = uid and community_hidden_at is not null) then
    raise exception 'an ASCEND admin has removed your profile from the community' using errcode = 'P0001';
  end if;
  update public.profiles set profile_visibility = case when p_join then 'public' else 'squad' end::public.visibility
  where id = uid and onboarding_completed_at is not null;
  if not found then raise exception 'finish onboarding first' using errcode = 'P0001'; end if;
end;
$$;

-- ───────────────────────────── Feed ─────────────────────────────
create table public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('update', 'challenge_completed', 'level_up', 'badge')),
  body text not null default '' check (char_length(body) <= 500),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index community_posts_created_idx on public.community_posts (created_at desc);
create index community_posts_author_idx on public.community_posts (author_id, created_at desc);
alter table public.community_posts enable row level security;
revoke all on public.community_posts from anon, authenticated;

create table public.community_respects (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.community_respects enable row level security;
revoke all on public.community_respects from anon, authenticated;

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followed_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index follows_followed_idx on public.follows (followed_id);
alter table public.follows enable row level security;
revoke all on public.follows from anon, authenticated;

-- A verified challenge the person marked Public is shared with the community.
create or replace function public.community_on_verified()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_title text;
  v_pillars public.pillar[];
begin
  if not public.is_public_member(new.user_id) then return null; end if;
  select c.title, c.pillars into v_title, v_pillars
  from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
  where uc.id = new.user_challenge_id and uc.visibility = 'public';
  if found then
    insert into public.community_posts (author_id, kind, meta)
    values (new.user_id, 'challenge_completed',
            jsonb_build_object('title', v_title, 'pillars', to_jsonb(v_pillars), 'xp', new.xp_awarded, 'level', new.level));
  end if;
  return null;
end;
$$;
create trigger verifications_community after insert on public.verifications
  for each row execute function public.community_on_verified();

create or replace function public.community_on_level_up()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.level > old.level and public.is_public_member(new.id) then
    insert into public.community_posts (author_id, kind, meta)
    values (new.id, 'level_up', jsonb_build_object('level', new.level, 'title', (select title from public.levels where level = new.level)));
  end if;
  return null;
end;
$$;
create trigger profiles_community_level after update of level on public.profiles
  for each row execute function public.community_on_level_up();

create or replace function public.community_on_badge()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.is_public_member(new.user_id) then
    insert into public.community_posts (author_id, kind, meta)
    select new.user_id, 'badge', jsonb_build_object('badge', b.id, 'name', b.name, 'icon', b.icon)
    from public.badges b where b.id = new.badge_id;
  end if;
  return null;
end;
$$;
create trigger user_badges_community after insert on public.user_badges
  for each row execute function public.community_on_badge();

create or replace function public.community_post(p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.is_public_member(uid) then raise exception 'join the community to post in it' using errcode = 'P0001'; end if;
  if char_length(v_body) not between 3 and 500 then raise exception 'write between 3 and 500 characters' using errcode = 'P0001'; end if;
  if (select count(*) from public.community_posts where author_id = uid and kind = 'update' and created_at > now() - interval '1 day') >= 3 then
    raise exception 'you can post three updates a day in the community' using errcode = 'P0001';
  end if;
  insert into public.community_posts (author_id, kind, body) values (uid, 'update', v_body) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.delete_community_post(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.community_posts where id = p_post and author_id = uid;
  if not found then raise exception 'that post was not found' using errcode = 'P0001'; end if;
end;
$$;

create or replace function public.toggle_community_respect(p_post uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_author uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select author_id into v_author from public.community_posts where id = p_post;
  if v_author is null or not public.can_see_member(v_author) then raise exception 'that post was not found' using errcode = 'P0001'; end if;
  delete from public.community_respects where post_id = p_post and user_id = uid;
  if found then return false; end if;
  insert into public.community_respects (post_id, user_id) values (p_post, uid);
  return true;
end;
$$;

create or replace function public.community_feed(p_scope text default 'all', p_before timestamptz default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select cp.id, cp.kind, cp.body, cp.meta, cp.created_at, cp.author_id,
             p.username, p.display_name, p.avatar_url, p.frame, p.level,
             (select count(*) from public.community_respects r where r.post_id = cp.id) as respects,
             exists (select 1 from public.community_respects r where r.post_id = cp.id and r.user_id = uid) as respected,
             cp.author_id = uid as mine
      from public.community_posts cp join public.profiles p on p.id = cp.author_id
      where public.can_see_member(cp.author_id) and public.is_public_member(cp.author_id)
        and (p_before is null or cp.created_at < p_before)
        and (coalesce(p_scope, 'all') <> 'following'
             or exists (select 1 from public.follows f where f.follower_id = uid and f.followed_id = cp.author_id))
      order by cp.created_at desc limit least(greatest(coalesce(p_limit, 30), 1), 50)
    ) x), '[]'::jsonb);
end;
$$;

-- ───────────────────────────── Following ─────────────────────────────
create or replace function public.set_follow(p_user uuid, p_follow boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not p_follow then
    delete from public.follows where follower_id = uid and followed_id = p_user;
    return;
  end if;
  if p_user = uid or not public.can_see_member(p_user) then raise exception 'that member was not found' using errcode = 'P0001'; end if;
  if (select count(*) from public.follows where follower_id = uid) >= 500 then
    raise exception 'you can follow up to 500 people' using errcode = 'P0001';
  end if;
  insert into public.follows (follower_id, followed_id) values (uid, p_user) on conflict do nothing;
  if found and public.is_public_member(uid) then
    perform public.notify(p_user, 'squad_activity', public.display_name_of(uid) || ' follows you', 'They will see what you share with the community.',
      '/community/u/' || (select username from public.profiles where id = uid), 'follow:' || uid);
  end if;
end;
$$;

-- Blocking someone also ends any following between the two.
create or replace function public.unfollow_on_block()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followed_id = new.blocked_id) or (follower_id = new.blocked_id and followed_id = new.blocker_id);
  return null;
end;
$$;
create trigger blocks_unfollow after insert on public.blocks
  for each row execute function public.unfollow_on_block();

-- The people the caller has blocked, so they can be unblocked from the community page.
create or replace function public.my_blocks()
returns table (id uuid, username text, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.display_name
  from public.blocks b join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = (select auth.uid())
  order by b.created_at desc;
$$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- ───────────────────────────── Members, leaderboard, profile ─────────────────────────────
create or replace function public.community_members(p_query text default '', p_sort text default 'active', p_limit integer default 30, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  q text := lower(btrim(coalesce(p_query, '')));
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return (
    with visible as (
      select p.id, p.username, p.display_name, p.avatar_url, p.frame, p.level, p.created_at, left(coalesce(p.mission_statement, p.bio, ''), 160) as about,
             (select title from public.levels l where l.level = p.level) as level_title,
             (select count(*) from public.verifications v where v.user_id = p.id and v.verified_at > now() - interval '30 days') as verified_30d,
             exists (select 1 from public.follows f where f.follower_id = uid and f.followed_id = p.id) as following,
             p.id = uid as is_self
      from public.profiles p
      where public.is_public_member(p.id) and public.can_see_member(p.id)
        and (q = '' or p.username like '%' || q || '%' or lower(coalesce(p.display_name, '')) like '%' || q || '%')
    )
    select jsonb_build_object(
      'total', (select count(*) from visible),
      'rows', coalesce((select jsonb_agg(to_jsonb(x)) from (
        select * from visible
        order by case when p_sort = 'level' then level end desc nulls last,
                 case when p_sort = 'new' then created_at end desc nulls last,
                 verified_30d desc, level desc, created_at desc, id
        limit least(greatest(coalesce(p_limit, 30), 1), 60) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb)));
end;
$$;

-- Ranks effort: XP from verified challenges in the period. Money is never part of it.
create or replace function public.community_leaderboard(p_period text default 'week')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_since timestamptz := case coalesce(p_period, 'week') when 'month' then date_trunc('month', now()) when 'all' then '-infinity'::timestamptz else date_trunc('week', now()) end;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return (
    with scored as (
      select p.id, p.username, p.display_name, p.avatar_url, p.frame, p.level,
             coalesce((select sum(e.amount) from public.xp_events e where e.user_id = p.id and e.created_at >= v_since), 0)::bigint as xp
      from public.profiles p where public.is_public_member(p.id)
    ), ranked as (
      select s.*, rank() over (order by s.xp desc) as rank from scored s where s.xp > 0
    )
    select jsonb_build_object(
      'rows', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('is_self', r.id = uid, 'streak_weeks', public.weekly_streak(r.id)) order by r.rank, r.username)
                        from (select * from ranked where public.can_see_member(id) order by rank, username limit 50) r), '[]'::jsonb),
      'me', (select jsonb_build_object('rank', rank, 'xp', xp) from ranked where id = uid),
      'members', (select count(*) from scored)));
end;
$$;

create or replace function public.public_profile(p_username text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p public.profiles%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into p from public.profiles where username = lower(btrim(coalesce(p_username, '')));
  if not found or not public.can_see_member(p.id) or (p.id <> uid and not public.is_public_member(p.id)) then return null; end if;
  return jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url, 'frame', p.frame,
    'bio', p.bio, 'mission_statement', p.mission_statement, 'level', p.level, 'xp', p.xp, 'created_at', p.created_at,
    'level_title', (select title from public.levels where level = p.level),
    'is_self', p.id = uid, 'is_public', public.is_public_member(p.id),
    'following', exists (select 1 from public.follows f where f.follower_id = uid and f.followed_id = p.id),
    'followers', (select count(*) from public.follows f where f.followed_id = p.id),
    'streak_weeks', public.weekly_streak(p.id),
    'pillars', (select coalesce(jsonb_object_agg(pillar, score), '{}'::jsonb) from public.pillar_scores where user_id = p.id),
    'badges', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'icon', b.icon, 'description', b.description) order by ub.earned_at desc)
                        from public.user_badges ub join public.badges b on b.id = ub.badge_id where ub.user_id = p.id), '[]'::jsonb),
    -- Only what the person marked Public, and never a target or amount.
    'completed', coalesce((select jsonb_agg(to_jsonb(x)) from (
        select c.title, c.pillars::text[] as pillars, uc.completed_at, v.xp_awarded as xp
        from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
        join public.verifications v on v.user_challenge_id = uc.id
        where uc.user_id = p.id and uc.status = 'completed' and uc.visibility = 'public'
        order by uc.completed_at desc limit 12) x), '[]'::jsonb),
    'running', coalesce((select jsonb_agg(to_jsonb(x)) from (
        select c.title, c.pillars::text[] as pillars, least(100, round(uc.progress * 100 / c.target_value))::integer as pct, uc.deadline
        from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
        where uc.user_id = p.id and uc.status = 'active' and uc.visibility = 'public'
        order by uc.deadline limit 12) x), '[]'::jsonb),
    'dreams', coalesce((select jsonb_agg(to_jsonb(x)) from (
        select d.title, d.category, d.progress, d.status from public.dreams d
        where d.user_id = p.id and d.visibility = 'public' and d.status <> 'archived'
        order by d.created_at desc limit 12) x), '[]'::jsonb),
    'verified_total', (select count(*) from public.verifications where user_id = p.id));
end;
$$;

-- ───────────────────────────── Templates shared with everyone ─────────────────────────────
alter table public.challenges add column share_scope text not null default 'squad' check (share_scope in ('squad', 'public'));

create or replace function public.set_template_scope(p_template uuid, p_scope text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_scope is null or p_scope not in ('squad', 'public') then raise exception 'choose your squad or everyone' using errcode = 'P0001'; end if;
  if p_scope = 'public' and not public.is_public_member(uid) then
    raise exception 'join the community before sharing a template with everyone' using errcode = 'P0001';
  end if;
  update public.challenges set share_scope = p_scope where id = p_template and is_template and author_id = uid;
  if not found then raise exception 'that template was not found' using errcode = 'P0001'; end if;
end;
$$;

drop policy "users read their own challenges and templates" on public.challenges;
create policy "users read their own challenges and templates" on public.challenges
  for select to authenticated
  using (
    creator_id = (select auth.uid())
    or (is_template and (
      (author_id is null and retired_at is null)
      or author_id = (select auth.uid())
      or (public.is_squad_mate(author_id)
          and not exists (select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = author_id))
      or (share_scope = 'public' and public.is_public_member(author_id) and public.can_see_member(author_id))
    ))
  );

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
  select * into t from public.challenges where id = p_template and is_template and retired_at is null;
  if not found
     or (t.author_id is not null and t.author_id <> uid
         and not (public.is_squad_mate(t.author_id)
                  and not exists (select 1 from public.blocks b where b.blocker_id = uid and b.blocked_id = t.author_id))
         and not (t.share_scope = 'public' and public.is_public_member(t.author_id) and public.can_see_member(t.author_id))) then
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

drop function public.community_templates();
create function public.community_templates()
returns table (id uuid, author_id uuid, published_from uuid, uses integer, share_scope text, from_squad boolean, author_name text, author_username text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.author_id, c.published_from, (select count(*)::integer from public.template_uses u where u.template_id = c.id),
         c.share_scope,
         c.author_id = (select auth.uid()) or public.is_squad_mate(c.author_id),
         public.display_name_of(c.author_id),
         (select username from public.profiles where id = c.author_id)
  from public.challenges c
  where c.is_template and c.author_id is not null
    and (c.author_id = (select auth.uid())
         or (public.is_squad_mate(c.author_id)
             and not exists (select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = c.author_id))
         or (c.share_scope = 'public' and public.is_public_member(c.author_id) and public.can_see_member(c.author_id)));
$$;
revoke execute on function public.community_templates() from public, anon;
grant execute on function public.community_templates() to authenticated;

-- ───────────────────────────── Reports about public content ─────────────────────────────
alter table public.reports_moderation alter column squad_id drop not null;
alter table public.reports_moderation drop constraint reports_moderation_target_type_check;
alter table public.reports_moderation add constraint reports_moderation_target_type_check
  check (target_type in ('post', 'comment', 'message', 'member', 'template', 'community_post', 'profile'));

-- These go to the platform admins, not to a squad.
create or replace function public.report_public(p_type text, p_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_author uuid;
  v_excerpt text;
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    raise exception 'say briefly what is wrong (5 to 500 characters)' using errcode = 'P0001';
  end if;
  if p_type = 'community_post' then
    select author_id, left(coalesce(nullif(body, ''), meta ->> 'title', meta ->> 'name', kind), 300) into v_author, v_excerpt
    from public.community_posts where id = p_id;
  elsif p_type = 'profile' then
    select id, left(coalesce(display_name, username) || coalesce(' — ' || nullif(btrim(coalesce(mission_statement, bio, '')), ''), ''), 300) into v_author, v_excerpt
    from public.profiles where id = p_id and public.is_public_member(id);
  elsif p_type = 'template' then
    select author_id, left(title, 300) into v_author, v_excerpt
    from public.challenges where id = p_id and is_template and author_id is not null and share_scope = 'public';
  else
    raise exception 'that cannot be reported' using errcode = 'P0001';
  end if;
  if v_excerpt is null or not public.can_see_member(v_author) then raise exception 'that was not found; it may already have been removed' using errcode = 'P0001'; end if;
  if v_author = uid then raise exception 'you cannot report your own content' using errcode = 'P0001'; end if;
  if exists (select 1 from public.reports_moderation where reporter_id = uid and target_type = p_type and target_id = p_id and status = 'open') then
    raise exception 'you have already reported this; the ASCEND admins can see it' using errcode = 'P0001';
  end if;
  if (select count(*) from public.reports_moderation where reporter_id = uid and squad_id is null and created_at > now() - interval '1 day') >= 10 then
    raise exception 'you have sent many reports today; try again tomorrow' using errcode = 'P0001';
  end if;
  insert into public.reports_moderation (squad_id, reporter_id, target_type, target_id, reason, excerpt, target_user_id)
  values (null, uid, p_type, p_id, btrim(p_reason), v_excerpt, v_author)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin_reports(p_status text default 'open')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select r.id, r.target_type, r.target_id, r.reason, r.excerpt, r.status, r.resolution, r.created_at, r.resolved_at,
             coalesce(s.name, 'Community') as squad,
             public.display_name_of(r.reporter_id) as reporter,
             r.target_user_id, public.display_name_of(r.target_user_id) as target_user,
             r.squad_id is null
               or not exists (select 1 from public.squad_members m
                              where m.squad_id = r.squad_id and m.role = 'admin'
                                and m.user_id is distinct from r.target_user_id and m.user_id <> r.reporter_id) as needs_platform,
             r.created_at < now() - interval '3 days' as stale
      from public.reports_moderation r left join public.squads s on s.id = r.squad_id
      where r.status = case when p_status = 'resolved' then 'resolved' else 'open' end
      order by r.created_at desc limit 200
    ) x), '[]'::jsonb);
end;
$$;

create or replace function public.admin_resolve_report(p_report uuid, p_remove boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  r public.reports_moderation%rowtype;
begin
  select * into r from public.reports_moderation where id = p_report and status = 'open' for update;
  if not found then raise exception 'that report is already closed' using errcode = 'P0001'; end if;
  if p_remove then
    if r.target_type = 'post' then delete from public.posts where id = r.target_id;
    elsif r.target_type = 'comment' then delete from public.comments where id = r.target_id;
    elsif r.target_type = 'message' then delete from public.messages where id = r.target_id;
    elsif r.target_type = 'community_post' then delete from public.community_posts where id = r.target_id;
    elsif r.target_type = 'template' then delete from public.challenges where id = r.target_id and is_template and author_id is not null;
    elsif r.target_type = 'profile' then
      raise exception 'a profile cannot be removed from here; open the account and hide it from the community, or suspend it' using errcode = 'P0001';
    else raise exception 'a member cannot be removed from here; suspend the account from Users if that is warranted' using errcode = 'P0001';
    end if;
  end if;
  update public.reports_moderation
  set status = 'resolved', resolved_at = now(), resolution = case when p_remove then 'removed' else 'dismissed' end
  where target_type = r.target_type and target_id = r.target_id and status = 'open';
  perform public.log_admin(uid, case when p_remove then 'report_removed' else 'report_dismissed' end, 'report', r.id,
                           r.target_type || ': ' || coalesce(r.excerpt, ''));
  perform public.notify(r.reporter_id, 'squad_activity', 'Your report was reviewed',
    case when p_remove then 'ASCEND removed what you reported.' else 'ASCEND reviewed it and left it in place.' end,
    case when r.squad_id is null then '/community' else '/squad' end, 'report-closed:' || r.id);
end;
$$;

-- ───────────────────────────── Admin: hide a profile from the community ─────────────────────────────
create or replace function public.admin_set_community_hidden(p_user uuid, p_hide boolean, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if p_user = uid then raise exception 'you cannot do this to your own account' using errcode = 'P0001'; end if;
  if p_hide then
    if char_length(v_reason) not between 5 and 300 then raise exception 'give a reason of 5 to 300 characters' using errcode = 'P0001'; end if;
    update public.profiles set community_hidden_at = now(), community_hidden_reason = v_reason where id = p_user and community_hidden_at is null;
  else
    update public.profiles set community_hidden_at = null, community_hidden_reason = null where id = p_user and community_hidden_at is not null;
  end if;
  if not found then raise exception 'that account is already in that state' using errcode = 'P0001'; end if;
  perform public.log_admin(uid, case when p_hide then 'community_hide' else 'community_unhide' end, 'user', p_user, v_reason);
  if p_hide then
    perform public.notify(p_user, 'squad_activity', 'Your profile was removed from the community',
      'An ASCEND admin removed your public profile: ' || v_reason || ' Your squad and your own progress are not affected.', '/profile', 'community-hidden:' || now()::date);
  end if;
end;
$$;

create or replace function public.admin_community_state(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return (select jsonb_build_object('visibility', p.profile_visibility, 'hidden_at', p.community_hidden_at, 'hidden_reason', p.community_hidden_reason,
            'posts', (select count(*) from public.community_posts where author_id = p.id),
            'followers', (select count(*) from public.follows where followed_id = p.id))
          from public.profiles p where p.id = p_user);
end;
$$;

-- ───────────────────────────── Function privileges ─────────────────────────────
revoke execute on function
  public.join_community(boolean), public.community_post(text), public.delete_community_post(uuid), public.toggle_community_respect(uuid),
  public.community_feed(text, timestamptz, integer), public.set_follow(uuid, boolean),
  public.community_members(text, text, integer, integer), public.community_leaderboard(text), public.public_profile(text),
  public.set_template_scope(uuid, text), public.report_public(text, uuid, text),
  public.admin_set_community_hidden(uuid, boolean, text), public.admin_community_state(uuid)
from public, anon;
grant execute on function
  public.join_community(boolean), public.community_post(text), public.delete_community_post(uuid), public.toggle_community_respect(uuid),
  public.community_feed(text, timestamptz, integer), public.set_follow(uuid, boolean),
  public.community_members(text, text, integer, integer), public.community_leaderboard(text), public.public_profile(text),
  public.set_template_scope(uuid, text), public.report_public(text, uuid, text),
  public.admin_set_community_hidden(uuid, boolean, text), public.admin_community_state(uuid)
to authenticated;
revoke execute on function
  public.community_on_verified(), public.community_on_level_up(), public.community_on_badge(), public.unfollow_on_block()
from public, anon, authenticated;
