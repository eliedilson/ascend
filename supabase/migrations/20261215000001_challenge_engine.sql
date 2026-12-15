-- ASCEND · Phase 2 · Challenge Engine
-- Progress logs, proofs, verification, XP ledger, levels with the balance rule,
-- deadline handling (extend once / fail), dependency locks, AI request log.

-- ───────────────────────────── user_challenges: deadline handling ─────────────────────────────
alter table public.user_challenges
  add column extended_at timestamptz,
  add column original_deadline date,
  add column failed_at timestamptz,
  add column failure_note text check (char_length(failure_note) <= 1000);

-- ───────────────────────────── Dependencies ─────────────────────────────
-- Chains use challenges.parent_challenge_id; this table allows further prerequisites.
create table public.challenge_dependencies (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  depends_on_challenge_id uuid not null references public.challenges (id) on delete cascade,
  primary key (challenge_id, depends_on_challenge_id),
  check (challenge_id <> depends_on_challenge_id)
);
alter table public.challenge_dependencies enable row level security;
create policy "users read dependencies of their challenges" on public.challenge_dependencies
  for select to authenticated
  using (exists (
    select 1 from public.challenges c
    where c.id = challenge_id and (c.is_template or c.creator_id = (select auth.uid()))
  ));
create policy "users add dependencies between their own challenges" on public.challenge_dependencies
  for insert to authenticated
  with check (
    exists (select 1 from public.challenges c where c.id = challenge_id and c.creator_id = (select auth.uid()))
    and exists (select 1 from public.challenges c where c.id = depends_on_challenge_id and c.creator_id = (select auth.uid()))
  );
create policy "users remove dependencies of their own challenges" on public.challenge_dependencies
  for delete to authenticated
  using (exists (select 1 from public.challenges c where c.id = challenge_id and c.creator_id = (select auth.uid())));
revoke update on public.challenge_dependencies from anon, authenticated;

-- Every prerequisite (parent or dependency) the user has not yet had verified.
create or replace function public.unmet_prerequisites(p_user_id uuid, p_challenge_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select req.id
  from (
    select c.parent_challenge_id as id from public.challenges c
    where c.id = p_challenge_id and c.parent_challenge_id is not null
    union
    select d.depends_on_challenge_id from public.challenge_dependencies d
    where d.challenge_id = p_challenge_id
  ) req
  where not exists (
    select 1 from public.user_challenges uc
    where uc.user_id = p_user_id and uc.challenge_id = req.id and uc.status = 'completed'
  );
$$;
revoke execute on function public.unmet_prerequisites(uuid, uuid) from public, anon, authenticated;

-- A challenge cannot be started until everything it depends on is verified.
create or replace function public.enforce_prerequisites()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    if exists (select 1 from public.unmet_prerequisites(new.user_id, new.challenge_id)) then
      raise exception 'this challenge is locked until the one before it is verified' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger user_challenges_prerequisites
  before insert or update of status on public.user_challenges
  for each row execute function public.enforce_prerequisites();

-- A challenge's definition is frozen once it has been started, so the target and
-- difficulty (and therefore the XP) cannot be changed after the fact.
create or replace function public.freeze_started_challenges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.title, new.description, new.pillars, new.difficulty, new.cadence, new.mode, new.target_value,
      new.unit, new.duration_days, new.proof_type, new.verification_level, new.parent_challenge_id)
     is distinct from
     (old.title, old.description, old.pillars, old.difficulty, old.cadence, old.mode, old.target_value,
      old.unit, old.duration_days, old.proof_type, old.verification_level, old.parent_challenge_id)
     and exists (select 1 from public.user_challenges uc where uc.challenge_id = old.id and uc.status <> 'draft')
  then
    raise exception 'a challenge cannot be edited after it has been started' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger challenges_freeze_started
  before update on public.challenges
  for each row execute function public.freeze_started_challenges();

