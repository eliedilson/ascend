-- AI provider choice: an admin can pick which provider answers ASCEND AI
-- (Anthropic, OpenAI, or automatic) without touching the server's settings.
-- The API keys themselves stay in the server's environment; only the choice is stored.

insert into public.migration_files (file, label, marker) values
  ('20270102000001_ai_provider.sql', 'AI provider choice', 'public.app_settings');

create table public.app_settings (
  key text primary key check (char_length(key) between 1 and 60),
  value text not null check (char_length(value) <= 200),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
alter table public.app_settings enable row level security;
-- No policies: the table is reached only through the functions below.
revoke all on public.app_settings from anon, authenticated;

-- 'auto', 'anthropic' or 'openai'. Not a secret, so any signed-in request may read it:
-- the server asks on behalf of whoever is using an AI feature.
create or replace function public.ai_provider_choice()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value from public.app_settings s where s.key = 'ai_provider'), 'auto');
$$;
revoke execute on function public.ai_provider_choice() from public, anon;
grant execute on function public.ai_provider_choice() to authenticated, service_role;

create or replace function public.set_ai_provider(p_provider text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v text := lower(btrim(coalesce(p_provider, '')));
begin
  if v not in ('auto', 'anthropic', 'openai') then
    raise exception 'choose automatic, Anthropic or OpenAI' using errcode = 'P0001';
  end if;
  insert into public.app_settings (key, value, updated_by) values ('ai_provider', v, uid)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by;
  perform public.log_admin(uid, 'ai_provider', null, null, v);
  return v;
end;
$$;
revoke execute on function public.set_ai_provider(text) from public, anon;
grant execute on function public.set_ai_provider(text) to authenticated;
