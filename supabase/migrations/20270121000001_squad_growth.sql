-- ASCEND: growth through squads.
-- Run after 20270120000001_voice_proof.sql.
--
--   * A squad's invite link opens a page anyone can read before they have an account: the
--     squad's name, how many are in it, how many challenges it verified this week, and who
--     sent the link. Nothing about any one member's challenges, progress, proof or money.
--   * "Do this with me": the owner of a challenge makes a link to it. The person who takes it
--     gets their own copy of the challenge and, if they have no squad, joins the owner's.
--   * Someone who arrives through a link and has no account yet gives a name and is in. The
--     onboarding questions are offered afterwards, never required.
--   * When a person who came through a link verifies their first challenge, the one who
--     invited them earns a badge. No points: nobody should invite strangers for points.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270121000001_squad_growth.sql', 'Invites from outside the app', 'public.invite_joins')
on conflict (file) do update set marker = excluded.marker;

-- ───────────────────────────── Tables ─────────────────────────────
create table if not exists public.challenge_invites (
  token text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  user_challenge_id uuid not null unique references public.user_challenges (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.challenge_invites enable row level security;
drop policy if exists "owners read their challenge invites" on public.challenge_invites;
create policy "owners read their challenge invites" on public.challenge_invites
  for select to authenticated using (created_by = (select auth.uid()));
revoke all on public.challenge_invites from public, anon, authenticated;
grant select on public.challenge_invites to authenticated;

-- Who took a challenge link, so it is taken once.
create table if not exists public.challenge_invite_uses (
  token text not null references public.challenge_invites (token) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  user_challenge_id uuid references public.user_challenges (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (token, user_id)
);
alter table public.challenge_invite_uses enable row level security;
revoke all on public.challenge_invite_uses from public, anon, authenticated;

-- Who brought whom into ASCEND. One row per person who arrived through a link.
create table if not exists public.invite_joins (
  invitee_id uuid primary key references public.profiles (id) on delete cascade,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  squad_id uuid references public.squads (id) on delete set null,
  via text not null check (via in ('squad', 'challenge')),
  created_at timestamptz not null default now(),
  thanked_at timestamptz
);
alter table public.invite_joins enable row level security;
revoke all on public.invite_joins from public, anon, authenticated;

insert into public.badges (id, name, description, icon, pillar, sort_order) values
  ('opened_the_door', 'Opened the door', 'Invited someone who went on to verify their first challenge.', 'users', 'heart', 300)
on conflict (id) do nothing;

-- ───────────────────────────── What a link shows ─────────────────────────────
-- For anyone, signed in or not. p_code is a squad's invite code; p_token a challenge link.
create or replace function public.invite_preview(p_code text default null, p_by text default null, p_token text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_squad public.squads%rowtype;
  v_inviter uuid;
  v_challenge jsonb;
  ci public.challenge_invites%rowtype;
begin
  if p_token is not null then
    select * into ci from public.challenge_invites where token = p_token;
    if not found then return null; end if;
    select jsonb_build_object('title', c.title, 'description', c.description, 'source', c.source, 'pillars', to_jsonb(c.pillars),
             'difficulty', c.difficulty, 'target_value', c.target_value, 'unit', c.unit, 'duration_days', c.duration_days)
      into v_challenge
    from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
    where uc.id = ci.user_challenge_id and uc.status in ('active', 'completed');
    if v_challenge is null then return null; end if;
    v_inviter := ci.created_by;
    select s.* into v_squad from public.squads s join public.squad_members m on m.squad_id = s.id where m.user_id = v_inviter;
  else
    select * into v_squad from public.squads where invite_code = lower(coalesce(p_code, ''));
    if not found then return null; end if;
    select p.id into v_inviter from public.profiles p join public.squad_members m on m.user_id = p.id
    where m.squad_id = v_squad.id and p.username = p_by;
  end if;

  return jsonb_build_object(
    'squad', case when v_squad.id is null then null else jsonb_build_object(
      'id', v_squad.id,
      'name', v_squad.name,
      'description', v_squad.description,
      'members', (select count(*) from public.squad_members m where m.squad_id = v_squad.id),
      'full', (select count(*) from public.squad_members m where m.squad_id = v_squad.id) >= 15,
      'verified_week', (select count(*) from public.verifications v join public.squad_members m on m.user_id = v.user_id
                        where m.squad_id = v_squad.id and v.verified_at > now() - interval '7 days')) end,
    'inviter', case when v_inviter is null then null else (
      select jsonb_build_object('id', p.id, 'name', public.display_name_of(p.id), 'avatar_url', p.avatar_url, 'level', p.level)
      from public.profiles p where p.id = v_inviter) end,
    'challenge', v_challenge
  );
end;
$$;
revoke execute on function public.invite_preview(text, text, text) from public;
grant execute on function public.invite_preview(text, text, text) to anon, authenticated;

-- ───────────────────────────── A link to a challenge ─────────────────────────────
create or replace function public.create_challenge_invite(p_user_challenge_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_token text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
                 where uc.id = p_user_challenge_id and uc.user_id = uid and uc.status = 'active' and c.mode::text <> 'duel') then
    raise exception 'only a challenge you are doing now can be shared this way' using errcode = 'P0001';
  end if;
  select token into v_token from public.challenge_invites where user_challenge_id = p_user_challenge_id;
  if v_token is null then
    insert into public.challenge_invites (user_challenge_id, created_by) values (p_user_challenge_id, uid) returning token into v_token;
  end if;
  return v_token;
end;
$$;

create or replace function public.remove_challenge_invite(p_user_challenge_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.challenge_invites where user_challenge_id = p_user_challenge_id and created_by = (select auth.uid());
$$;

-- ───────────────────────────── Taking a link ─────────────────────────────
create or replace function public.accept_invite(p_code text default null, p_by text default null, p_token text default null, p_name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  me public.profiles%rowtype;
  v_new boolean;
  v_squad uuid;
  v_inviter uuid;
  v_mine uuid;
  v_joined boolean := false;
  v_uc uuid;
  v_ch uuid;
  ci public.challenge_invites%rowtype;
  c public.challenges%rowtype;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into me from public.profiles where id = uid for update;
  v_new := me.onboarding_completed_at is null;

  if p_token is not null then
    select * into ci from public.challenge_invites where token = p_token;
    if not found then raise exception 'this invite link is not valid any more' using errcode = 'P0001'; end if;
    if ci.created_by = uid then raise exception 'this is your own invite link' using errcode = 'P0001'; end if;
    select ch.* into c from public.user_challenges uc join public.challenges ch on ch.id = uc.challenge_id
    where uc.id = ci.user_challenge_id and uc.status in ('active', 'completed');
    if not found then raise exception 'this invite link is not valid any more' using errcode = 'P0001'; end if;
    if exists (select 1 from public.challenge_invite_uses where token = p_token and user_id = uid) then
      raise exception 'you have already taken this challenge' using errcode = 'P0001';
    end if;
    v_inviter := ci.created_by;
    select squad_id into v_squad from public.squad_members where user_id = v_inviter;
  else
    select id into v_squad from public.squads where invite_code = lower(coalesce(p_code, '')) for update;
    if not found then raise exception 'this invite link is not valid any more' using errcode = 'P0001'; end if;
    select p.id into v_inviter from public.profiles p join public.squad_members m on m.user_id = p.id
    where m.squad_id = v_squad and p.username = p_by and p.id <> uid;
  end if;
  if v_inviter is not null and exists (select 1 from public.blocks b where (b.blocker_id = v_inviter and b.blocked_id = uid) or (b.blocker_id = uid and b.blocked_id = v_inviter)) then
    raise exception 'this invite link is not valid any more' using errcode = 'P0001';
  end if;

  -- Someone new gives a name and is in. The questions can wait.
  if v_new then
    if v_name is null and nullif(btrim(coalesce(me.display_name, '')), '') is null then
      raise exception 'tell your squad what to call you' using errcode = 'P0001';
    end if;
    if v_name is not null and char_length(v_name) not between 2 and 40 then
      raise exception 'write a name of 2 to 40 characters' using errcode = 'P0001';
    end if;
    update public.profiles set display_name = coalesce(v_name, display_name), onboarding_completed_at = now() where id = uid;
  end if;

  -- The squad: joined when the person has none and there is room. A squad link with no room is refused;
  -- a challenge link still gives the challenge.
  select squad_id into v_mine from public.squad_members where user_id = uid;
  if v_squad is not null and v_mine is null then
    perform 1 from public.squads where id = v_squad for update;
    if (select count(*) from public.squad_members where squad_id = v_squad) >= 15 then
      if p_token is null then raise exception 'this squad is full' using errcode = 'P0001'; end if;
    else
      insert into public.squad_members (squad_id, user_id) values (v_squad, uid);
      insert into public.posts (squad_id, author_id, kind) values (v_squad, uid, 'joined');
      v_joined := true;
      v_mine := v_squad;
    end if;
  elsif p_token is null and v_mine is distinct from v_squad then
    raise exception 'you are already in a squad' using errcode = 'P0001';
  elsif p_token is null then
    raise exception 'you are already a member of this squad' using errcode = 'P0001';
  end if;

  -- The challenge: the person's own copy, starting today.
  if p_token is not null then
    insert into public.challenges (creator_id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days, proof_type, verification_level, source, tag)
    values (uid, c.title, c.description, c.pillars, c.difficulty, c.cadence, c.target_value, c.unit, c.duration_days, c.proof_type, c.verification_level,
            case when c.source = 'template' then 'template'::public.challenge_source else 'user'::public.challenge_source end, c.tag)
    returning id into v_ch;
    insert into public.user_challenges (user_id, challenge_id, status, visibility, start_date, deadline)
    values (uid, v_ch, 'active', case when v_mine is not null then 'squad'::public.visibility else 'private'::public.visibility end, current_date, current_date + c.duration_days)
    returning id into v_uc;
    insert into public.challenge_invite_uses (token, user_id, user_challenge_id) values (p_token, uid, v_uc);
    perform public.notify(v_inviter, 'squad_activity', public.display_name_of(uid) || ' is doing a challenge with you', c.title,
      '/challenges/' || ci.user_challenge_id, 'challenge-invite:' || p_token || ':' || uid);
  end if;

  if v_joined and v_inviter is not null then
    perform public.notify(v_inviter, 'squad_activity', public.display_name_of(uid) || ' joined your squad',
      'They came through your invite link.', '/squad?tab=members', 'link-joined:' || uid);
  end if;
  if v_new and v_inviter is not null then
    insert into public.invite_joins (invitee_id, inviter_id, squad_id, via)
    values (uid, v_inviter, case when v_joined then v_squad end, case when p_token is null then 'squad' else 'challenge' end)
    on conflict (invitee_id) do nothing;
  end if;

  return jsonb_build_object('joined_squad', v_joined, 'squad_id', v_mine, 'user_challenge_id', v_uc, 'new', v_new);
end;
$$;

revoke execute on function public.create_challenge_invite(uuid), public.remove_challenge_invite(uuid), public.accept_invite(text, text, text, text) from public, anon;
grant execute on function public.create_challenge_invite(uuid), public.remove_challenge_invite(uuid), public.accept_invite(text, text, text, text) to authenticated;

-- ───────────────────────────── The thank-you ─────────────────────────────
create or replace function public.thank_inviter()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  j public.invite_joins%rowtype;
begin
  select * into j from public.invite_joins where invitee_id = new.user_id and thanked_at is null for update;
  if not found then return new; end if;
  update public.invite_joins set thanked_at = now() where invitee_id = new.user_id;
  insert into public.user_badges (user_id, badge_id) values (j.inviter_id, 'opened_the_door') on conflict do nothing;
  perform public.notify(j.inviter_id, 'achievement', public.display_name_of(new.user_id) || ' verified their first challenge',
    'You invited them. A badge is waiting in My Journey.', '/journey', 'invite-thanks:' || new.user_id);
  return new;
end;
$$;
revoke execute on function public.thank_inviter() from public, anon, authenticated;
drop trigger if exists verifications_thank_inviter on public.verifications;
create trigger verifications_thank_inviter after insert on public.verifications
  for each row execute function public.thank_inviter();
