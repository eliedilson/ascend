-- ASCEND: inviting someone to your squad, inside the app.
-- Run after 20270112000001_translate_saved.sql.
--
-- A member finds a person (by name, or among the people they follow and who follow them),
-- writes a short reason, and the person decides: join, not now, or decline.
--
--   * The invited person is in control. They choose who may invite them (anyone, only
--     people they follow, no one) and may quietly stop one person from inviting them again.
--     Whatever the reason an invite cannot be sent, the sender reads the same sentence.
--   * Declining is silent. The sender is never told; on their side the invite is "closed",
--     the same as one that ran out after 30 days. Nothing reminds anyone of anything.
--   * A squad holds at most 5 open invites. A person who declined cannot be invited to that
--     squad again for 60 days.
--   * Joining follows the rules of joining by link: one squad per person, 15 people at most.
--   * Before answering, the invited person sees a summary of the squad: its name, who is in
--     it (name, photo, level), and how active it was this week. Counts and mission titles
--     only; never private challenges, never amounts.
--   * Nobody earns XP, a badge or anything else for inviting or for accepting.
--
-- The tables are closed to the app: everything is read and written through the functions
-- below, because what a sender may know about an invite is less than what the row holds.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270113000001_team_invites.sql', 'Squad invites', 'public.squad_invites')
on conflict (file) do nothing;

-- ───────────────────────────── Settings ─────────────────────────────
-- Who in a squad may invite: every member, or only its admins.
alter table public.squads
  add column if not exists invite_policy text not null default 'members' check (invite_policy in ('members', 'admins'));
-- Who may invite this person to a squad.
alter table public.profiles
  add column if not exists invites_from text not null default 'anyone' check (invites_from in ('anyone', 'following', 'no_one'));

-- ───────────────────────────── Invites ─────────────────────────────
create table if not exists public.squad_invites (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads (id) on delete cascade,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  invitee_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 10 and 200),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'cancelled', 'expired')),
  -- "Not now": the invite stays open and is shown more quietly.
  later_at timestamptz,
  responded_at timestamptz,
  -- When the newcomer has seen the welcome on the squad page.
  welcomed_at timestamptz,
  created_at timestamptz not null default now(),
  check (inviter_id <> invitee_id)
);
-- One open invite per person per squad.
create unique index if not exists squad_invites_open_idx on public.squad_invites (squad_id, invitee_id) where status = 'open';
create index if not exists squad_invites_invitee_idx on public.squad_invites (invitee_id, created_at desc);
create index if not exists squad_invites_inviter_idx on public.squad_invites (inviter_id, created_at desc);
alter table public.squad_invites enable row level security;
revoke all on public.squad_invites from anon, authenticated;

-- "Don't invite me again": user_id no longer receives invites from muted_id. Only user_id knows.
create table if not exists public.squad_invite_mutes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  muted_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, muted_id),
  check (user_id <> muted_id)
);
alter table public.squad_invite_mutes enable row level security;
revoke all on public.squad_invite_mutes from anon, authenticated;

-- The squad feed gets one line when someone joins through an invite.
alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check
  check (kind in ('update', 'challenge_completed', 'level_up', 'verification_request', 'mission_completed', 'badge', 'duel', 'joined'));

-- ───────────────────────────── Invites that are over ─────────────────────────────
-- Closes, without telling anyone, the open invites that can no longer be answered: older
-- than 30 days, sent by someone who has left that squad, or to someone who is in it by now.
-- Called by every function below for the squad and the person it is about.
create or replace function public.close_stale_squad_invites(p_squad uuid, p_user uuid)
returns void language sql security definer set search_path = '' as $$
  update public.squad_invites i set status = 'expired'
  where i.status = 'open' and (i.squad_id = p_squad or i.invitee_id = p_user or i.inviter_id = p_user)
    and (i.created_at <= now() - interval '30 days'
         or not exists (select 1 from public.squad_members m where m.user_id = i.inviter_id and m.squad_id = i.squad_id)
         or exists (select 1 from public.squad_members m where m.user_id = i.invitee_id and m.squad_id = i.squad_id));
$$;
revoke execute on function public.close_stale_squad_invites(uuid, uuid) from public, anon, authenticated;

