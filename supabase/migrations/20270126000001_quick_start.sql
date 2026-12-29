-- ASCEND: a first minute that asks for a name and one thing to do.
-- Run after 20270125000001_one_weekly_message.sql.
--
-- A new person can start with one challenge instead of the plan questions. This marks them
-- as started and keeps the name they gave. The plan questions stay available afterwards:
-- Mission Control offers them while there is no mission statement.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270126000001_quick_start.sql', 'Start with one challenge', 'public.profiles_not_started_idx')
on conflict (file) do update set marker = excluded.marker;

-- The reminder job looks for people who signed up and never started.
create index if not exists profiles_not_started_idx on public.profiles (created_at) where onboarding_completed_at is null;

create or replace function public.quick_start(p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 40 then
    raise exception 'write your name, between 2 and 40 characters' using errcode = 'P0001';
  end if;
  update public.profiles
  set display_name = v_name, onboarding_completed_at = coalesce(onboarding_completed_at, now())
  where id = uid;
end;
$$;
revoke execute on function public.quick_start(text) from public, anon;
grant execute on function public.quick_start(text) to authenticated;
