-- ASCEND: premium, paid by hand.
-- Run after 20270110000001_coach_attachments.sql.
--
-- A member pays outside ASCEND (a bank transfer, mobile money…), sends the receipt through
-- the app, and an ASCEND admin checks it and approves it. Premium is then active for the
-- period that was paid for, and the member gets a confirmation of the payment.
--
--   * OFF until an admin switches it on, and it needs at least one active plan. While it is
--     off nothing is locked for anyone: premium_state() says "premium" for everybody.
--   * Premium never sells progress. Nothing here touches XP, levels, streaks or rank.
--   * Money is private. A member's payments, receipts and premium status are visible to
--     that member and to platform admins, and to nobody else: no feed, no leaderboard, no
--     profile, no squad page reads these tables.
--   * Receipts live under '<the member's id>/<the payment's id>/receipt.<ext>' in the
--     private bucket 'receipts'. A member reads and writes only their own folder; platform
--     admins can read a receipt to check it; a visitor who is not signed in can do nothing.
--   * Rows are written only through the functions below. Everything an admin decides is
--     written to the admin log.
--   * Nothing secret is stored here: the keys for WhatsApp messages stay in the server's
--     settings.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270111000001_premium.sql', 'Premium (manual payments)', 'public.premium_payments')
on conflict (file) do nothing;

-- ───────────────────────────── Notifications of a new kind ─────────────────────────────
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'deadline', 'streak_risk', 'verification_request', 'verification_result',
  'partner', 'ai_suggestion', 'squad_activity', 'report_ready', 'achievement', 'announcement',
  'premium_receipt', 'premium_approved', 'premium_rejected', 'premium_voided', 'premium_changed', 'premium_ending', 'premium_ended'));
alter table public.notification_prefs drop constraint if exists notification_prefs_type_check;
alter table public.notification_prefs add constraint notification_prefs_type_check check (type in (
  'deadline', 'streak_risk', 'verification_request', 'verification_result',
  'partner', 'ai_suggestion', 'squad_activity', 'report_ready', 'achievement', 'announcement',
  'premium_receipt', 'premium_approved', 'premium_rejected', 'premium_voided', 'premium_changed', 'premium_ending', 'premium_ended'));

-- ───────────────────────────── Settings (one row) ─────────────────────────────
create table if not exists public.premium_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  -- How to pay, as plain text: bank, IBAN, mobile money…
  instructions text check (instructions is null or char_length(instructions) <= 3000),
  -- The number members may write to, in international digits.
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{8,15}$'),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.premium_config (id) values (true) on conflict (id) do nothing;

alter table public.premium_config enable row level security;
revoke all on public.premium_config from anon, authenticated;
-- Members read how to pay once subscriptions are on; who last changed it is not theirs to see.
grant select (id, enabled, instructions, whatsapp) on public.premium_config to authenticated;
drop policy if exists "premium_config: readable while on" on public.premium_config;
create policy "premium_config: readable while on" on public.premium_config
  for select to authenticated
  using (enabled);

