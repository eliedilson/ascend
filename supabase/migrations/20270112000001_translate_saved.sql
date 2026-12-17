-- ASCEND: translating a member's own saved text.
-- Run after 20270111000001_premium.sql.
--
-- A member whose plan was written while the site was in another language can ask ASCEND AI
-- to translate it into the language they use now. They see every change first and choose
-- what to keep; only then does the app call apply_saved_translations().
--
--   * It runs as the member, never with more rights: every row is still checked by the
--     row-level security that was already there, so only their own rows can change.
--   * Only wording changes: a challenge's title, description and unit, why it matters, a
--     dream's and a milestone's title and description, and the mission and goals on the
--     profile. Status, progress, XP, dates, verification and privacy are never written.
--   * A challenge that came from the library is left alone: it is shown in the member's
--     language already. A duel or a group challenge is left alone too: other people
--     accepted its wording.
--   * A started challenge stays frozen for everything else. Its wording may change through
--     this function only.
--   * translation_runs counts how often a member asked, so one account cannot run the AI
--     without end. It is separate from the daily allowance for ASCEND AI.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270112000001_translate_saved.sql', 'Translating your saved text', 'public.translation_runs')
on conflict (file) do nothing;

-- ───────────────────────────── How often a member asked ─────────────────────────────
create table if not exists public.translation_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists translation_runs_user_idx on public.translation_runs (user_id, created_at desc);
alter table public.translation_runs enable row level security;
drop policy if exists "users read their own translation runs" on public.translation_runs;
create policy "users read their own translation runs" on public.translation_runs
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "users record their own translation runs" on public.translation_runs;
create policy "users record their own translation runs" on public.translation_runs
  for insert to authenticated with check (user_id = (select auth.uid()));
revoke all on public.translation_runs from anon, authenticated;
grant select, insert on public.translation_runs to authenticated;

-- ───────────────────────────── A started challenge: wording only ─────────────────────────────
create or replace function public.freeze_started_challenges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A translation changes the wording and nothing else. What the challenge counts toward
  -- stays as it was too: new words must not make it count for a badge it did not count for.
  if coalesce(current_setting('ascend.translating', true), '') = 'on'
     and (new.pillars, new.difficulty, new.cadence, new.mode, new.target_value,
          new.duration_days, new.proof_type, new.verification_level, new.parent_challenge_id)
         is not distinct from
         (old.pillars, old.difficulty, old.cadence, old.mode, old.target_value,
          old.duration_days, old.proof_type, old.verification_level, old.parent_challenge_id)
  then
    new.tag := old.tag;
    return new;
  end if;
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

-- ───────────────────────────── Saving the translations a member chose ─────────────────────────────
-- p_items: [{ "kind": "challenge" | "plan" | "dream" | "milestone" | "profile", "id": uuid, "field": text, "text": text }]
-- Returns how many texts were saved. A row that is not the member's is not found, so it is skipped.
create or replace function public.apply_saved_translations(p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  item jsonb;
  v_kind text;
  v_field text;
  v_id uuid;
  v_text text;
  n integer;
  saved integer := 0;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 400 then
    raise exception 'that list of translations is not valid' using errcode = 'P0001';
  end if;

  perform set_config('ascend.translating', 'on', true);
  for item in select value from jsonb_array_elements(p_items) loop
    v_kind := item ->> 'kind';
    v_field := item ->> 'field';
    v_id := (item ->> 'id')::uuid;
    v_text := btrim(coalesce(item ->> 'text', ''));
    if v_text = '' or v_id is null then continue; end if;
    n := 0;

    if v_kind = 'challenge' and v_field in ('title', 'description', 'unit') then
      update public.challenges
      set title = case when v_field = 'title' then v_text else title end,
          description = case when v_field = 'description' then v_text else description end,
          unit = case when v_field = 'unit' then v_text else unit end
      where id = v_id and creator_id = uid and not is_template and source <> 'template' and mode = 'individual';
      get diagnostics n = row_count;
    elsif v_kind = 'plan' and v_field = 'goal_link' then
      -- Why an open challenge matters. A duel's line is ASCEND's own and is shown translated already.
      update public.user_challenges uc
      set goal_link = v_text
      where uc.id = v_id and uc.user_id = uid and uc.status in ('draft', 'active')
        and exists (select 1 from public.challenges c where c.id = uc.challenge_id and c.creator_id = uid and c.mode <> 'duel');
      get diagnostics n = row_count;
    elsif v_kind = 'dream' and v_field in ('title', 'description') then
      update public.dreams
      set title = case when v_field = 'title' then v_text else title end,
          description = case when v_field = 'description' then v_text else description end
      where id = v_id and user_id = uid;
      get diagnostics n = row_count;
    elsif v_kind = 'milestone' and v_field in ('title', 'description') then
      update public.dream_milestones
      set title = case when v_field = 'title' then v_text else title end,
          description = case when v_field = 'description' then v_text else description end
      where id = v_id and user_id = uid;
      get diagnostics n = row_count;
    elsif v_kind = 'profile' and v_field in ('mission_statement', 'short_term_goals', 'long_term_goals') then
      update public.profiles
      set mission_statement = case when v_field = 'mission_statement' then v_text else mission_statement end,
          short_term_goals = case when v_field = 'short_term_goals' then v_text else short_term_goals end,
          long_term_goals = case when v_field = 'long_term_goals' then v_text else long_term_goals end
      where id = uid and v_id = uid;
      get diagnostics n = row_count;
    else
      raise exception 'that text cannot be translated here' using errcode = 'P0001';
    end if;
    saved := saved + n;
  end loop;
  perform set_config('ascend.translating', 'off', true);
  return saved;
end;
$$;
revoke execute on function public.apply_saved_translations(jsonb) from public, anon;
grant execute on function public.apply_saved_translations(jsonb) to authenticated;
