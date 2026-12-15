-- ASCEND · Phase 4 · Dream Builder
-- Dreams, their roadmap, milestones at 25/50/75/100% and the challenges linked to them.
--
-- Rules enforced here:
--   * a dream's progress and "achieved" state come from its milestones, never from a direct write;
--   * a milestone with linked challenges is done only when every one of them is verified;
--   * money on a dream (cost, savings, monthly amount, the roadmap) is never visible to anyone
--     but its owner — squad mates can see at most the title, category and progress.

create table public.dreams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  category text not null default 'other'
    check (category in ('car', 'home', 'business', 'travel', 'skill', 'financial', 'project', 'other')),
  target_date date,
  visibility public.visibility not null default 'private',
  vision_image_path text check (char_length(vision_image_path) <= 300),
  -- Private money figures, in the owner's own currency.
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  estimated_cost numeric(14, 2) check (estimated_cost >= 0),
  saved_amount numeric(14, 2) not null default 0 check (saved_amount >= 0),
  monthly_saving numeric(14, 2) check (monthly_saving >= 0),
  roadmap jsonb,
  roadmap_source text check (roadmap_source in ('ai', 'library')),
  roadmap_generated_at timestamptz,
  status text not null default 'active' check (status in ('active', 'achieved', 'archived')),
  progress smallint not null default 0 check (progress between 0 and 100),
  achieved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index dreams_user_idx on public.dreams (user_id, created_at desc);
create trigger dreams_updated_at before update on public.dreams
  for each row execute function public.set_updated_at();

alter table public.dreams enable row level security;
create policy "users read their own dreams" on public.dreams
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users add their own dreams" on public.dreams
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'active' and progress = 0 and achieved_at is null and roadmap is null);
create policy "users update their own dreams" on public.dreams
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "users delete their own dreams" on public.dreams
  for delete to authenticated using (user_id = (select auth.uid()));
revoke update on public.dreams from anon, authenticated;
grant update (title, description, category, target_date, visibility, vision_image_path, currency, estimated_cost, saved_amount, monthly_saving)
  on public.dreams to authenticated;

create table public.dream_milestones (
  id uuid primary key default gen_random_uuid(),
  dream_id uuid not null references public.dreams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  percent smallint not null check (percent in (25, 50, 75, 100)),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  description text not null default '' check (char_length(description) <= 1000),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (dream_id, percent)
);
alter table public.dream_milestones enable row level security;
create policy "users read their own milestones" on public.dream_milestones
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users edit their own milestones" on public.dream_milestones
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke insert, update, delete on public.dream_milestones from anon, authenticated;
grant update (title, description) on public.dream_milestones to authenticated;

create table public.dream_milestone_challenges (
  milestone_id uuid not null references public.dream_milestones (id) on delete cascade,
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (milestone_id, user_challenge_id)
);
create index dream_milestone_challenges_uc_idx on public.dream_milestone_challenges (user_challenge_id);
alter table public.dream_milestone_challenges enable row level security;
create policy "users read their own milestone links" on public.dream_milestone_challenges
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users link their own challenges to their own milestones" on public.dream_milestone_challenges
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.dream_milestones m where m.id = milestone_id and m.user_id = (select auth.uid()))
    and exists (select 1 from public.user_challenges uc where uc.id = user_challenge_id and uc.user_id = (select auth.uid()))
  );
create policy "users unlink their own challenges" on public.dream_milestone_challenges
  for delete to authenticated using (user_id = (select auth.uid()));
revoke update on public.dream_milestone_challenges from anon, authenticated;