-- ───────────────────────────── Plans ─────────────────────────────
create table if not exists public.premium_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  months integer not null check (months between 1 and 36),
  price numeric(12,2) not null check (price > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.premium_plans enable row level security;
revoke all on public.premium_plans from anon, authenticated;
grant select on public.premium_plans to authenticated;
drop policy if exists "premium_plans: active plans" on public.premium_plans;
create policy "premium_plans: active plans" on public.premium_plans
  for select to authenticated
  using (active);

-- ───────────────────────────── Who has premium, and until when ─────────────────────────────
create table if not exists public.premium_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  until timestamptz not null,
  updated_at timestamptz not null default now()
);
create index if not exists premium_members_until_idx on public.premium_members (until);
alter table public.premium_members enable row level security;
revoke all on public.premium_members from anon, authenticated;
grant select on public.premium_members to authenticated;
drop policy if exists "premium_members: own row only" on public.premium_members;
create policy "premium_members: own row only" on public.premium_members
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ───────────────────────────── Payments ─────────────────────────────
create table if not exists public.premium_payments (
  id uuid primary key default gen_random_uuid(),
  -- The confirmation number.
  number bigint generated always as identity,
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id uuid references public.premium_plans (id) on delete set null,
  -- The plan as it was when the receipt was sent.
  plan_name text not null check (char_length(plan_name) between 1 and 60),
  months integer not null check (months between 1 and 36),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- The member's payment reference.
  reference text not null check (char_length(reference) between 1 and 40),
  receipt_path text not null,
  note text check (note is null or char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'voided')),
  -- The admin's reason for rejecting or voiding.
  reason text check (reason is null or char_length(reason) <= 500),
  period_start timestamptz,
  period_end timestamptz,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  -- The receipt is in the member's own folder for this payment, and nowhere else.
  check (receipt_path ~ ('^' || user_id::text || '/' || id::text || '/receipt\.(jpg|png|webp|pdf)$'))
);
-- One receipt waiting at a time for each member.
create unique index if not exists premium_payments_one_pending_idx on public.premium_payments (user_id) where status = 'pending';
create index if not exists premium_payments_queue_idx on public.premium_payments (status, created_at);
create index if not exists premium_payments_user_idx on public.premium_payments (user_id, created_at desc);

alter table public.premium_payments enable row level security;
revoke all on public.premium_payments from anon, authenticated;
grant select on public.premium_payments to authenticated;
drop policy if exists "premium_payments: own rows only" on public.premium_payments;
create policy "premium_payments: own rows only" on public.premium_payments
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ───────────────────────────── The private bucket for receipts ─────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists "users read their own payment receipts" on storage.objects;
create policy "users read their own payment receipts" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users upload their own payment receipts" on storage.objects;
create policy "users upload their own payment receipts" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- A receipt that belongs to a payment on record stays; one that was never sent, or was withdrawn, can be removed.
drop policy if exists "users delete their own payment receipts" on storage.objects;
create policy "users delete their own payment receipts" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.premium_payments p where p.receipt_path = name)
  );
-- An admin has to see a receipt to check it. Nothing else in this bucket's rules is theirs.
drop policy if exists "admins read payment receipts" on storage.objects;
create policy "admins read payment receipts" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and (select public.is_platform_admin()));

-- ───────────────────────────── Is it on, and who has it ─────────────────────────────
-- On only when an admin switched it on and there is something to buy.
create or replace function public.premium_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select c.enabled from public.premium_config c where c.id), false)
     and exists (select 1 from public.premium_plans p where p.active);
$$;
revoke execute on function public.premium_on() from public, anon, authenticated;

-- The same short reference for a member every time: they write it on the transfer.
create or replace function public.premium_reference(p_user uuid)
returns text language sql immutable set search_path = '' as $$
  select 'ASC-' || upper(substr(md5(p_user::text || 'ascend-ref'), 1, 6));
$$;
revoke execute on function public.premium_reference(uuid) from public, anon, authenticated;

