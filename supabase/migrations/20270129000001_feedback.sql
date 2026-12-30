-- ASCEND: feedback from the people who use it.
-- Run after 20270128000001_first_week.sql.
--
-- Anyone signed in can write a few lines to the ASCEND team from inside the app. It lands in
-- Admin → Feedback with the person's name and the page they were on, and each admin gets a
-- notification. A person can send five a day. Nobody but the sender's own account and the
-- admins can reach what was written.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270129000001_feedback.sql', 'Feedback', 'public.feedback')
on conflict (file) do update set marker = excluded.marker;

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null check (char_length(message) between 3 and 1500),
  page text check (char_length(page) <= 200),
  locale text check (char_length(locale) <= 8),
  status text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists feedback_status_idx on public.feedback (status, created_at desc);
create index if not exists feedback_user_idx on public.feedback (user_id, created_at desc);

-- Reached only through the functions below.
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

create or replace function public.send_feedback(p_message text, p_page text default null, p_locale text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_message text := btrim(coalesce(p_message, ''));
  v_id uuid;
  r record;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  if char_length(v_message) < 3 then raise exception 'write a few words first' using errcode = 'P0001'; end if;
  if char_length(v_message) > 1500 then raise exception 'keep it under 1500 characters' using errcode = 'P0001'; end if;
  if (select count(*) from public.feedback where user_id = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'you have sent five messages today; the next one can go tomorrow' using errcode = 'P0001';
  end if;
  insert into public.feedback (user_id, message, page, locale)
  values (uid, v_message, left(nullif(btrim(coalesce(p_page, '')), ''), 200), left(nullif(btrim(coalesce(p_locale, '')), ''), 8))
  returning id into v_id;
  for r in select a.user_id from public.platform_admins a where a.user_id <> uid loop
    perform public.notify(r.user_id, 'announcement', 'New feedback from ' || public.display_name_of(uid),
      left(v_message, 200), '/admin/feedback', 'feedback:' || v_id);
  end loop;
  return v_id;
end;
$$;
revoke execute on function public.send_feedback(text, text, text) from public, anon;
grant execute on function public.send_feedback(text, text, text) to authenticated;

create or replace function public.admin_feedback(p_status text default 'open')
returns table (id uuid, user_id uuid, name text, message text, page text, locale text, status text, created_at timestamptz, open_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select f.id, f.user_id, public.display_name_of(f.user_id), f.message, f.page, f.locale, f.status, f.created_at,
           (select count(*) from public.feedback x where x.status = 'open')
    from public.feedback f
    where f.status = case when p_status = 'done' then 'done' else 'open' end
    order by f.created_at desc
    limit 200;
end;
$$;
revoke execute on function public.admin_feedback(text) from public, anon;
grant execute on function public.admin_feedback(text) to authenticated;

create or replace function public.admin_resolve_feedback(p_id uuid, p_done boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.feedback set status = case when p_done then 'done' else 'open' end, done_at = case when p_done then now() end where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end;
$$;
revoke execute on function public.admin_resolve_feedback(uuid, boolean) from public, anon;
grant execute on function public.admin_resolve_feedback(uuid, boolean) to authenticated;
