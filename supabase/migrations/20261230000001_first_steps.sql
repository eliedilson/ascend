-- First steps: a short checklist on Mission Control for someone's first days.
-- Every line is read from what the person has really done; nothing is ticked by hand.
-- The only thing stored is that they chose to hide the list.

insert into public.migration_files (file, label, marker) values
  ('20261230000001_first_steps.sql', 'First steps checklist', 'public.first_steps');

create table public.first_steps (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  hidden_at timestamptz not null default now()
);
alter table public.first_steps enable row level security;
revoke all on public.first_steps from anon;
revoke insert, update, delete, truncate on public.first_steps from authenticated;
create policy "first_steps: read own" on public.first_steps for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.my_first_steps()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return jsonb_build_object(
    'hidden', exists (select 1 from public.first_steps f where f.user_id = uid),
    'mission', exists (select 1 from public.profiles p where p.id = uid and btrim(coalesce(p.mission_statement, '')) <> ''),
    'challenge', exists (select 1 from public.user_challenges uc where uc.user_id = uid and uc.status <> 'draft'),
    'progress', exists (select 1 from public.progress_logs l where l.user_id = uid)
      or exists (select 1 from public.user_challenges uc where uc.user_id = uid and uc.status = 'completed'),
    'squad', exists (select 1 from public.squad_members m where m.user_id = uid),
    'dream', exists (select 1 from public.dreams d where d.user_id = uid),
    'next_challenge', (select uc.id from public.user_challenges uc
                       where uc.user_id = uid and uc.status = 'active' order by uc.created_at limit 1));
end;
$$;

create or replace function public.hide_first_steps()
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into public.first_steps (user_id) values (uid) on conflict (user_id) do nothing;
end;
$$;

revoke execute on function public.my_first_steps() from public, anon;
grant execute on function public.my_first_steps() to authenticated;
revoke execute on function public.hide_first_steps() from public, anon;
grant execute on function public.hide_first_steps() to authenticated;