-- For other functions: may this person use what premium adds? Always true while
-- subscriptions are off. A member may ask about themselves only.
create or replace function public.is_premium(p_user uuid default auth.uid())
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if p_user is null then return false; end if;
  if uid is not null and uid <> p_user and not exists (select 1 from public.platform_admins a where a.user_id = uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not public.premium_on() then return true; end if;
  return exists (select 1 from public.premium_members m where m.user_id = p_user and m.until > now());
end;
$$;
revoke execute on function public.is_premium(uuid) from public, anon;
grant execute on function public.is_premium(uuid) to authenticated, service_role;

create or replace function public.premium_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_on boolean := public.premium_on();
  v_until timestamptz;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select m.until into v_until from public.premium_members m where m.user_id = uid;
  return jsonb_build_object(
    'enabled', v_on,
    'premium', (not v_on) or coalesce(v_until > now(), false),
    'member', coalesce(v_until > now(), false),
    'until', v_until,
    'reference', public.premium_reference(uid),
    'pending', (select p.id from public.premium_payments p where p.user_id = uid and p.status = 'pending' limit 1)
  );
end;
$$;
revoke execute on function public.premium_state() from public, anon;
grant execute on function public.premium_state() to authenticated;

-- ───────────────────────────── The member sends a receipt ─────────────────────────────
create or replace function public.submit_payment(p_id uuid, p_plan uuid, p_receipt_path text, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  pl public.premium_plans%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  r record;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.premium_on() then
    raise exception 'premium is not available yet' using errcode = 'P0001';
  end if;
  if p_id is null or p_receipt_path is null
     or p_receipt_path !~ ('^' || uid::text || '/' || p_id::text || '/receipt\.(jpg|png|webp|pdf)$') then
    raise exception 'that receipt could not be sent' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_note, '')) > 500 then
    raise exception 'keep the note under 500 characters' using errcode = 'P0001';
  end if;
  select * into pl from public.premium_plans p where p.id = p_plan and p.active;
  if not found then
    raise exception 'that plan is not available' using errcode = 'P0001';
  end if;

  -- One member's receipts are taken one at a time, so two at once cannot both be waiting.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('premium_payments:' || uid::text));
  if exists (select 1 from public.premium_payments p where p.user_id = uid and p.status = 'pending') then
    raise exception 'you already have a receipt waiting for review' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.premium_payments p where p.id = p_id) then
    raise exception 'that receipt could not be sent' using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'receipts' and o.name = p_receipt_path) then
    raise exception 'the receipt did not arrive; try again' using errcode = 'P0001';
  end if;

  insert into public.premium_payments (id, user_id, plan_id, plan_name, months, amount, currency, reference, receipt_path, note)
  values (p_id, uid, pl.id, pl.name, pl.months, pl.price, pl.currency, public.premium_reference(uid), p_receipt_path, v_note);

  -- Every admin is told that something is waiting: the plan's name, and nothing about the money or the person.
  for r in select a.user_id from public.platform_admins a loop
    perform public.notify(r.user_id, 'premium_receipt', 'A payment receipt is waiting for review',
      'Plan: ' || pl.name || '. Open Payments in the admin area to review it.', '/admin/payments', 'premium-receipt:' || p_id::text);
  end loop;
  return p_id;
end;
$$;
revoke execute on function public.submit_payment(uuid, uuid, text, text) from public, anon;
grant execute on function public.submit_payment(uuid, uuid, text, text) to authenticated;

-- The member takes back a receipt that is still waiting. The row goes; the app then
-- deletes the file, whose path is given back.
create or replace function public.cancel_payment(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_path text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.premium_payments p where p.id = p_id and p.user_id = uid and p.status = 'pending'
  returning p.receipt_path into v_path;
  if v_path is null then
    raise exception 'that receipt is no longer waiting for review' using errcode = 'P0001';
  end if;
  -- The admins' note about it goes too: there is nothing left to review.
  delete from public.notifications n where n.dedupe_key = 'premium-receipt:' || p_id::text and n.type = 'premium_receipt';
  return v_path;
end;
$$;
revoke execute on function public.cancel_payment(uuid) from public, anon;
grant execute on function public.cancel_payment(uuid) to authenticated;

-- ───────────────────────────── Admin: the queue and the history ─────────────────────────────
create or replace function public.admin_payments(p_status text default 'pending')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_status text := case when p_status in ('approved', 'rejected', 'voided') then p_status else 'pending' end;
begin
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.pos)
    from (
      select p.id, p.number, p.user_id, p.plan_id, p.plan_name, p.months, p.amount, p.currency, p.reference,
             p.receipt_path, p.note, p.status, p.reason, p.period_start, p.period_end, p.decided_at, p.created_at,
             public.display_name_of(p.user_id) as display_name,
             (select pr.username from public.profiles pr where pr.id = p.user_id) as username,
             public.display_name_of(p.decided_by) as decided_by_name,
             (select m.until from public.premium_members m where m.user_id = p.user_id) as until,
             -- Waiting receipts oldest first; decided ones newest first.
             row_number() over (order by case when p.status = 'pending' then p.created_at end asc,
                                         coalesce(p.decided_at, p.created_at) desc) as pos
      from public.premium_payments p
      where p.status = v_status
      order by case when p.status = 'pending' then p.created_at end asc, coalesce(p.decided_at, p.created_at) desc
      limit 200
    ) x), '[]'::jsonb);