-- ───────────────────────────── Progress logs ─────────────────────────────
create table public.progress_logs (
  id uuid primary key default gen_random_uuid(),
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  note text check (char_length(note) <= 500),
  logged_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index progress_logs_challenge_idx on public.progress_logs (user_challenge_id, logged_on desc);

alter table public.progress_logs enable row level security;
create policy "users read their own progress logs" on public.progress_logs
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users log progress on their own active challenges" on public.progress_logs
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and logged_on <= current_date + 1
    and exists (
      select 1 from public.user_challenges uc
      where uc.id = user_challenge_id and uc.user_id = (select auth.uid()) and uc.status = 'active'
    )
  );
create policy "users delete logs on their own active challenges" on public.progress_logs
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.user_challenges uc
      where uc.id = user_challenge_id and uc.status = 'active'
    )
  );
revoke update on public.progress_logs from anon, authenticated;

-- user_challenges.progress is always the sum of its logs; it is never written directly.
create or replace function public.sync_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.user_challenge_id, old.user_challenge_id);
begin
  update public.user_challenges uc
  set progress = coalesce((select sum(l.amount) from public.progress_logs l where l.user_challenge_id = target), 0)
  where uc.id = target;
  return null;
end;
$$;
create trigger progress_logs_sync
  after insert or delete on public.progress_logs
  for each row execute function public.sync_progress();

-- ───────────────────────────── Proofs ─────────────────────────────
create table public.proofs (
  id uuid primary key default gen_random_uuid(),
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.proof_type not null,
  body text check (char_length(body) <= 6000),
  lessons text[] check (lessons is null or cardinality(lessons) <= 5),
  link_url text check (link_url is null or (char_length(link_url) <= 500 and link_url ~* '^https?://')),
  file_path text check (char_length(file_path) <= 300),
  file_name text check (char_length(file_name) <= 200),
  created_at timestamptz not null default now(),
  -- Each kind of proof carries the evidence that kind requires.
  constraint proof_has_evidence check (
    case kind
      when 'reflection' then char_length(btrim(coalesce(body, ''))) >= 50
      when 'book_summary' then char_length(btrim(coalesce(body, ''))) >= 100 and cardinality(lessons) = 3
      when 'quiz' then char_length(btrim(coalesce(body, ''))) >= 100 and cardinality(lessons) = 3
      when 'link' then link_url is not null
      else file_path is not null
    end
  )
);
create index proofs_challenge_idx on public.proofs (user_challenge_id);

alter table public.proofs enable row level security;
create policy "users read their own proofs" on public.proofs
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users add proof to their own active challenges" on public.proofs
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (file_path is null or file_path like (select auth.uid())::text || '/%')
    and exists (
      select 1 from public.user_challenges uc
      where uc.id = user_challenge_id and uc.user_id = (select auth.uid()) and uc.status = 'active'
    )
  );
create policy "users remove proof from their own active challenges" on public.proofs
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.user_challenges uc where uc.id = user_challenge_id and uc.status = 'active')
  );
revoke update on public.proofs from anon, authenticated;

-- ───────────────────────────── Verifications & XP ledger ─────────────────────────────
create table public.verifications (
  id uuid primary key default gen_random_uuid(),
  user_challenge_id uuid not null unique references public.user_challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  level public.verification_level not null,
  base_xp integer not null,
  streak_weeks smallint not null,
  streak_bonus_pct smallint not null,
  xp_awarded integer not null,
  pillar_points smallint not null,
  verified_at timestamptz not null default now()
);
create index verifications_user_idx on public.verifications (user_id, verified_at desc);
alter table public.verifications enable row level security;
create policy "users read their own verifications" on public.verifications
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.verifications from anon, authenticated;

create table public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null,
  reason text not null,
  user_challenge_id uuid references public.user_challenges (id) on delete set null,
  created_at timestamptz not null default now()
);
create index xp_events_user_idx on public.xp_events (user_id, created_at desc);
alter table public.xp_events enable row level security;
create policy "users read their own xp events" on public.xp_events
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.xp_events from anon, authenticated;

-- ───────────────────────────── Streak ─────────────────────────────
-- Consecutive ISO weeks with at least one verified challenge, counting back from this
-- week, or from last week when this week has none yet.
create or replace function public.weekly_streak(p_user_id uuid, p_now timestamptz default now())
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  cursor_week date := date_trunc('week', p_now at time zone 'UTC')::date;
  streak integer := 0;