-- ───────────────────────────── Finding someone ─────────────────────────────
-- With no text: the people the caller follows and who follow them. With text (two characters
-- or more): members whose username or name starts with it, eight at most. Only members who
-- are in the community, and only what their public profile shows. Nothing here says whether
-- a person accepts invites.
create or replace function public.squad_invite_candidates(p_query text default '')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid;
  q text := lower(btrim(coalesce(p_query, '')));
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select squad_id into v_squad from public.squad_members where user_id = uid;
  if v_squad is null then return '[]'::jsonb; end if;
  if left(q, 1) = '@' then q := substr(q, 2); end if;
  if q <> '' and char_length(q) not between 2 and 40 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
    select p.id, p.username, p.display_name, p.avatar_url, p.frame, p.level,
           exists (select 1 from public.follows f where f.follower_id = uid and f.followed_id = p.id) as following,
           exists (select 1 from public.follows f where f.follower_id = p.id and f.followed_id = uid) as follows_me,
           exists (select 1 from public.squad_members m where m.user_id = p.id and m.squad_id = v_squad) as in_squad,
           exists (select 1 from public.squad_invites i where i.squad_id = v_squad and i.invitee_id = p.id
                   and i.status = 'open' and i.created_at > now() - interval '30 days') as invited
    from public.profiles p
    where p.id <> uid and public.is_public_member(p.id) and public.can_see_member(p.id)
      and case when q = ''
            then exists (select 1 from public.follows f where (f.follower_id = uid and f.followed_id = p.id) or (f.follower_id = p.id and f.followed_id = uid))
            else left(p.username, char_length(q)) = q or left(lower(coalesce(p.display_name, '')), char_length(q)) = q end
    order by (p.username = q) desc, p.username
    limit case when q = '' then 30 else 8 end) x), '[]'::jsonb);
end;
$$;

