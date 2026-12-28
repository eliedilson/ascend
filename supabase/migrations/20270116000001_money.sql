-- ASCEND: a private money log, linked to the Financial pillar.
-- Run after 20270115000001_email_templates.sql.
--
-- A person writes down what they spend, what comes in and what they set aside. From that
-- ASCEND shows the month: totals, where it went, a budget and a report.
--
--   * Private, always. Every row belongs to one person and only that person can read or
--     change it. There is no squad view, no public view and no admin function over it.
--   * Nothing here earns XP by itself, and no board ever reads it.
--   * It feeds budget challenges the way a connected app feeds workouts: on a running
--     challenge that counts toward "Following a budget" and is measured in days, each day
--     the person kept their record counts as one day. The challenge still needs its proof
--     and its verification before any XP is given.
--   * A day counts only when it was written down by the day after next, so a month cannot
--     be filled in at once.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270116000001_money.sql', 'Money log', 'public.money_entries')
on conflict (file) do nothing;

-- ───────────────────────────── Tables ─────────────────────────────
create table if not exists public.money_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  currency text not null default 'AOA' check (currency in ('AOA', 'USD', 'EUR', 'BRL', 'MZN', 'CVE', 'STN', 'ZAR', 'NAD', 'GBP')),
  month_budget numeric(14, 2) check (month_budget is null or (month_budget > 0 and month_budget <= 999999999999)),
  updated_at timestamptz not null default now()
);

create table if not exists public.money_category_budgets (
  user_id uuid not null references public.profiles (id) on delete cascade,
  category text not null check (category in ('food', 'transport', 'housing', 'bills', 'phone', 'health', 'education', 'family',
                                             'giving', 'leisure', 'clothing', 'business', 'debt', 'other')),
  amount numeric(14, 2) not null check (amount > 0 and amount <= 999999999999),
  primary key (user_id, category)
);

create table if not exists public.money_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income', 'saving')),
  amount numeric(14, 2) not null check (amount > 0 and amount <= 999999999999),
  category text not null,
  method text not null default 'cash' check (method in ('cash', 'card', 'transfer', 'mobile')),
  note text check (note is null or char_length(note) <= 200),
  spent_on date not null check (spent_on >= date '2000-01-01'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint money_category_fits_kind check (
    case kind
      when 'expense' then category in ('food', 'transport', 'housing', 'bills', 'phone', 'health', 'education', 'family',
                                       'giving', 'leisure', 'clothing', 'business', 'debt', 'other')
      when 'income' then category in ('salary', 'business_income', 'side_work', 'support', 'other_income')
      else category = 'savings'
    end)
);
create index if not exists money_entries_user_day_idx on public.money_entries (user_id, spent_on desc, created_at desc);

-- A day on which nothing was spent is part of the record too.
create table if not exists public.money_quiet_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null check (day >= date '2000-01-01'),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Which days the money log already counted on which challenge.
create table if not exists public.money_day_links (
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  day date not null,
  progress_log_id uuid references public.progress_logs (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_challenge_id, day)
);

-- ───────────────────────────── Only the owner ─────────────────────────────
alter table public.money_settings enable row level security;
alter table public.money_category_budgets enable row level security;
alter table public.money_entries enable row level security;
alter table public.money_quiet_days enable row level security;
alter table public.money_day_links enable row level security;
revoke all on public.money_settings, public.money_category_budgets, public.money_entries, public.money_quiet_days, public.money_day_links from anon, authenticated;
grant select, insert, update, delete on public.money_settings, public.money_category_budgets, public.money_entries to authenticated;
grant select, insert, delete on public.money_quiet_days to authenticated;
-- money_day_links has no grants: only the functions below touch it.

drop policy if exists "a person reads their own money settings" on public.money_settings;
create policy "a person reads their own money settings" on public.money_settings for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "a person sets their own money settings" on public.money_settings;
create policy "a person sets their own money settings" on public.money_settings for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "a person changes their own money settings" on public.money_settings;
create policy "a person changes their own money settings" on public.money_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "a person removes their own money settings" on public.money_settings;
create policy "a person removes their own money settings" on public.money_settings for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "a person reads their own category budgets" on public.money_category_budgets;
create policy "a person reads their own category budgets" on public.money_category_budgets for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "a person sets their own category budgets" on public.money_category_budgets;
create policy "a person sets their own category budgets" on public.money_category_budgets for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "a person changes their own category budgets" on public.money_category_budgets;
create policy "a person changes their own category budgets" on public.money_category_budgets for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "a person removes their own category budgets" on public.money_category_budgets;
create policy "a person removes their own category budgets" on public.money_category_budgets for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "a person reads their own money entries" on public.money_entries;
create policy "a person reads their own money entries" on public.money_entries for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "a person adds their own money entries" on public.money_entries;
create policy "a person adds their own money entries" on public.money_entries for insert to authenticated
  with check (user_id = (select auth.uid()) and spent_on <= current_date + 1);