end;
$$;
revoke execute on function public.admin_payments(text) from public, anon;
grant execute on function public.admin_payments(text) to authenticated;

-- Approves or rejects a receipt that is waiting.
create or replace function public.admin_decide_payment(p_id uuid, p_approve boolean, p_reason text default null, p_months integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  p public.premium_payments%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_months integer;
  v_until timestamptz;
  v_start timestamptz;
  v_end timestamptz;
begin
  if p_approve is null then raise exception 'choose to approve or to reject' using errcode = 'P0001'; end if;
  select * into p from public.premium_payments x where x.id = p_id and x.status = 'pending' for update;
  if not found then
    raise exception 'that receipt is not waiting for review any more' using errcode = 'P0001';
  end if;

  if p_approve then
    v_months := coalesce(p_months, p.months);
    if v_months not between 1 and 36 then
      raise exception 'premium can be given for 1 to 36 months at a time' using errcode = 'P0001';
    end if;
    -- One member's premium is changed one step at a time.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('premium_members:' || p.user_id::text));
    select m.until into v_until from public.premium_members m where m.user_id = p.user_id;
    -- Time already paid for is kept: the new period starts where the current one ends.
    v_start := greatest(now(), coalesce(v_until, now()));
    v_end := v_start + make_interval(months => v_months);
    insert into public.premium_members as m (user_id, until, updated_at) values (p.user_id, v_end, now())
    on conflict (user_id) do update set until = excluded.until, updated_at = now();
    update public.premium_payments
    set status = 'approved', months = v_months, reason = null, period_start = v_start, period_end = v_end, decided_by = uid, decided_at = now()
    where id = p.id;
    perform public.notify(p.user_id, 'premium_approved', 'Your payment was confirmed',
      'Premium is active until ' || to_char(v_end at time zone 'UTC', 'YYYY-MM-DD') || '. Your confirmation is ready.',
      '/premium/confirmation/' || p.id::text, 'premium-approved:' || p.id::text);
    perform public.log_admin(uid, 'payment_approved', 'user', p.user_id,
      p.plan_name || ', ' || v_months || case when v_months = 1 then ' month' else ' months' end || ', reference ' || p.reference
      || ', premium until ' || to_char(v_end at time zone 'UTC', 'YYYY-MM-DD'));
  else
    if char_length(coalesce(v_reason, '')) not between 3 and 500 then
      raise exception 'give a reason of 3 to 500 characters; the member will see it' using errcode = 'P0001';
    end if;
    update public.premium_payments
    set status = 'rejected', reason = v_reason, decided_by = uid, decided_at = now()
    where id = p.id;
    perform public.notify(p.user_id, 'premium_rejected', 'Your payment receipt was not accepted',
      'Reason: ' || v_reason, '/premium', 'premium-rejected:' || p.id::text);
    perform public.log_admin(uid, 'payment_rejected', 'user', p.user_id, p.plan_name || ', reference ' || p.reference || ': ' || v_reason);
  end if;
  -- It is no longer waiting: the admins' note about it goes.
  delete from public.notifications n where n.dedupe_key = 'premium-receipt:' || p.id::text and n.type = 'premium_receipt';
end;
$$;
revoke execute on function public.admin_decide_payment(uuid, boolean, text, integer) from public, anon;
grant execute on function public.admin_decide_payment(uuid, boolean, text, integer) to authenticated;

-- Takes back an approval (a transfer that bounced, a mistake). The time it gave is removed.
create or replace function public.admin_void_payment(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  p public.premium_payments%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_until timestamptz;
  v_new timestamptz;
begin
  if char_length(coalesce(v_reason, '')) not between 3 and 500 then
    raise exception 'give a reason of 3 to 500 characters; the member will see it' using errcode = 'P0001';
  end if;
  select * into p from public.premium_payments x where x.id = p_id and x.status = 'approved' for update;
  if not found then
    raise exception 'only an approved payment can be voided' using errcode = 'P0001';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('premium_members:' || p.user_id::text));
  select m.until into v_until from public.premium_members m where m.user_id = p.user_id;
  if v_until is not null and p.period_start is not null and p.period_end is not null then
    -- Exactly as long as that payment added, to the second.
    v_new := v_until - make_interval(secs => extract(epoch from (p.period_end - p.period_start))::double precision);
    if v_new <= now() then
      delete from public.premium_members m where m.user_id = p.user_id;
    else
      update public.premium_members m set until = v_new, updated_at = now() where m.user_id = p.user_id;
    end if;
  end if;
  update public.premium_payments
  set status = 'voided', reason = v_reason, decided_by = uid, decided_at = now()
  where id = p.id;
  perform public.notify(p.user_id, 'premium_voided', 'A payment confirmation was withdrawn',
    'Reason: ' || v_reason, '/premium', 'premium-voided:' || p.id::text);
  perform public.log_admin(uid, 'payment_voided', 'user', p.user_id, p.plan_name || ', reference ' || p.reference || ': ' || v_reason);
end;
$$;
revoke execute on function public.admin_void_payment(uuid, text) from public, anon;
grant execute on function public.admin_void_payment(uuid, text) to authenticated;

-- ───────────────────────────── Admin: premium by hand ─────────────────────────────
-- Finds one member by their exact username, with their premium date.
create or replace function public.admin_premium_member(p_username text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return (
    select jsonb_build_object(
      'id', pr.id, 'username', pr.username, 'display_name', pr.display_name,
      'until', (select m.until from public.premium_members m where m.user_id = pr.id))
    from public.profiles pr
    where pr.username = lower(btrim(coalesce(p_username, ''), ' @'))
    limit 1);
end;
$$;
revoke execute on function public.admin_premium_member(text) from public, anon;
grant execute on function public.admin_premium_member(text) to authenticated;

-- Gives, extends or ends a member's premium. A date that is empty or past ends it.
create or replace function public.admin_set_premium(p_user uuid, p_until timestamptz, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if char_length(coalesce(v_reason, '')) not between 3 and 500 then
    raise exception 'give a reason of 3 to 500 characters' using errcode = 'P0001';
  end if;
  if p_user is null or not exists (select 1 from public.profiles pr where pr.id = p_user) then
    raise exception 'that account was not found' using errcode = 'P0001';
  end if;
  if p_until is not null and p_until > now() + interval '10 years' then
    raise exception 'choose a date within the next ten years' using errcode = 'P0001';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('premium_members:' || p_user::text));
  if p_until is null or p_until <= now() then
    delete from public.premium_members m where m.user_id = p_user;
    if not found then
      raise exception 'that member has no premium to end' using errcode = 'P0001';
    end if;
    perform public.notify(p_user, 'premium_changed', 'Your premium has ended',
      'An ASCEND admin ended it. Everything you made is still here.', '/premium', 'premium-manual:' || gen_random_uuid()::text);
    perform public.log_admin(uid, 'premium_ended', 'user', p_user, v_reason);
  else
    insert into public.premium_members as m (user_id, until, updated_at) values (p_user, p_until, now())
    on conflict (user_id) do update set until = excluded.until, updated_at = now();
    perform public.notify(p_user, 'premium_changed', 'Your premium was updated',
      'Premium is active until ' || to_char(p_until at time zone 'UTC', 'YYYY-MM-DD') || '.', '/premium', 'premium-manual:' || gen_random_uuid()::text);
    perform public.log_admin(uid, 'premium_set', 'user', p_user, 'Until ' || to_char(p_until at time zone 'UTC', 'YYYY-MM-DD') || ': ' || v_reason);
  end if;
end;
$$;
revoke execute on function public.admin_set_premium(uuid, timestamptz, text) from public, anon;
grant execute on function public.admin_set_premium(uuid, timestamptz, text) to authenticated;

-- ───────────────────────────── Admin: plans and settings ─────────────────────────────
create or replace function public.admin_save_plan(p_id uuid, p_name text, p_months integer, p_price numeric, p_currency text, p_active boolean, p_sort integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_name text := btrim(coalesce(p_name, ''));
  v_currency text := upper(btrim(coalesce(p_currency, '')));
  v_active boolean := coalesce(p_active, true);
  v_sort integer := least(greatest(coalesce(p_sort, 0), -1000), 1000);
  v_id uuid := p_id;
begin
  if char_length(v_name) not between 1 and 60 then
    raise exception 'give the plan a name of up to 60 characters' using errcode = 'P0001';
  end if;
  if p_months is null or p_months not between 1 and 36 then
    raise exception 'a plan lasts 1 to 36 months' using errcode = 'P0001';
  end if;
  if p_price is null or p_price <= 0 or p_price >= 10000000000 then
    raise exception 'the price must be greater than zero' using errcode = 'P0001';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'write the currency as three letters, such as EUR' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.premium_plans (name, months, price, currency, active, sort)
    values (v_name, p_months, round(p_price, 2), v_currency, v_active, v_sort)
    returning id into v_id;
    perform public.log_admin(uid, 'plan_created', null, null, v_name);
  else
    if not v_active
       and coalesce((select c.enabled from public.premium_config c where c.id), false)
       and not exists (select 1 from public.premium_plans x where x.active and x.id <> v_id) then
      raise exception 'switch subscriptions off before deactivating the last plan' using errcode = 'P0001';
    end if;
    update public.premium_plans
    set name = v_name, months = p_months, price = round(p_price, 2), currency = v_currency, active = v_active, sort = v_sort
    where id = v_id;
    if not found then raise exception 'that plan was not found' using errcode = 'P0001'; end if;
    perform public.log_admin(uid, case when v_active then 'plan_edited' else 'plan_deactivated' end, null, null, v_name);
  end if;
  return v_id;
end;
$$;
revoke execute on function public.admin_save_plan(uuid, text, integer, numeric, text, boolean, integer) from public, anon;
grant execute on function public.admin_save_plan(uuid, text, integer, numeric, text, boolean, integer) to authenticated;

create or replace function public.admin_save_premium_config(p_enabled boolean, p_instructions text, p_whatsapp text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_enabled boolean := coalesce(p_enabled, false);
  v_instructions text := nullif(btrim(coalesce(p_instructions, '')), '');
  v_whatsapp text := nullif(regexp_replace(coalesce(p_whatsapp, ''), '[^0-9]', '', 'g'), '');
  v_was boolean;
begin
  if char_length(coalesce(v_instructions, '')) > 3000 then
    raise exception 'keep the payment instructions under 3000 characters' using errcode = 'P0001';
  end if;
  if v_whatsapp is not null and char_length(v_whatsapp) not between 8 and 15 then
    raise exception 'write the WhatsApp number with its country code, 8 to 15 digits' using errcode = 'P0001';
  end if;
  if v_enabled then
    if not exists (select 1 from public.premium_plans p where p.active) then
      raise exception 'add at least one active plan before switching subscriptions on' using errcode = 'P0001';
    end if;
    if v_instructions is null then
      raise exception 'write the payment instructions before switching subscriptions on' using errcode = 'P0001';
    end if;
  end if;
  select c.enabled into v_was from public.premium_config c where c.id;
  insert into public.premium_config as c (id, enabled, instructions, whatsapp, updated_at, updated_by)
  values (true, v_enabled, v_instructions, v_whatsapp, now(), uid)
  on conflict (id) do update set enabled = excluded.enabled, instructions = excluded.instructions, whatsapp = excluded.whatsapp,
    updated_at = now(), updated_by = excluded.updated_by;
  perform public.log_admin(uid,
    case when v_enabled and not coalesce(v_was, false) then 'premium_on'
         when not v_enabled and coalesce(v_was, false) then 'premium_off'
         else 'premium_settings' end, null, null, '');
end;
$$;
revoke execute on function public.admin_save_premium_config(boolean, text, text) from public, anon;
grant execute on function public.admin_save_premium_config(boolean, text, text) to authenticated;

-- Everything the admin's settings page shows: the one settings row and every plan.
create or replace function public.admin_premium_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return jsonb_build_object(
    'enabled', coalesce((select c.enabled from public.premium_config c where c.id), false),
    'instructions', (select c.instructions from public.premium_config c where c.id),
    'whatsapp', (select c.whatsapp from public.premium_config c where c.id),
    'updated_at', (select c.updated_at from public.premium_config c where c.id),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'months', p.months, 'price', p.price,
                                          'currency', p.currency, 'active', p.active, 'sort', p.sort)
                       order by p.active desc, p.sort, p.months, p.created_at)
      from public.premium_plans p), '[]'::jsonb));