-- ───────────────────────────── Sending ─────────────────────────────
create or replace function public.send_squad_invite(p_user uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid;
  v_role text;
  v_policy text;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_from text;
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  select squad_id, role into v_squad, v_role from public.squad_members where user_id = uid;
  if v_squad is null then raise exception 'join a squad first' using errcode = 'P0001'; end if;
  select invite_policy into v_policy from public.squads where id = v_squad for update;
  if v_policy = 'admins' and v_role <> 'admin' then
    raise exception 'only admins can invite to this squad' using errcode = 'P0001';
  end if;
  if char_length(v_reason) not between 10 and 200 then
    raise exception 'write a reason of 10 to 200 characters' using errcode = 'P0001';
  end if;
  if p_user is null or p_user = uid then raise exception 'choose someone else to invite' using errcode = 'P0001'; end if;
  if exists (select 1 from public.squad_members where user_id = p_user and squad_id = v_squad) then
    raise exception 'that person is already in your squad' using errcode = 'P0001';
  end if;
  perform public.close_stale_squad_invites(v_squad, p_user);
  if exists (select 1 from public.squad_invites where squad_id = v_squad and invitee_id = p_user and status = 'open') then
    raise exception 'that person already has an open invite to your squad' using errcode = 'P0001';
  end if;
  if (select count(*) from public.squad_members where squad_id = v_squad) >= 15 then
    raise exception 'this squad is full' using errcode = 'P0001';
  end if;
  if (select count(*) from public.squad_invites where squad_id = v_squad and status = 'open') >= 5 then
    raise exception 'your squad has 5 open invites; wait for an answer or cancel one' using errcode = 'P0001';
  end if;

  -- Every reason that is the invited person's own business reads the same to the sender.
  select invites_from into v_from from public.profiles where id = p_user;
  if v_from is null
     or not public.is_public_member(p_user) or not public.can_see_member(p_user)
     or v_from = 'no_one'
     or (v_from = 'following' and not exists (select 1 from public.follows f where f.follower_id = p_user and f.followed_id = uid))
     or exists (select 1 from public.squad_invite_mutes m where m.user_id = p_user and m.muted_id = uid)
     or exists (select 1 from public.squad_invites i where i.squad_id = v_squad and i.invitee_id = p_user
                and i.status = 'declined' and i.responded_at > now() - interval '60 days')
  then
    raise exception 'this person isn’t taking invites right now' using errcode = 'P0001';
  end if;

  insert into public.squad_invites (squad_id, inviter_id, invitee_id, reason)
  values (v_squad, uid, p_user, v_reason) returning id into v_id;

  -- One notification, and never a second one for the same squad within 60 days: an invite
  -- that is cancelled and sent again arrives quietly in the person's list.
  if not exists (select 1 from public.squad_invites i where i.squad_id = v_squad and i.invitee_id = p_user
                 and i.id <> v_id and i.created_at > now() - interval '60 days') then
    perform public.notify(p_user, 'squad_activity', public.display_name_of(uid) || ' invited you to their squad',
      'Read what they wrote and answer whenever you like.', '/squad/invites/' || v_id, 'squad-invite:' || v_id);
  end if;
  return v_id;
end;
$$;

-- The sender, or an admin of the squad, takes an open invite back.
create or replace function public.cancel_squad_invite(p_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  i public.squad_invites%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  perform public.close_stale_squad_invites(public.my_squad_id(), uid);
  select * into i from public.squad_invites where id = p_invite and status = 'open'
    and squad_id = public.my_squad_id() and (inviter_id = uid or public.is_squad_admin()) for update;
  if not found then raise exception 'this invite is no longer open' using errcode = 'P0001'; end if;
  update public.squad_invites set status = 'cancelled', responded_at = now() where id = i.id;
  -- The notification about it would lead nowhere now.
  delete from public.notifications where user_id = i.invitee_id and dedupe_key = 'squad-invite:' || i.id;
end;
$$;

create or replace function public.set_squad_invite_policy(p_policy text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  if not public.is_squad_admin() then raise exception 'only a squad admin can do this' using errcode = 'P0001'; end if;
  if p_policy is null or p_policy not in ('members', 'admins') then raise exception 'choose every member or only admins' using errcode = 'P0001'; end if;
  update public.squads set invite_policy = p_policy where id = public.my_squad_id();
end;
$$;

-- ───────────────────────────── What a member sees of invites ─────────────────────────────
-- received: the open invites to the caller. sent: the caller's own invites from their current
-- squad, where one that was declined and one that ran out are both just "closed".
-- team: for an admin, the open invites other members of the squad sent.
create or replace function public.my_squad_invites()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_squad uuid;
  v_role text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select squad_id, role into v_squad, v_role from public.squad_members where user_id = uid;
  perform public.close_stale_squad_invites(v_squad, uid);
  return jsonb_build_object(
    'squad', (select jsonb_build_object(
        'id', s.id, 'name', s.name, 'policy', s.invite_policy, 'is_admin', v_role = 'admin',
        'can_invite', s.invite_policy = 'members' or v_role = 'admin',
        'open', (select count(*) from public.squad_invites i where i.squad_id = s.id and i.status = 'open'),
        'max_open', 5,
        'members', (select count(*) from public.squad_members m where m.squad_id = s.id))
      from public.squads s where s.id = v_squad),
    'received', coalesce((select jsonb_agg(to_jsonb(x)) from (
        select i.id, s.name as squad_name, public.display_name_of(i.inviter_id) as inviter_name,
               p.avatar_url as inviter_avatar, p.frame as inviter_frame, p.level as inviter_level,
               i.reason, i.created_at, i.later_at is not null as later
        from public.squad_invites i
        join public.squads s on s.id = i.squad_id
        join public.profiles p on p.id = i.inviter_id
        where i.invitee_id = uid and i.status = 'open'
          and not exists (select 1 from public.blocks b where b.blocker_id = uid and b.blocked_id = i.inviter_id)
        order by i.later_at is not null, i.created_at desc) x), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(to_jsonb(x)) from (
        select i.id, public.display_name_of(i.invitee_id) as name, p.username, p.avatar_url, p.frame, i.created_at,
               case i.status when 'open' then 'open' when 'accepted' then 'joined' else 'closed' end as state
        from public.squad_invites i join public.profiles p on p.id = i.invitee_id
        where i.inviter_id = uid and i.squad_id = v_squad and i.status <> 'cancelled'
          and i.created_at > now() - interval '90 days'
        order by i.created_at desc limit 20) x), '[]'::jsonb),
    'team', case when v_role = 'admin' then coalesce((select jsonb_agg(to_jsonb(x)) from (
        select i.id, public.display_name_of(i.inviter_id) as inviter_name, public.display_name_of(i.invitee_id) as name, i.created_at
        from public.squad_invites i
        where i.squad_id = v_squad and i.status = 'open' and i.inviter_id <> uid
        order by i.created_at desc) x), '[]'::jsonb) else '[]'::jsonb end);
end;
$$;

-- One invite, for the person it was sent to, with a summary of the squad. Anyone else gets
-- nothing. An invite that is over says only that.
create or replace function public.squad_invite_detail(p_invite uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  i public.squad_invites%rowtype;
  v_mine uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform public.close_stale_squad_invites(null, uid);
  select * into i from public.squad_invites where id = p_invite and invitee_id = uid;
  if not found then return null; end if;
  if i.status <> 'open' then return jsonb_build_object('state', 'closed'); end if;
  select squad_id into v_mine from public.squad_members where user_id = uid;
  return (
    with members as (select m.user_id, m.joined_at from public.squad_members m where m.squad_id = i.squad_id)
    select jsonb_build_object(
      'state', 'open', 'id', i.id, 'reason', i.reason, 'created_at', i.created_at, 'later', i.later_at is not null,
      'inviter', (select jsonb_build_object('id', p.id, 'name', coalesce(nullif(btrim(p.display_name), ''), p.username), 'username', p.username,
                         'avatar_url', p.avatar_url, 'frame', p.frame, 'level', p.level,
                         'is_public', public.is_public_member(p.id) and public.can_see_member(p.id))
                  from public.profiles p where p.id = i.inviter_id),
      'my_squad', (select s.name from public.squads s where s.id = v_mine),
      'squad', jsonb_build_object(
        'name', s.name, 'description', s.description,
        'member_count', (select count(*) from members), 'max_members', 15,
        'full', (select count(*) from members) >= 15,
        'members', coalesce((select jsonb_agg(jsonb_build_object(
              'name', coalesce(nullif(btrim(p.display_name), ''), p.username), 'avatar_url', p.avatar_url, 'frame', p.frame, 'level', p.level)
              order by m.joined_at)
            from members m join public.profiles p on p.id = m.user_id), '[]'::jsonb),
        -- This week, as counts. A mission in the money pillar is counted but not named.
        'check_ins_week', (select count(*) from public.check_ins c where c.user_id in (select user_id from members) and c.day > current_date - 7),
        'verified_week', (select count(*) from public.verifications v where v.user_id in (select user_id from members) and v.verified_at > now() - interval '7 days'),
        'shared_active', (select count(*) from public.user_challenges uc where uc.user_id in (select user_id from members) and uc.status = 'active' and uc.visibility <> 'private'),
        'missions_active', (select count(*) from public.squad_missions sm where sm.squad_id = i.squad_id and sm.status = 'active'),
        'missions', coalesce((select jsonb_agg(x.title) from (
              select sm.title from public.squad_missions sm
              where sm.squad_id = i.squad_id and sm.status = 'active' and sm.pillar <> 'wealth'
              order by sm.created_at desc limit 3) x), '[]'::jsonb)))
    from public.squads s where s.id = i.squad_id);
end;
$$;

-- ───────────────────────────── Answering ─────────────────────────────
-- p_answer: 'join', 'later' or 'decline'. With 'decline', p_mute also stops this person from
-- inviting the caller again. Nobody is told about 'later' or 'decline'.
create or replace function public.respond_squad_invite(p_invite uuid, p_answer text, p_mute boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  i public.squad_invites%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  if p_answer is null or p_answer not in ('join', 'later', 'decline') then raise exception 'choose join, not now or decline' using errcode = 'P0001'; end if;
  perform public.close_stale_squad_invites(null, uid);
  select * into i from public.squad_invites where id = p_invite and invitee_id = uid and status = 'open' for update;
  if not found then raise exception 'this invite is no longer open' using errcode = 'P0001'; end if;

  if p_answer = 'later' then
    update public.squad_invites set later_at = now() where id = i.id;
    return null;
  end if;

  if p_answer = 'decline' then
    update public.squad_invites set status = 'declined', responded_at = now() where id = i.id;
    if coalesce(p_mute, false) then
      insert into public.squad_invite_mutes (user_id, muted_id) values (uid, i.inviter_id) on conflict do nothing;
    end if;
    return null;
  end if;

  -- Joining: the same rules as joining with the squad's link.
  if exists (select 1 from public.squad_members where user_id = uid) then
    raise exception 'you are already in a squad' using errcode = 'P0001';
  end if;
  perform 1 from public.squads where id = i.squad_id for update;
  if (select count(*) from public.squad_members where squad_id = i.squad_id) >= 15 then
    raise exception 'this squad is full' using errcode = 'P0001';
  end if;
  insert into public.squad_members (squad_id, user_id) values (i.squad_id, uid);
  update public.squad_invites set status = 'accepted', responded_at = now() where id = i.id;
  insert into public.posts (squad_id, author_id, kind) values (i.squad_id, uid, 'joined');
  perform public.notify(i.inviter_id, 'squad_activity', public.display_name_of(uid) || ' joined your squad',
    'They accepted your invite.', '/squad?tab=members', 'squad-invite-joined:' || i.id);
  return i.squad_id;
end;
$$;

-- ───────────────────────────── The invited person's settings ─────────────────────────────
create or replace function public.my_invite_settings()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'from', (select invites_from from public.profiles where id = (select auth.uid())),
    'muted', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(nullif(btrim(p.display_name), ''), p.username), 'username', p.username)
                                        order by m.created_at desc)
                       from public.squad_invite_mutes m join public.profiles p on p.id = m.muted_id
                       where m.user_id = (select auth.uid())), '[]'::jsonb));