begin
  if not exists (
    select 1 from public.verifications v
    where v.user_id = p_user_id and date_trunc('week', v.verified_at at time zone 'UTC')::date = cursor_week
  ) then
    cursor_week := cursor_week - 7;
  end if;
  while exists (
    select 1 from public.verifications v
    where v.user_id = p_user_id and date_trunc('week', v.verified_at at time zone 'UTC')::date = cursor_week
  ) loop
    streak := streak + 1;
    cursor_week := cursor_week - 7;
  end loop;
  return streak;
end;
$$;
revoke execute on function public.weekly_streak(uuid, timestamptz) from public, anon, authenticated;

-- ───────────────────────────── Levels: the balance rule ─────────────────────────────
-- The highest level whose XP requirement AND minimum-score-in-every-pillar are both met.
-- A level, once reached, is never taken away.
create or replace function public.recompute_level(p_user_id uuid)
returns smallint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_xp integer;
  v_current smallint;
  v_lowest smallint;
  v_new smallint;
begin
  select xp, level into v_xp, v_current from public.profiles where id = p_user_id for update;
  select coalesce(min(score), 0) into v_lowest from public.pillar_scores where user_id = p_user_id;

  select coalesce(max(l.level), 1) into v_new
  from public.levels l
  where l.xp_required <= v_xp and l.min_pillar_score <= v_lowest
    -- every level below it must be satisfied too, so no gate can be skipped
    and not exists (
      select 1 from public.levels b
      where b.level < l.level and (b.xp_required > v_xp or b.min_pillar_score > v_lowest)
    );

  v_new := greatest(v_new, v_current);
  if v_new <> v_current then
    update public.profiles set level = v_new where id = p_user_id;
  end if;
  return v_new;
end;
$$;
revoke execute on function public.recompute_level(uuid) from public, anon, authenticated;

-- Pillar points per verified challenge, by difficulty.
create or replace function public.pillar_points(difficulty smallint)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select (case difficulty when 1 then 1 when 2 then 2 when 3 then 3 when 4 then 5 when 5 then 8 end)::smallint;
$$;

