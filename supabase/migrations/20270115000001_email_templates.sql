-- ASCEND: an admin's own wording for the onboarding reminder email.
-- Run after 20270114000001_onboarding_reminders.sql.
--
-- The email has a built-in text in Portuguese and in English. An admin can replace the
-- subject, the greeting, the message and the button, per language, and go back to the
-- built-in text at any time. {name} in the text becomes the person's name.
--
--   * The last line of the email (how often it is sent, and the link that stops it) is not
--     editable: every reminder must carry a way to stop.
--   * Text only. Whatever is typed is shown as text, never as HTML.
--   * Every change is written to the admin log.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270115000001_email_templates.sql', 'Editable email wording', 'public.email_templates')
on conflict (file) do nothing;

create table if not exists public.email_templates (
  key text not null check (key in ('onboarding_reminder')),
  locale text not null check (locale in ('en', 'pt')),
  subject text not null check (char_length(btrim(subject)) between 5 and 120),
  greeting text not null check (char_length(btrim(greeting)) between 2 and 80),
  body text not null check (char_length(btrim(body)) between 20 and 1200),
  button text not null check (char_length(btrim(button)) between 2 and 40),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  primary key (key, locale)
);
alter table public.email_templates enable row level security;
-- No policies and no grants: only the functions below read or write it.
revoke all on public.email_templates from anon, authenticated;

-- What the admin page shows: the wording an admin saved, per language. Empty when none.
create or replace function public.admin_email_templates()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('key', e.key, 'locale', e.locale, 'subject', e.subject, 'greeting', e.greeting,
                                                        'body', e.body, 'button', e.button, 'updated_at', e.updated_at))
                   from public.email_templates e), '[]'::jsonb);
end;
$$;

create or replace function public.admin_save_email_template(p_key text, p_locale text, p_subject text, p_greeting text, p_body text, p_button text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_subject text := btrim(coalesce(p_subject, ''));
  v_greeting text := btrim(coalesce(p_greeting, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_button text := btrim(coalesce(p_button, ''));
begin
  if p_key is distinct from 'onboarding_reminder' or p_locale is null or p_locale not in ('en', 'pt') then
    raise exception 'that email cannot be edited' using errcode = 'P0001';
  end if;
  if char_length(v_subject) not between 5 and 120 then raise exception 'write a subject of 5 to 120 characters' using errcode = 'P0001'; end if;
  if char_length(v_greeting) not between 2 and 80 then raise exception 'write a greeting of 2 to 80 characters' using errcode = 'P0001'; end if;
  if char_length(v_body) not between 20 and 1200 then raise exception 'write a message of 20 to 1200 characters' using errcode = 'P0001'; end if;
  if char_length(v_button) not between 2 and 40 then raise exception 'write a button text of 2 to 40 characters' using errcode = 'P0001'; end if;
  insert into public.email_templates (key, locale, subject, greeting, body, button, updated_by)
  values (p_key, p_locale, v_subject, v_greeting, v_body, v_button, uid)
  on conflict (key, locale) do update
    set subject = excluded.subject, greeting = excluded.greeting, body = excluded.body, button = excluded.button,
        updated_at = now(), updated_by = excluded.updated_by;
  perform public.log_admin(uid, 'email_edited', 'template', null, 'Onboarding reminder, ' || p_locale || ': ' || v_subject);
end;
$$;

create or replace function public.admin_reset_email_template(p_key text, p_locale text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  n integer;
begin
  delete from public.email_templates where key = p_key and locale = p_locale;
  get diagnostics n = row_count;
  if n > 0 then perform public.log_admin(uid, 'email_reset', 'template', null, 'Onboarding reminder, ' || p_locale || ': back to the built-in text'); end if;
end;
$$;

-- For the server only, when it sends: the saved wording of one email, in every language it was saved for.
create or replace function public.email_template_overrides(p_key text)
returns table (locale text, subject text, greeting text, body text, button text)
language sql stable security definer set search_path = '' as $$
  select e.locale, e.subject, e.greeting, e.body, e.button from public.email_templates e where e.key = p_key;
$$;

revoke execute on function public.admin_email_templates(), public.admin_save_email_template(text, text, text, text, text, text),
  public.admin_reset_email_template(text, text), public.email_template_overrides(text) from public, anon, authenticated;
grant execute on function public.admin_email_templates(), public.admin_save_email_template(text, text, text, text, text, text),
  public.admin_reset_email_template(text, text) to authenticated;
grant execute on function public.email_template_overrides(text) to service_role;