$$;

create or replace function public.set_invites_from(p_from text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  if p_from is null or p_from not in ('anyone', 'following', 'no_one') then
    raise exception 'choose anyone, people you follow or no one' using errcode = 'P0001';
  end if;
  update public.profiles set invites_from = p_from where id = uid;
end;
$$;

-- Lets someone the caller had stopped invite them again.
create or replace function public.allow_invites_from(p_user uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.squad_invite_mutes where user_id = (select auth.uid()) and muted_id = p_user;
$$;

-- ───────────────────────────── The welcome after joining ─────────────────────────────
-- For someone who joined their squad through an invite in the last 14 days and has not seen
-- the welcome yet: who invited them, and their own running private challenges, one of which
-- they may choose to share with the squad. Otherwise null.
create or replace function public.squad_welcome()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'invite_id', i.id, 'squad_name', s.name, 'inviter_name', public.display_name_of(i.inviter_id),
    'challenges', coalesce((select jsonb_agg(jsonb_build_object('id', uc.id, 'title', c.title) order by uc.created_at desc)
                            from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
                            where uc.user_id = i.invitee_id and uc.status = 'active' and uc.visibility = 'private'), '[]'::jsonb))
  from public.squad_invites i join public.squads s on s.id = i.squad_id
  where i.invitee_id = (select auth.uid()) and i.status = 'accepted' and i.welcomed_at is null
    and i.responded_at > now() - interval '14 days'
    and exists (select 1 from public.squad_members m where m.user_id = i.invitee_id and m.squad_id = i.squad_id)
  order by i.responded_at desc limit 1;
$$;

-- Ends the welcome. With a challenge, that challenge becomes visible to the squad: the same
-- "My squad" setting the member can change on the challenge itself. It must be their own,
-- running and private.
create or replace function public.finish_squad_welcome(p_user_challenge uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  if not exists (select 1 from public.squad_invites where invitee_id = uid and status = 'accepted' and welcomed_at is null) then return; end if;
  if p_user_challenge is not null then
    update public.user_challenges set visibility = 'squad'
    where id = p_user_challenge and user_id = uid and status = 'active' and visibility = 'private';
    if not found then raise exception 'challenge not found' using errcode = 'P0001'; end if;
  end if;
  update public.squad_invites set welcomed_at = now() where invitee_id = uid and status = 'accepted' and welcomed_at is null;
end;
$$;

-- ───────────────────────────── Function privileges ─────────────────────────────
revoke execute on function
  public.squad_invite_candidates(text), public.send_squad_invite(uuid, text), public.cancel_squad_invite(uuid),
  public.set_squad_invite_policy(text), public.my_squad_invites(), public.squad_invite_detail(uuid),
  public.respond_squad_invite(uuid, text, boolean), public.my_invite_settings(), public.set_invites_from(text),
  public.allow_invites_from(uuid), public.squad_welcome(), public.finish_squad_welcome(uuid)
from public, anon;
grant execute on function
  public.squad_invite_candidates(text), public.send_squad_invite(uuid, text), public.cancel_squad_invite(uuid),
  public.set_squad_invite_policy(text), public.my_squad_invites(), public.squad_invite_detail(uuid),
  public.respond_squad_invite(uuid, text, boolean), public.my_invite_settings(), public.set_invites_from(text),
  public.allow_invites_from(uuid), public.squad_welcome(), public.finish_squad_welcome(uuid)
to authenticated;

notify pgrst, 'reload schema';