-- ───────────────────────────── Progress ─────────────────────────────
-- A dream's progress is the share of its milestones that are done.
create or replace function public.recompute_dream(p_dream uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_total integer;
  v_done integer;
  v_progress smallint;
begin
  select count(*), count(*) filter (where completed_at is not null) into v_total, v_done
  from public.dream_milestones where dream_id = p_dream;
  v_progress := case when v_total = 0 then 0 else round(100.0 * v_done / v_total) end;
  update public.dreams
  set progress = v_progress,
      status = case when status = 'archived' then status when v_progress = 100 then 'achieved' else 'active' end,
      achieved_at = case when v_progress = 100 then coalesce(achieved_at, now()) else null end
  where id = p_dream;
end;
$$;
revoke execute on function public.recompute_dream(uuid) from public, anon, authenticated;

-- True when the milestone has no linked challenge that is still unverified.
create or replace function public.milestone_ready(p_milestone uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.dream_milestone_challenges l
    join public.user_challenges uc on uc.id = l.user_challenge_id
    where l.milestone_id = p_milestone and uc.status in ('draft', 'active')
  );
$$;
revoke execute on function public.milestone_ready(uuid) from public, anon, authenticated;

create or replace function public.set_milestone_done(p_milestone uuid, p_done boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  m public.dream_milestones%rowtype;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into m from public.dream_milestones where id = p_milestone and user_id = uid for update;
  if not found then raise exception 'milestone not found' using errcode = 'P0001'; end if;
  if p_done and not public.milestone_ready(m.id) then
    raise exception 'finish the challenges linked to this milestone first' using errcode = 'P0001';
  end if;
  update public.dream_milestones set completed_at = case when p_done then coalesce(completed_at, now()) end where id = m.id;
  perform public.recompute_dream(m.dream_id);
end;
$$;

-- When the last linked challenge of a milestone is verified, the milestone completes itself.
create or replace function public.advance_dreams_on_completion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m record;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    for m in
      select ms.id, ms.dream_id from public.dream_milestone_challenges l
      join public.dream_milestones ms on ms.id = l.milestone_id
      where l.user_challenge_id = new.id and ms.completed_at is null
    loop
      if not exists (
        select 1 from public.dream_milestone_challenges l
        join public.user_challenges uc on uc.id = l.user_challenge_id
        where l.milestone_id = m.id and uc.status <> 'completed'
      ) then
        update public.dream_milestones set completed_at = now() where id = m.id;
        perform public.recompute_dream(m.dream_id);
      end if;
    end loop;
  end if;
  return new;
end;
$$;
create trigger user_challenges_advance_dreams after update of status on public.user_challenges
  for each row execute function public.advance_dreams_on_completion();

-- Stores a roadmap and its four milestones in one step. Milestones already reached keep
-- their state; only their wording is refreshed.
create or replace function public.apply_roadmap(p_dream uuid, p_roadmap jsonb, p_source text, p_milestones jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  item jsonb;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_source not in ('ai', 'library') then raise exception 'unknown roadmap source' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_milestones) <> 'array' or jsonb_array_length(p_milestones) <> 4 then
    raise exception 'a roadmap needs four milestones' using errcode = 'P0001';
  end if;
  update public.dreams set roadmap = p_roadmap, roadmap_source = p_source, roadmap_generated_at = now()
  where id = p_dream and user_id = uid;
  if not found then raise exception 'dream not found' using errcode = 'P0001'; end if;

  for item in select * from jsonb_array_elements(p_milestones) loop
    insert into public.dream_milestones (dream_id, user_id, percent, title, description)
    values (p_dream, uid, (item ->> 'percent')::smallint, left(btrim(item ->> 'title'), 160), left(coalesce(item ->> 'description', ''), 1000))
    on conflict (dream_id, percent) do update set title = excluded.title, description = excluded.description;
  end loop;
  perform public.recompute_dream(p_dream);
end;
$$;

create or replace function public.set_dream_archived(p_dream uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.dreams set status = case when p_archived then 'archived' else 'active' end
  where id = p_dream and user_id = (select auth.uid());
  if not found then raise exception 'dream not found' using errcode = 'P0001'; end if;
  perform public.recompute_dream(p_dream);
end;
$$;

revoke execute on function public.set_milestone_done(uuid, boolean), public.apply_roadmap(uuid, jsonb, text, jsonb), public.set_dream_archived(uuid, boolean) from public, anon;
grant execute on function public.set_milestone_done(uuid, boolean), public.apply_roadmap(uuid, jsonb, text, jsonb), public.set_dream_archived(uuid, boolean) to authenticated;

-- What squad mates may see of a shared dream: never the money or the roadmap.
create view public.squad_dreams as
  select d.id, d.user_id, d.title, d.category, d.progress, d.status
  from public.dreams d
  where d.status <> 'archived'
    and (d.user_id = (select auth.uid()) or (d.visibility in ('squad', 'public') and public.is_squad_mate(d.user_id)));
revoke all on public.squad_dreams from anon, authenticated;
grant select on public.squad_dreams to authenticated;

-- ───────────────────────────── AI request log ─────────────────────────────
alter table public.ai_requests drop constraint ai_requests_kind_check;
alter table public.ai_requests add constraint ai_requests_kind_check
  check (kind in ('starter_plan', 'replace', 'suggestions', 'mission', 'smaller', 'dream'));

-- ───────────────────────────── Vision images ─────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dreams', 'dreams', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy "users read their own vision images" on storage.objects
  for select to authenticated
  using (bucket_id = 'dreams' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "users upload their own vision images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'dreams' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "users delete their own vision images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'dreams' and (storage.foldername(name))[1] = (select auth.uid())::text);
