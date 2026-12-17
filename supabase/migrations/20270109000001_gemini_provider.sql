-- ASCEND: Gemini as a third AI provider.
-- Run after 20270108000001_admin_books_count.sql.
--
-- An admin can now also pick Gemini in Admin, System. Only the choice is stored; the key
-- stays in the server's settings. Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270109000001_gemini_provider.sql', 'Gemini as an AI provider', 'public.app_settings_updated_idx')
on conflict (file) do nothing;

create index if not exists app_settings_updated_idx on public.app_settings (updated_at desc);

create or replace function public.set_ai_provider(p_provider text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v text := lower(btrim(coalesce(p_provider, '')));
begin
  if v not in ('auto', 'anthropic', 'openai', 'gemini') then
    raise exception 'choose automatic, Anthropic, OpenAI or Gemini' using errcode = 'P0001';
  end if;
  insert into public.app_settings (key, value, updated_by) values ('ai_provider', v, uid)
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by;
  perform public.log_admin(uid, 'ai_provider', null, null, v);
  return v;
end;
$$;
revoke execute on function public.set_ai_provider(text) from public, anon;
grant execute on function public.set_ai_provider(text) to authenticated;
