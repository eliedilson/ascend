-- ASCEND — Installable app: push notifications
-- A person turns push on per device. Each device's subscription is stored here; the server
-- sends to it whenever a notification is created for that person and their settings allow it.
-- Clients never read this table: a subscription is a capability to message a device.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 20 and 1000 and endpoint ~ '^https://'),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  label text not null default '' check (char_length(label) <= 80),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

alter table public.notifications
  add column push_status text not null default 'none' check (push_status in ('none', 'pending', 'sent'));
create index notifications_push_idx on public.notifications (created_at) where push_status = 'pending';

-- Push is on for every kind of notification once a device is enabled; people switch kinds off in settings.
alter table public.notification_prefs add column push boolean not null default true;

create or replace function public.notify(p_user uuid, p_type text, p_title text, p_body text, p_link text, p_dedupe text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_in_app boolean;
  v_email boolean;
  v_push boolean;
begin
  if p_user is null then return; end if;
  select in_app, email, push into v_in_app, v_email, v_push from public.notification_prefs where user_id = p_user and type = p_type;
  if not found then
    v_in_app := true;
    v_email := public.notification_email_default(p_type);
    v_push := true;
  end if;
  v_push := v_push and exists (select 1 from public.push_subscriptions where user_id = p_user);
  if not v_in_app and not v_email and not v_push then return; end if;
  insert into public.notifications (user_id, type, title, body, link, dedupe_key, in_app, email_status, push_status)
  values (p_user, p_type, left(p_title, 200), left(coalesce(p_body, ''), 600), p_link, left(p_dedupe, 200), v_in_app,
          case when v_email then 'pending' else 'none' end, case when v_push then 'pending' else 'none' end)
  on conflict (user_id, dedupe_key) do nothing;
end;
$$;
revoke execute on function public.notify(uuid, text, text, text, text, text) from public, anon, authenticated;

-- ───────────────────────────── The person's own devices ─────────────────────────────
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if public.is_suspended() then raise exception 'suspended' using errcode = '42501'; end if;
  if (select count(*) from public.push_subscriptions where user_id = uid and endpoint <> p_endpoint) >= 10 then
    raise exception 'push is already on for ten devices; turn it off on one first' using errcode = 'P0001';
  end if;
  -- A device belongs to whoever enabled push on it last.
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, label)
  values (uid, p_endpoint, p_p256dh, p_auth, left(coalesce(p_label, ''), 80))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label;
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid());
$$;

-- Whether this device is registered for the caller, and how many devices they have in all.
create or replace function public.push_state(p_endpoint text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'this_device', exists (select 1 from public.push_subscriptions where user_id = (select auth.uid()) and endpoint = p_endpoint),
    'devices', (select count(*) from public.push_subscriptions where user_id = (select auth.uid())));
$$;

-- Queues one test notification for the caller's own devices (at most one a minute).
create or replace function public.queue_test_push()
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.push_subscriptions where user_id = uid) then
    raise exception 'turn push on for this device first' using errcode = 'P0001';
  end if;
  insert into public.notifications (user_id, type, title, body, link, dedupe_key, in_app, push_status)
  values (uid, 'announcement', 'Push notifications are working', 'This is how ASCEND will reach you on this device.', '/notifications',
          'push-test:' || to_char(now(), 'YYYYMMDDHH24MI'), false, 'pending')
  on conflict (user_id, dedupe_key) do nothing;
  if not found then raise exception 'a test was just sent; wait a minute and try again' using errcode = 'P0001'; end if;
end;
$$;

-- ───────────────────────────── Sending (server only) ─────────────────────────────
-- Takes the next notifications to push and marks them sent in the same step, so two
-- senders never deliver the same one. Returns one row per device to send to.
create or replace function public.claim_pending_pushes(p_limit integer default 50)
returns table (id uuid, title text, body text, link text, endpoint text, p256dh text, auth text)
language sql security definer set search_path = '' as $$
  with picked as (
    select n.id from public.notifications n
    where n.push_status = 'pending' and n.created_at > now() - interval '1 day'
    order by n.created_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  ), claimed as (
    update public.notifications n set push_status = 'sent' from picked where n.id = picked.id
    returning n.id, n.user_id, n.title, n.body, n.link
  )
  select c.id, c.title, c.body, c.link, s.endpoint, s.p256dh, s.auth
  from claimed c
  join public.push_subscriptions s on s.user_id = c.user_id
  join public.profiles p on p.id = c.user_id and p.suspended_at is null;
$$;

-- Records the outcome: devices that answered, and devices the push service says are gone.
create or replace function public.record_push_results(p_ok text[], p_gone text[])
returns void language sql security definer set search_path = '' as $$
  update public.push_subscriptions set last_sent_at = now() where endpoint = any (p_ok);
  delete from public.push_subscriptions where endpoint = any (p_gone);
$$;

revoke execute on function public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text),
  public.push_state(text), public.queue_test_push() from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text),
  public.push_state(text), public.queue_test_push() to authenticated;
revoke execute on function public.claim_pending_pushes(integer), public.record_push_results(text[], text[]) from public, anon, authenticated;
grant execute on function public.claim_pending_pushes(integer), public.record_push_results(text[], text[]) to service_role;