drop policy if exists "a person changes their own money entries" on public.money_entries;
create policy "a person changes their own money entries" on public.money_entries for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and spent_on <= current_date + 1);
drop policy if exists "a person removes their own money entries" on public.money_entries;
create policy "a person removes their own money entries" on public.money_entries for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "a person reads their own quiet days" on public.money_quiet_days;
create policy "a person reads their own quiet days" on public.money_quiet_days for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "a person marks their own quiet days" on public.money_quiet_days;
create policy "a person marks their own quiet days" on public.money_quiet_days for insert to authenticated
  with check (user_id = (select auth.uid()) and day <= current_date + 1);
drop policy if exists "a person unmarks their own quiet days" on public.money_quiet_days;
create policy "a person unmarks their own quiet days" on public.money_quiet_days for delete to authenticated using (user_id = (select auth.uid()));

-- ───────────────────────────── Keeping a record honest ─────────────────────────────
create or replace function public.money_entry_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    -- A person writes a few lines a day. This only stops a script from filling the table.
    if (select count(*) from public.money_entries e where e.user_id = new.user_id and e.created_at > now() - interval '1 day') >= 300 then
      raise exception 'that is a lot of entries for one day. Try again tomorrow' using errcode = 'P0001';
    end if;
  else
    -- Who it belongs to and when it was first written never change.
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  if new.note is not null then
    new.note := nullif(btrim(new.note), '');
  end if;
  -- How it was paid only applies to spending.
  if new.kind <> 'expense' then new.method := 'cash'; end if;
  return new;
end;
$$;
drop trigger if exists money_entries_rules on public.money_entries;
create trigger money_entries_rules before insert or update on public.money_entries
  for each row execute function public.money_entry_rules();

create or replace function public.money_settings_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists money_settings_touch on public.money_settings;
create trigger money_settings_touch before insert or update on public.money_settings
  for each row execute function public.money_settings_touch();

create or replace function public.money_quiet_day_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.created_at := now();
  if exists (select 1 from public.money_entries e where e.user_id = new.user_id and e.spent_on = new.day and e.kind = 'expense') then
    raise exception 'you already wrote down spending for that day' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists money_quiet_days_rules on public.money_quiet_days;
create trigger money_quiet_days_rules before insert on public.money_quiet_days
  for each row execute function public.money_quiet_day_rules();

-- ───────────────────────────── The link to budget challenges ─────────────────────────────
-- Progress written by the money log is marked as such, like progress from a connected app.
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.progress_logs'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ 'source'
  loop
    execute format('alter table public.progress_logs drop constraint %I', c.conname);
  end loop;
end;
$$;
alter table public.progress_logs add constraint progress_logs_source_check
  check (source in ('manual', 'strava', 'fitbit', 'openlibrary', 'money'));

-- A challenge written in Portuguese counts toward "Following a budget" as well.
create or replace function public.suggest_challenge_tag(p_title text, p_description text, p_unit text, p_pillars public.pillar[])
returns text language sql immutable set search_path = '' as $$
  select case
    when 'wealth' = any (p_pillars) and (lower(p_title) ~ '(revenue|first sale|paying customer|first client|first customer)'
         or lower(p_unit) ~ '(revenue|sale|customer|client)') then 'revenue'
    when 'wealth' = any (p_pillars) and lower(p_title) ~ '(budget|expense|spending|orçamento|orcamento|despesa|gasto)' then 'budget'
    when 'body' = any (p_pillars) and lower(p_title) ~ 'sleep' then 'sleep'
    when 'body' = any (p_pillars) and lower(p_unit) ~ '(workout|session|run|training|gym|swim|ride)' then 'workout'
    when lower(p_unit) ~ '^books?$' then 'book'
    when lower(p_title) ~ '(serve|volunteer|help |mentor|donat)' or lower(p_description) ~ '(volunteer|serve others|serving|mentor)' then 'service'
    when lower(p_title) ~ '(gratitude|grateful|reflect|journal|pray|meditat)' then 'gratitude'
    else null
  end;
$$;

-- Is this challenge one the money log can count days on?
create or replace function public.money_counts_on(p_tag text, p_unit text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_tag = 'budget' and lower(p_unit) ~ '(^|[^a-z])(day|days|dia|dias)([^a-z]|$)', false);
$$;

