-- ASCEND: answering feedback.
-- Run after 20270129000001_feedback.sql.
--
-- An admin can write a short answer to a piece of feedback. The person gets it as a
-- notification, and it stays under their message on the "Send feedback" page. Answering
-- marks the feedback done. One answer per message; it can be corrected, and the person is
-- told once.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270130000001_feedback_reply.sql', 'Answering feedback', 'public.feedback_replied_idx')
on conflict (file) do update set marker = excluded.marker;

alter table public.feedback add column if not exists reply text check (char_length(reply) between 2 and 1000);
alter table public.feedback add column if not exists replied_at timestamptz;
alter table public.feedback add column if not exists replied_by uuid references public.profiles (id) on delete set null;
create index if not exists feedback_replied_idx on public.feedback (user_id, replied_at desc) where reply is not null;

create or replace function public.admin_reply_feedback(p_id uuid, p_reply text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_reply text := btrim(coalesce(p_reply, ''));
  v_user uuid;
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if char_length(v_reply) < 2 then raise exception 'write the answer first' using errcode = 'P0001'; end if;
  if char_length(v_reply) > 1000 then raise exception 'keep the answer under 1000 characters' using errcode = 'P0001'; end if;
  update public.feedback set reply = v_reply, replied_at = now(), replied_by = uid, status = 'done', done_at = coalesce(done_at, now())
  where id = p_id returning user_id into v_user;
  if v_user is null then raise exception 'not found' using errcode = 'P0002'; end if;
  perform public.notify(v_user, 'announcement', 'The ASCEND team answered your feedback', left(v_reply, 600), '/feedback', 'feedback-reply:' || p_id);
end;
$$;
revoke execute on function public.admin_reply_feedback(uuid, text) from public, anon;
grant execute on function public.admin_reply_feedback(uuid, text) to authenticated;

-- The list for admins now carries the answer. Its shape changes, so it is made again.
drop function if exists public.admin_feedback(text);
create function public.admin_feedback(p_status text default 'open')
returns table (id uuid, user_id uuid, name text, message text, page text, locale text, status text, created_at timestamptz, open_count bigint, reply text, replied_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select f.id, f.user_id, public.display_name_of(f.user_id), f.message, f.page, f.locale, f.status, f.created_at,
           (select count(*) from public.feedback x where x.status = 'open'), f.reply, f.replied_at
    from public.feedback f
    where f.status = case when p_status = 'done' then 'done' else 'open' end
    order by f.created_at desc
    limit 200;
end;
$$;
revoke execute on function public.admin_feedback(text) from public, anon;
grant execute on function public.admin_feedback(text) to authenticated;

-- What the person sent, and what was answered. Their own only.
create or replace function public.my_feedback()
returns table (id uuid, message text, created_at timestamptz, reply text, replied_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id, f.message, f.created_at, f.reply, f.replied_at
  from public.feedback f
  where f.user_id = (select auth.uid())
  order by f.created_at desc
  limit 10;
$$;
revoke execute on function public.my_feedback() from public, anon;
grant execute on function public.my_feedback() to authenticated;
