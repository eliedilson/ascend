-- ASCEND — Integrations: Strava, Fitbit and Open Library
-- A person connects an outside account; the server imports their workouts, sleep and finished
-- books and logs them as progress on their matching running challenges.
--
-- Trust: only the server (service role) can store tokens or import activities, so a progress
-- log labelled "Strava" really came from Strava. Tokens are never readable by any client.
-- Imported progress still needs the challenge's normal proof and verification to earn XP.

-- ───────────────────────────── Connections ─────────────────────────────
create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null check (provider in ('strava', 'fitbit', 'openlibrary')),
  external_id text not null check (char_length(external_id) between 1 and 120),
  external_name text check (char_length(external_name) <= 120),
  status text not null default 'connected' check (status in ('connected', 'needs_reconnect')),
  last_synced_at timestamptz,
  last_error text check (char_length(last_error) <= 300),
  sync_started_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, provider),
  -- One outside account feeds one ASCEND account, so the same workout is never counted twice.
  unique (provider, external_id)
);
alter table public.integrations enable row level security;
create policy "people read their own connections" on public.integrations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "suspended accounts are locked" on public.integrations as restrictive
  for all to authenticated using (not (select public.is_suspended()));
revoke insert, update, delete on public.integrations from anon, authenticated;
revoke all on public.integrations from anon;

create table public.integration_tokens (
  integration_id uuid primary key references public.integrations (id) on delete cascade,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz
);
alter table public.integration_tokens enable row level security;
revoke all on public.integration_tokens from anon, authenticated;

-- ───────────────────────────── Imported activities ─────────────────────────────
create table public.external_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null check (provider in ('strava', 'fitbit', 'openlibrary')),
  external_id text not null check (char_length(external_id) between 1 and 160),
  kind text not null check (kind in ('workout', 'sleep', 'book')),
  title text not null check (char_length(title) between 1 and 200),
  occurred_on date not null,
  minutes numeric(10, 2) check (minutes >= 0),
  distance_km numeric(10, 3) check (distance_km >= 0),
  steps integer check (steps >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, provider, external_id)
);
create index external_activities_user_idx on public.external_activities (user_id, occurred_on desc);
alter table public.external_activities enable row level security;
create policy "people read their own imported activities" on public.external_activities
  for select to authenticated using (user_id = (select auth.uid()));
create policy "suspended accounts are locked" on public.external_activities as restrictive
  for all to authenticated using (not (select public.is_suspended()));
revoke insert, update, delete on public.external_activities from anon, authenticated;
revoke all on public.external_activities from anon;

-- Progress logs say where they came from. Clients can only write manual ones.
alter table public.progress_logs
  add column source text not null default 'manual' check (source in ('manual', 'strava', 'fitbit', 'openlibrary'));
revoke insert on public.progress_logs from anon, authenticated;
grant insert (user_challenge_id, user_id, amount, note, logged_on) on public.progress_logs to authenticated;

-- Each activity is applied to a challenge at most once, even if the person deletes the log it made.
create table public.activity_links (
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  activity_id uuid not null references public.external_activities (id) on delete cascade,
  progress_log_id uuid references public.progress_logs (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_challenge_id, activity_id)
);
alter table public.activity_links enable row level security;
revoke all on public.activity_links from anon, authenticated;

-- A running challenge can opt out of automatic logging.
alter table public.user_challenges add column auto_import boolean not null default true;

