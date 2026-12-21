-- ASCEND: an email that reminds people to finish their first questions.
-- Run after 20270113000001_team_invites.sql.
--
-- Some people create an account and stop before their plan is made. An admin can send them
-- one calm email. Nothing is sent on a schedule: an admin presses the button.
--
--   * At most two reminders per person, ever, and at least seven days apart.
--   * Sending to everyone skips accounts younger than a day; an admin can still remind one
--     person sooner from that person's page.
--   * Every email carries a link that stops further reminders, with no sign-in needed.
--   * Suspended accounts and accounts without an email address are left out.
--   * Each send is written to the admin log.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270114000001_onboarding_reminders.sql', 'Onboarding reminder emails', 'public.onboarding_reminders')
on conflict (file) do nothing;

create table if not exists public.onboarding_reminders (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  sent_count smallint not null default 0 check (sent_count >= 0),
  last_sent_at timestamptz,
  stopped_at timestamptz,
  -- The secret in the email's "stop these reminders" link.
  stop_token uuid not null unique default gen_random_uuid()
);
alter table public.onboarding_reminders enable row level security;
-- No policies and no grants: only the functions below read or write it.
revoke all on public.onboarding_reminders from anon, authenticated;

-- Who can be reminded right now. p_user: only that person, without the one-day wait.
create or replace function public.onboarding_reminder_candidates(p_user uuid default null)
returns table (user_id uuid, email text, locale text, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, u.email::text, p.locale, coalesce(nullif(btrim(p.display_name), ''), p.username)
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.onboarding_reminders r on r.user_id = p.id
  where p.onboarding_completed_at is null and p.suspended_at is null and u.email is not null
    and (p_user is null or p.id = p_user)
    and (p_user is not null or p.created_at < now() - interval '1 day')
    and r.stopped_at is null
    and coalesce(r.sent_count, 0) < 2
    and (r.last_sent_at is null or r.last_sent_at < now() - interval '7 days')
  order by p.created_at;
$$;

-- What the admin pages show. With p_user: that one person's state.
create or replace function public.admin_onboarding_reminders(p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  if p_user is not null then
    return (select jsonb_build_object(
      'onboarded', p.onboarding_completed_at is not null,
      'sent_count', coalesce(r.sent_count, 0),
      'last_sent_at', r.last_sent_at,
      'stopped', r.stopped_at is not null,
      'can_send', exists (select 1 from public.onboarding_reminder_candidates(p_user)))
      from public.profiles p left join public.onboarding_reminders r on r.user_id = p.id where p.id = p_user);
  end if;
  return jsonb_build_object(
    'waiting', (select count(*) from public.profiles where onboarding_completed_at is null and suspended_at is null),
    'can_send', (select count(*) from public.onboarding_reminder_candidates()),
    'reminded', (select count(*) from public.onboarding_reminders r join public.profiles p on p.id = r.user_id
                 where r.sent_count > 0 and p.onboarding_completed_at is null),
    'finished_after', (select count(*) from public.onboarding_reminders r join public.profiles p on p.id = r.user_id
                       where r.sent_count > 0 and p.onboarding_completed_at > r.last_sent_at),
    'stopped', (select count(*) from public.onboarding_reminders where stopped_at is not null),
    'last_sent_at', (select max(last_sent_at) from public.onboarding_reminders));
end;
$$;

-- For the server only: the people to email now, each with the secret for their stop link.
create or replace function public.onboarding_reminder_batch(p_user uuid default null, p_limit integer default 100)
returns table (user_id uuid, email text, locale text, name text, stop_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  return query
    with picked as (
      select c.* from public.onboarding_reminder_candidates(p_user) c limit least(greatest(coalesce(p_limit, 100), 1), 200)
    ), kept as (
      insert into public.onboarding_reminders as r (user_id)
      select picked.user_id from picked
      on conflict on constraint onboarding_reminders_pkey do update set user_id = excluded.user_id
      returning r.user_id, r.stop_token
    )
    select picked.user_id, picked.email, picked.locale, picked.name, kept.stop_token
    from picked join kept on kept.user_id = picked.user_id;
end;
$$;

-- For the server only: records the emails the provider accepted, and who sent them.
create or replace function public.mark_onboarding_reminders(p_admin uuid, p_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update public.onboarding_reminders set sent_count = sent_count + 1, last_sent_at = now()
  where user_id = any (p_ids) and stopped_at is null and sent_count < 2;
  get diagnostics n = row_count;
  if n = 1 then
    perform public.log_admin(p_admin, 'onboarding_reminder', 'user', p_ids[1], 'Sent one onboarding reminder email.');
  elsif n > 1 then
    perform public.log_admin(p_admin, 'onboarding_reminder', 'user', null, 'Sent ' || n || ' onboarding reminder emails.');
  end if;
  return n;
end;
$$;

-- The link in the email. Anyone holding the secret can stop that person's reminders; it does nothing else.
create or replace function public.stop_onboarding_reminders(p_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update public.onboarding_reminders set stopped_at = coalesce(stopped_at, now()) where stop_token = p_token;
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

revoke execute on function public.onboarding_reminder_candidates(uuid), public.admin_onboarding_reminders(uuid),
  public.onboarding_reminder_batch(uuid, integer), public.mark_onboarding_reminders(uuid, uuid[]),
  public.stop_onboarding_reminders(uuid) from public, anon, authenticated;
grant execute on function public.admin_onboarding_reminders(uuid) to authenticated;
grant execute on function public.onboarding_reminder_batch(uuid, integer), public.mark_onboarding_reminders(uuid, uuid[]) to service_role;
grant execute on function public.stop_onboarding_reminders(uuid) to anon, authenticated;
