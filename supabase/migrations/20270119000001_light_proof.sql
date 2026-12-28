-- ASCEND: lighter proof, part one. Squad confirmation in one tap.
-- Run after 20270118000001_programmes.sql.
--
--   * A squad-verified challenge of difficulty 1 to 3 is verified by ONE squad mate.
--     Difficulty 4 and 5 still need two. The same number of "not yet" answers sends it back.
--   * A squad therefore needs one other member for the lighter challenges, two for the hard ones.
--   * pending_reviews() hands a reviewer every request waiting for them, with the proof, so the
--     answer can be given from the notification itself.
--
-- Nothing changes for who may see proof: only the owner, and squad mates while the request is open.
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270119000001_light_proof.sql', 'One-tap squad confirmation', 'public.peer_approvals_request_idx')
on conflict (file) do update set marker = excluded.marker;

-- Answers are looked up by request on every notification and feed page.
create index if not exists peer_approvals_request_idx on public.peer_approvals (user_challenge_id, reviewer_id);

-- How many squad mates must agree.
create or replace function public.peer_approvals_needed(p_difficulty integer)
returns integer language sql immutable set search_path = '' as $$
  select case when p_difficulty >= 4 then 2 else 1 end;
$$;
revoke execute on function public.peer_approvals_needed(integer) from public, anon;
grant execute on function public.peer_approvals_needed(integer) to authenticated;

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
    raise exception 'this challenge is completed when your squad confirms it' using errcode = 'P0001';
  end if;
  if c.verification_level = 'proof'
     and not exists (select 1 from public.proofs p where p.user_challenge_id = uc.id) then
    raise exception 'add proof before completing this challenge' using errcode = 'P0001';
  end if;
  return public.award_completion(uc.id);
end;
$$;

create or replace function public.request_peer_verification(p_user_challenge_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges%rowtype;
  c public.challenges%rowtype;
  v_squad uuid;
  v_needed integer;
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
  v_needed := public.peer_approvals_needed(c.difficulty);
  select squad_id into v_squad from public.squad_members where user_id = uid;
  if v_squad is null or (select count(*) from public.squad_members where squad_id = v_squad) < v_needed + 1 then
    if v_needed = 1 then
      raise exception 'squad verification needs a squad with at least one other member' using errcode = 'P0001';
    end if;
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
    'owner_name', public.display_name_of(uc.user_id),
    'requested_at', uc.verification_requested_at,
    'title', c.title,
    'description', c.description,
    'source', c.source,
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
    'needed', public.peer_approvals_needed(c.difficulty),
    'approvals', (select count(*) from public.peer_approvals a where a.user_challenge_id = uc.id and a.approved),
    'my_decision', (select a.approved from public.peer_approvals a where a.user_challenge_id = uc.id and a.reviewer_id = uid)
  );
end;
$$;

-- Every request from the caller's squad that still waits for the caller's answer, oldest first.
create or replace function public.pending_reviews()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(d order by d ->> 'requested_at'), '[]'::jsonb)
  from (
    select public.peer_review_detail(uc.id) as d
    from public.user_challenges uc
    where uc.status = 'active' and uc.verification_requested_at is not null
      and uc.user_id <> (select auth.uid())
      and uc.user_id in (
        select m.user_id from public.squad_members m
        where m.squad_id = (select squad_id from public.squad_members where user_id = (select auth.uid())))
      and not exists (select 1 from public.peer_approvals a where a.user_challenge_id = uc.id and a.reviewer_id = (select auth.uid()))
  ) x
  where d is not null;
$$;
revoke execute on function public.pending_reviews() from public, anon;
grant execute on function public.pending_reviews() to authenticated;

create or replace function public.review_peer_verification(p_user_challenge_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges%rowtype;
  c public.challenges%rowtype;
  v_yes integer;
  v_no integer;
  v_needed integer;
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
  select * into c from public.challenges where id = uc.challenge_id;
  v_needed := public.peer_approvals_needed(c.difficulty);

  insert into public.peer_approvals (user_challenge_id, reviewer_id, approved, note)
  values (uc.id, uid, p_approve, nullif(btrim(left(coalesce(p_note, ''), 500)), ''));

  select count(*) filter (where approved), count(*) filter (where not approved) into v_yes, v_no
  from public.peer_approvals where user_challenge_id = uc.id;

  if v_yes >= v_needed then
    -- The evidence must still be there at the moment of approval.
    if uc.progress < c.target_value or not exists (select 1 from public.proofs p where p.user_challenge_id = uc.id) then
      raise exception 'the progress or proof for this challenge has changed; ask them to request again' using errcode = 'P0001';
    end if;
    perform public.award_completion(uc.id);
    return jsonb_build_object('status', 'verified', 'needed', v_needed);
  elsif v_no >= v_needed then
    update public.user_challenges
    set verification_requested_at = null,
        verification_feedback = (select string_agg(a.note, E'\n' order by a.created_at)
                                 from public.peer_approvals a where a.user_challenge_id = uc.id and not a.approved)
    where id = uc.id;
    return jsonb_build_object('status', 'returned', 'needed', v_needed);
  end if;
  return jsonb_build_object('status', 'pending', 'approvals', v_yes, 'needed', v_needed);
end;
$$;