-- Brings a person's running budget challenges in line with their money log: a day that was
-- recorded is logged once, and a day whose record was removed is taken back.
create or replace function public.sync_money_challenges(p_user uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  d record;
  v_budget numeric;
  v_needs_budget boolean;
  v_days date[];
  v_log uuid;
  v_count integer := 0;
begin
  if p_user is null then return 0; end if;
  select month_budget into v_budget from public.money_settings where user_id = p_user;
  for r in
    select uc.id, uc.start_date, uc.deadline, c.unit
    from public.user_challenges uc
    join public.challenges c on c.id = uc.challenge_id
    where uc.user_id = p_user and uc.status = 'active' and uc.auto_import and uc.verification_requested_at is null
      and public.money_counts_on(c.tag, c.unit)
  loop
    -- "Days on budget" asks for more than a record: the month's spending so far must fit the budget.
    v_needs_budget := lower(r.unit) ~ '(budget|orçamento|orcamento)';
    select coalesce(array_agg(distinct x.day), '{}') into v_days from (
      select e.spent_on as day from public.money_entries e
      where e.user_id = p_user and (e.created_at at time zone 'utc')::date <= e.spent_on + 2
      union
      select q.day from public.money_quiet_days q
      where q.user_id = p_user and (q.created_at at time zone 'utc')::date <= q.day + 2
    ) x
    where x.day between r.start_date and least(r.deadline, current_date + 1)
      and (not v_needs_budget
           or (v_budget is not null
               and (select coalesce(sum(s.amount), 0) from public.money_entries s
                    where s.user_id = p_user and s.kind = 'expense'
                      and s.spent_on >= date_trunc('month', x.day)::date and s.spent_on <= x.day) <= v_budget));

    -- Days that no longer hold: take the progress back and forget the link, so the day can count again later.
    delete from public.progress_logs l using public.money_day_links k
    where k.user_challenge_id = r.id and k.progress_log_id = l.id and k.day <> all (v_days);
    delete from public.money_day_links k where k.user_challenge_id = r.id and k.day <> all (v_days);

    for d in
      select t.day from unnest(v_days) as t(day)
      where not exists (select 1 from public.money_day_links k where k.user_challenge_id = r.id and k.day = t.day)
      order by t.day
    loop
      insert into public.progress_logs (user_challenge_id, user_id, amount, note, logged_on, source)
      values (r.id, p_user, 1, null, d.day, 'money')
      returning id into v_log;
      insert into public.money_day_links (user_challenge_id, day, progress_log_id) values (r.id, d.day, v_log);
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.sync_money_challenges(uuid) from public, anon, authenticated;

create or replace function public.money_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Spending written on a day that was marked as "nothing spent" replaces the mark.
  if tg_table_name = 'money_entries' and tg_op <> 'DELETE' then
    if new.kind = 'expense' then
      delete from public.money_quiet_days where user_id = new.user_id and day = new.spent_on;
    end if;
  end if;
  if tg_op = 'DELETE' then
    perform public.sync_money_challenges(old.user_id);
  else
    perform public.sync_money_challenges(new.user_id);
  end if;
  return null;
end;
$$;
drop trigger if exists money_entries_changed on public.money_entries;
create trigger money_entries_changed after insert or update or delete on public.money_entries
  for each row execute function public.money_changed();
drop trigger if exists money_quiet_days_changed on public.money_quiet_days;
create trigger money_quiet_days_changed after insert or delete on public.money_quiet_days
  for each row execute function public.money_changed();
drop trigger if exists money_settings_changed on public.money_settings;
create trigger money_settings_changed after insert or update or delete on public.money_settings
  for each row execute function public.money_changed();

-- A challenge that starts, or has automatic logging switched back on, picks up the days already recorded.
create or replace function public.money_on_challenge_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' and new.auto_import
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.auto_import is distinct from new.auto_import)
     and exists (select 1 from public.money_entries where user_id = new.user_id
                 union all select 1 from public.money_quiet_days where user_id = new.user_id) then
    perform public.sync_money_challenges(new.user_id);
  end if;
  return null;
end;
$$;
drop trigger if exists user_challenges_money on public.user_challenges;
create trigger user_challenges_money after insert or update of status, auto_import on public.user_challenges
  for each row execute function public.money_on_challenge_change();

-- ───────────────────────────── "Your report is ready" ─────────────────────────────
-- For the daily job. In the first week of a month, tells each person who kept a record last
-- month that its report is ready. Once per month; the notification carries no amounts.
create or replace function public.money_report_notices(p_today date default current_date)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_month date := (date_trunc('month', p_today) - interval '1 month')::date;
  v_label text := to_char(v_month, 'YYYY-MM');
  r record;
  v_count integer := 0;
begin
  if extract(day from p_today) > 7 then return 0; end if;
  for r in
    select e.user_id from public.money_entries e
    join public.profiles p on p.id = e.user_id
    where e.spent_on >= v_month and e.spent_on < (v_month + interval '1 month')::date and p.suspended_at is null
      and not exists (select 1 from public.notifications n where n.user_id = e.user_id and n.dedupe_key = 'money-report:' || v_label)
    group by e.user_id having count(*) >= 3
  loop
    perform public.notify(r.user_id, 'report_ready', 'Your monthly money report is ready',
      'Your report for ' || to_char(v_month, 'FMMonth YYYY') || ' is ready: what came in, what went out and where it went.',
      '/money/report/' || v_label, 'money-report:' || v_label);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.money_report_notices(date) from public, anon, authenticated;
grant execute on function public.money_report_notices(date) to service_role;