-- ───────────────────────────── Completing a challenge ─────────────────────────────
-- The only way a challenge becomes "completed". Checks the target and the proof,
-- then awards XP (with streak bonus) and pillar points and recomputes the level.
create or replace function public.complete_challenge(p_user_challenge_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges%rowtype;
  c public.challenges%rowtype;
  v_streak integer;
  v_bonus integer;
  v_base integer;
  v_xp integer;
  v_points smallint;
  v_old_level smallint;
  v_new_level smallint;
  v_new_xp integer;
  v_next public.levels%rowtype;
  v_blocking jsonb := '[]'::jsonb;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select * into uc from public.user_challenges where id = p_user_challenge_id and user_id = uid for update;
  if not found then
    raise exception 'challenge not found' using errcode = 'P0002';
  end if;
  if uc.status <> 'active' then
    raise exception 'only an active challenge can be completed' using errcode = 'P0001';
  end if;
  select * into c from public.challenges where id = uc.challenge_id;

  if uc.progress < c.target_value then
    raise exception 'the target has not been reached yet' using errcode = 'P0001';
  end if;
  if c.verification_level = 'peer' then
    raise exception 'peer verification is not available yet' using errcode = 'P0001';
  end if;
  if c.verification_level = 'proof'
     and not exists (select 1 from public.proofs p where p.user_challenge_id = uc.id) then
    raise exception 'add proof before completing this challenge' using errcode = 'P0001';
  end if;

  -- Streak before this completion: +10% per consecutive week, up to +50%.
  v_streak := public.weekly_streak(uid);
  v_bonus := least(50, v_streak * 10);
  -- Self-verified challenges earn half XP and half pillar points.
  v_base := case when c.verification_level = 'self' then c.xp_reward / 2 else c.xp_reward end;
  v_xp := round(v_base * (100 + v_bonus) / 100.0);
  v_points := case when c.verification_level = 'self'
    then greatest(1, public.pillar_points(c.difficulty) / 2)
    else public.pillar_points(c.difficulty) end;

  update public.user_challenges set status = 'completed', completed_at = now() where id = uc.id;

  insert into public.verifications
    (user_challenge_id, user_id, level, base_xp, streak_weeks, streak_bonus_pct, xp_awarded, pillar_points)
  values (uc.id, uid, c.verification_level, v_base, v_streak, v_bonus, v_xp, v_points);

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

  return jsonb_build_object(
    'xp_awarded', v_xp,
    'base_xp', v_base,
    'streak_weeks', v_streak,
    'streak_bonus_pct', v_bonus,
    'pillar_points', v_points,
    'pillars', to_jsonb(c.pillars),
    'new_xp', v_new_xp,
    'old_level', v_old_level,
    'new_level', v_new_level,
    'blocking_pillars', v_blocking
  );
end;
$$;
revoke execute on function public.complete_challenge(uuid) from public, anon;
grant execute on function public.complete_challenge(uuid) to authenticated;

-- ───────────────────────────── Failing and extending ─────────────────────────────
create or replace function public.fail_challenge(p_user_challenge_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  update public.user_challenges
  set status = 'failed', failed_at = now(), failure_note = nullif(btrim(left(coalesce(p_note, ''), 1000)), '')
  where id = p_user_challenge_id and user_id = uid and status = 'active';
  if not found then
    raise exception 'only an active challenge can be marked failed' using errcode = 'P0001';
  end if;
end;
$$;
revoke execute on function public.fail_challenge(uuid, text) from public, anon;
grant execute on function public.fail_challenge(uuid, text) to authenticated;

-- A deadline can be extended once, by at most the challenge's original length.
create or replace function public.extend_challenge(p_user_challenge_id uuid, p_new_deadline date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  uc public.user_challenges%rowtype;
  v_duration integer;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into uc from public.user_challenges where id = p_user_challenge_id and user_id = uid for update;
  if not found or uc.status <> 'active' then
    raise exception 'only an active challenge can be extended' using errcode = 'P0001';
  end if;
  if uc.extended_at is not null then
    raise exception 'this challenge has already been extended once' using errcode = 'P0001';
  end if;
  select duration_days into v_duration from public.challenges where id = uc.challenge_id;
  if p_new_deadline <= greatest(uc.deadline, current_date) then
    raise exception 'the new deadline must be later than the current one and in the future' using errcode = 'P0001';
  end if;
  if p_new_deadline > greatest(uc.deadline, current_date) + v_duration then
    raise exception 'an extension can add at most the original length of the challenge' using errcode = 'P0001';
  end if;
  update public.user_challenges
  set original_deadline = uc.deadline, deadline = p_new_deadline, extended_at = now()
  where id = uc.id;
end;
$$;
revoke execute on function public.extend_challenge(uuid, date) from public, anon;
grant execute on function public.extend_challenge(uuid, date) to authenticated;

-- Once a challenge is running, its dates change only through extend_challenge.
create or replace function public.protect_running_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A running challenge cannot be turned back into a draft (which would reset its dates).
  if old.status <> 'draft' and new.status = 'draft' then
    raise exception 'a started challenge cannot go back to draft' using errcode = 'P0001';
  end if;
  if old.status = 'active' and new.status = 'active'
     and (new.deadline, new.start_date) is distinct from (old.deadline, old.start_date)
     and new.extended_at is not distinct from old.extended_at then
    raise exception 'use an extension to change the deadline of a running challenge' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger user_challenges_protect_dates
  before update on public.user_challenges
  for each row execute function public.protect_running_dates();

-- ───────────────────────────── AI request log (daily cap) ─────────────────────────────
create table public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('starter_plan', 'replace', 'suggestions', 'mission', 'smaller')),
  created_at timestamptz not null default now()
);
create index ai_requests_user_idx on public.ai_requests (user_id, created_at desc);
alter table public.ai_requests enable row level security;
create policy "users read their own ai requests" on public.ai_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users record their own ai requests" on public.ai_requests
  for insert to authenticated with check (user_id = (select auth.uid()));
revoke update, delete on public.ai_requests from anon, authenticated;

-- ───────────────────────────── Storage: proofs (private) ─────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "users read their own proof files" on storage.objects
  for select to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "users upload their own proof files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "users delete their own proof files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