create or replace function public.set_auto_import(p_user_challenge_id uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.user_challenges set auto_import = coalesce(p_on, true)
  where id = p_user_challenge_id and user_id = uid and status in ('draft', 'active');
  if not found then raise exception 'that challenge was not found or is already finished' using errcode = 'P0001'; end if;
  if p_on then perform public.apply_external_activities(uid); end if;
end;
$$;

-- How much one activity is worth on a challenge, from the challenge's unit.
create or replace function public.activity_amount(p_kind text, p_unit text, p_minutes numeric, p_km numeric, p_steps integer)
returns numeric language sql immutable set search_path = '' as $$
  select round(coalesce(case
    when p_kind = 'workout' then case
      when lower(p_unit) ~ '(^|[^a-z])(km|kms|kilomet)' then p_km
      when lower(p_unit) ~ 'mile' then p_km / 1.609344
      when lower(p_unit) ~ 'step' then p_steps::numeric
      when lower(p_unit) ~ 'hour' then p_minutes / 60
      when lower(p_unit) ~ '(^|[^a-z])min' then p_minutes
      else 1 end
    when p_kind = 'sleep' then case
      when lower(p_unit) ~ 'hour' then p_minutes / 60
      when lower(p_unit) ~ '(^|[^a-z])min' then p_minutes
      -- A "night" counts when at least seven hours were slept.
      when p_minutes >= 420 then 1 else 0 end
    when p_kind = 'book' then case when lower(p_unit) ~ '(page|chapter|hour|min)' then 0 else 1 end
  end, 0), 2);
$$;
revoke execute on function public.activity_amount(text, text, numeric, numeric, integer) from public, anon, authenticated;

-- Logs every not-yet-applied activity on each of the person's matching running challenges.
create or replace function public.apply_external_activities(p_user uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_amount numeric;
  v_log uuid;
  v_count integer := 0;
begin
  for r in
    select uc.id as uc_id, a.id as activity_id, a.kind, a.provider, a.title, a.occurred_on, a.minutes, a.distance_km, a.steps, c.unit
    from public.user_challenges uc
    join public.challenges c on c.id = uc.challenge_id
    join public.external_activities a on a.user_id = uc.user_id
    where uc.user_id = p_user and uc.status = 'active' and uc.auto_import and uc.verification_requested_at is null
      and c.tag = a.kind
      and a.occurred_on between uc.start_date and uc.deadline
      and exists (select 1 from public.integrations i where i.user_id = p_user and i.provider = a.provider)
      and not exists (select 1 from public.activity_links l where l.user_challenge_id = uc.id and l.activity_id = a.id)
    order by a.occurred_on, a.created_at
  loop
    v_amount := public.activity_amount(r.kind, r.unit, r.minutes, r.distance_km, r.steps);
    v_log := null;
    if v_amount > 0 then
      insert into public.progress_logs (user_challenge_id, user_id, amount, note, logged_on, source)
      values (r.uc_id, p_user, v_amount, left(r.title, 500), r.occurred_on, r.provider)
      returning id into v_log;
      v_count := v_count + 1;
    end if;
    insert into public.activity_links (user_challenge_id, activity_id, progress_log_id) values (r.uc_id, r.activity_id, v_log);
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.apply_external_activities(uuid) from public, anon, authenticated;

-- A challenge that starts today picks up what was already imported for today.
create or replace function public.apply_activities_on_start()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active')
     and exists (select 1 from public.integrations where user_id = new.user_id) then
    perform public.apply_external_activities(new.user_id);
  end if;
  return null;
end;
$$;
create trigger user_challenges_apply_activities after insert or update of status on public.user_challenges
  for each row execute function public.apply_activities_on_start();

-- ───────────────────────────── Server-only functions ─────────────────────────────
create or replace function public.save_integration(
  p_user uuid, p_provider text, p_external_id text, p_name text, p_access text, p_refresh text, p_expires timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.integrations where provider = p_provider and external_id = p_external_id and user_id <> p_user) then
    raise exception 'that account is already connected to another ASCEND account' using errcode = 'P0001';
  end if;
  insert into public.integrations (user_id, provider, external_id, external_name)
  values (p_user, p_provider, p_external_id, nullif(left(btrim(coalesce(p_name, '')), 120), ''))
  on conflict (user_id, provider) do update
    set external_id = excluded.external_id, external_name = excluded.external_name,
        status = 'connected', last_error = null, sync_started_at = null
  returning id into v_id;
  if p_access is not null then
    insert into public.integration_tokens (integration_id, access_token, refresh_token, expires_at)
    values (v_id, p_access, p_refresh, p_expires)
    on conflict (integration_id) do update
      set access_token = excluded.access_token, refresh_token = excluded.refresh_token, expires_at = excluded.expires_at;
  end if;
  return v_id;
end;
$$;

-- Takes the sync for one connection; a second caller within two minutes gets nothing.
create or replace function public.claim_integration_sync(p_user uuid, p_provider text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  i public.integrations%rowtype;
  t public.integration_tokens%rowtype;
begin
  update public.integrations set sync_started_at = now()
  where user_id = p_user and provider = p_provider and status = 'connected'
    and (sync_started_at is null or sync_started_at < now() - interval '2 minutes')
  returning * into i;
  if not found then return null; end if;
  select * into t from public.integration_tokens where integration_id = i.id;
  return jsonb_build_object('id', i.id, 'external_id', i.external_id, 'last_synced_at', i.last_synced_at,
    'access_token', t.access_token, 'refresh_token', t.refresh_token, 'expires_at', t.expires_at);
end;
$$;

-- Stores what a sync fetched, applies it to challenges and records the outcome.
create or replace function public.finish_integration_sync(
  p_user uuid, p_provider text, p_items jsonb, p_error text default null, p_needs_reconnect boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_applied integer := 0;
begin
  if p_error is null then
    insert into public.external_activities (user_id, provider, external_id, kind, title, occurred_on, minutes, distance_km, steps)
    select p_user, p_provider, left(x ->> 'external_id', 160), x ->> 'kind',
           left(coalesce(nullif(btrim(x ->> 'title'), ''), initcap(x ->> 'kind')), 200),
           (x ->> 'occurred_on')::date,
           least(greatest(coalesce((x ->> 'minutes')::numeric, 0), 0), 2880),
           least(greatest(coalesce((x ->> 'distance_km')::numeric, 0), 0), 2000),
           least(greatest(coalesce((x ->> 'steps')::integer, 0), 0), 500000)
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) x
    where x ->> 'kind' in ('workout', 'sleep', 'book') and coalesce(x ->> 'external_id', '') <> ''
      and (x ->> 'occurred_on')::date between current_date - 400 and current_date + 1
    on conflict (user_id, provider, external_id) do nothing;
    v_applied := public.apply_external_activities(p_user);
  end if;
  update public.integrations
  set sync_started_at = null,
      last_synced_at = case when p_error is null then now() else last_synced_at end,
      last_error = left(p_error, 300),
      status = case when p_needs_reconnect then 'needs_reconnect' else status end
  where user_id = p_user and provider = p_provider;
  return v_applied;
end;
$$;

-- Connections the scheduled job should refresh next.
create or replace function public.integrations_due(p_limit integer default 50)
returns table (user_id uuid, provider text) language sql stable security definer set search_path = '' as $$
  select i.user_id, i.provider from public.integrations i
  join public.profiles p on p.id = i.user_id
  where i.status = 'connected' and p.suspended_at is null
    and (i.last_synced_at is null or i.last_synced_at < now() - interval '6 hours')
  order by i.last_synced_at nulls first limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

revoke execute on function
  public.save_integration(uuid, text, text, text, text, text, timestamptz), public.claim_integration_sync(uuid, text),
  public.finish_integration_sync(uuid, text, jsonb, text, boolean), public.integrations_due(integer),
  public.apply_activities_on_start()
from public, anon, authenticated;
grant execute on function
  public.save_integration(uuid, text, text, text, text, text, timestamptz), public.claim_integration_sync(uuid, text),
  public.finish_integration_sync(uuid, text, jsonb, text, boolean), public.integrations_due(integer),
  public.apply_external_activities(uuid)
to service_role;

-- ───────────────────────────── What people can do themselves ─────────────────────────────
-- Disconnecting removes the connection and its tokens. Progress already logged stays.
create or replace function public.disconnect_integration(p_provider text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.integrations where user_id = uid and provider = p_provider;
  if not found then raise exception 'that app is not connected' using errcode = 'P0001'; end if;
end;
$$;

-- Deletes everything imported from a provider that is not connected any more.
create or replace function public.forget_imported_activities(p_provider text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_count integer;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if exists (select 1 from public.integrations where user_id = uid and provider = p_provider) then
    raise exception 'disconnect the app first' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_challenges where user_id = uid and status = 'active' and verification_requested_at is not null) then
    raise exception 'one of your challenges is with your squad for verification; try again when that is done' using errcode = 'P0001';
  end if;
  -- Running challenges lose the progress that came from it; finished challenges keep their history.
  delete from public.progress_logs pl
  using public.activity_links l, public.external_activities a, public.user_challenges uc
  where l.progress_log_id = pl.id and a.id = l.activity_id and uc.id = l.user_challenge_id
    and a.user_id = uid and a.provider = p_provider and uc.status = 'active';
  delete from public.external_activities where user_id = uid and provider = p_provider;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.set_auto_import(uuid, boolean), public.disconnect_integration(text), public.forget_imported_activities(text) from public, anon;
grant execute on function public.set_auto_import(uuid, boolean), public.disconnect_integration(text), public.forget_imported_activities(text) to authenticated;

-- ───────────────────────────── Admin: how many connections ─────────────────────────────
create or replace function public.admin_integrations()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return jsonb_build_object(
    'connections', (select coalesce(jsonb_object_agg(provider, n), '{}'::jsonb)
                    from (select provider, count(*) n from public.integrations group by provider) c),
    'needs_reconnect', (select count(*) from public.integrations where status = 'needs_reconnect'),
    'imported_7d', (select count(*) from public.external_activities where created_at > now() - interval '7 days'),
    'logged_7d', (select count(*) from public.progress_logs where source <> 'manual' and created_at > now() - interval '7 days'));
end;
$$;
revoke execute on function public.admin_integrations() from public, anon;
grant execute on function public.admin_integrations() to authenticated;
