-- Language. The screen language is chosen on the device; this remembers it on the account so that
-- emails and push messages, which are sent when the person is not there, use the same language.

alter table public.profiles add column if not exists locale text not null default 'en' check (locale in ('en', 'pt'));
create index if not exists profiles_locale_idx on public.profiles (locale) where locale <> 'en';

insert into public.migration_files (file, label, marker) values
  ('20270101000001_language.sql', 'Language', 'public.profiles_locale_idx');

create or replace function public.set_locale(p_locale text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_locale not in ('en', 'pt') then raise exception 'that language is not available'; end if;
  update public.profiles set locale = p_locale where id = uid and locale <> p_locale;
end;
$$;
revoke execute on function public.set_locale(text) from public, anon;
grant execute on function public.set_locale(text) to authenticated;

-- For the server that sends emails and pushes: the language of each notification's recipient.
create or replace function public.notification_locales(p_ids uuid[])
returns table (id uuid, locale text)
language sql stable security definer set search_path = '' as $$
  select n.id, p.locale from public.notifications n join public.profiles p on p.id = n.user_id where n.id = any (p_ids);
$$;
revoke execute on function public.notification_locales(uuid[]) from public, anon, authenticated;
grant execute on function public.notification_locales(uuid[]) to service_role;