end;
$$;
revoke execute on function public.admin_premium_settings() from public, anon;
grant execute on function public.admin_premium_settings() to authenticated;

-- Counts for the admin overview.
create or replace function public.admin_premium_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return jsonb_build_object(
    'pending', (select count(*) from public.premium_payments p where p.status = 'pending'),
    'members', (select count(*) from public.premium_members m where m.until > now()),
    'ending_14d', (select count(*) from public.premium_members m where m.until > now() and m.until <= now() + interval '14 days'));
end;
$$;
revoke execute on function public.admin_premium_overview() from public, anon;
grant execute on function public.admin_premium_overview() to authenticated;

-- ───────────────────────────── Reminders (the scheduled job only) ─────────────────────────────
-- Seven days before premium ends, one day before, and once when it has ended. Each has its
-- own key, so running this any number of times a day tells each member once.
create or replace function public.premium_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_today date := (now() at time zone 'UTC')::date;
  v_day text;
  n integer := 0;
begin
  if not public.premium_on() then return 0; end if;
  for r in
    select m.user_id, m.until, ((m.until at time zone 'UTC')::date - v_today) as days_left
    from public.premium_members m
    where m.until > now() - interval '7 days'
  loop
    v_day := to_char(r.until at time zone 'UTC', 'YYYY-MM-DD');
    if r.until > now() and r.days_left in (1, 7) then
      perform public.notify(r.user_id, 'premium_ending',
        case when r.days_left = 1 then 'Your premium ends tomorrow' else 'Your premium ends in 7 days' end,
        'It ends on ' || v_day || ' and does not renew by itself. Everything you made stays.',
        '/premium', 'premium-ending:' || r.days_left || ':' || v_day);
      n := n + 1;
    elsif r.until <= now() then
      perform public.notify(r.user_id, 'premium_ended', 'Your premium has ended',
        'Everything you made is still here, and the free features stay as they are.',
        '/premium', 'premium-ended:' || v_day);
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.premium_reminders() from public, anon, authenticated;
grant execute on function public.premium_reminders() to service_role;

-- ───────────────────────────── The confirmation of a payment ─────────────────────────────
-- One approved payment, for the member who made it or for a platform admin. Anyone else,
-- and any payment that is not approved, gets nothing.
create or replace function public.payment_confirmation(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return (
    select jsonb_build_object(
      'id', p.id, 'number', p.number, 'plan_name', p.plan_name, 'months', p.months, 'amount', p.amount,
      'currency', p.currency, 'reference', p.reference, 'period_start', p.period_start, 'period_end', p.period_end,
      'decided_at', p.decided_at, 'created_at', p.created_at,
      'display_name', public.display_name_of(p.user_id),
      'username', (select pr.username from public.profiles pr where pr.id = p.user_id),
      'own', p.user_id = uid)
    from public.premium_payments p
    where p.id = p_id and p.status = 'approved'
      and (p.user_id = uid or exists (select 1 from public.platform_admins a where a.user_id = uid)));
end;
$$;
revoke execute on function public.payment_confirmation(uuid) from public, anon;
grant execute on function public.payment_confirmation(uuid) to authenticated;
