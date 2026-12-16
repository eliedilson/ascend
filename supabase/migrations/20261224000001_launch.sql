-- ASCEND — Launch readiness
-- 1. Tightens what signed-out visitors and members hold at the table and function level.
--    Row-level security already blocks them; this removes the permission underneath as well.
-- 2. Records each run of the scheduled job, so an admin can see that it is running.
-- 3. admin_launch_check(): one function that reports whether this database is fully set up.

-- ───────────────────────────── Least privilege ─────────────────────────────
-- Signed-out visitors need nothing from the tables except the public list of levels.
do $$
declare
  t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v', 'p') loop
    execute format('revoke all on public.%I from anon', t.relname);
    -- Nobody using the app ever needs these three, and row-level security does not cover TRUNCATE.
    execute format('revoke truncate, trigger, references on public.%I from authenticated', t.relname);
  end loop;
end $$;
grant select on public.levels to anon;

-- Trigger functions are only ever run by their triggers; helper functions are not for visitors.
do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as sig, p.prorettype = 'trigger'::regtype as is_trigger
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname <> 'check_request' loop
    execute format('revoke execute on function %s from anon, public', f.sig);
    if f.is_trigger then
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;
-- Helpers used while a signed-in person writes a row (generated columns and checks) stay available to them.
grant execute on function public.base_xp(smallint) to authenticated;

-- ───────────────────────────── Scheduled job history ─────────────────────────────
create table public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null check (char_length(job) <= 60),
  trigger text not null default 'schedule' check (trigger in ('schedule', 'admin')),
  ok boolean not null,
  summary jsonb not null default '{}'::jsonb,
  ran_at timestamptz not null default now()
);
create index job_runs_idx on public.job_runs (job, ran_at desc);
alter table public.job_runs enable row level security;
revoke all on public.job_runs from anon, authenticated;

create or replace function public.record_job_run(p_job text, p_trigger text, p_ok boolean, p_summary jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.job_runs (job, trigger, ok, summary) values (left(p_job, 60), p_trigger, p_ok, coalesce(p_summary, '{}'::jsonb));
  delete from public.job_runs where ran_at < now() - interval '90 days';
$$;
revoke execute on function public.record_job_run(text, text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.record_job_run(text, text, boolean, jsonb) to service_role;

-- ───────────────────────────── Launch check ─────────────────────────────
create or replace function public.admin_launch_check()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return jsonb_build_object(
    -- One marker per migration file: if the marker exists, the file was run.
    'migrations', (
      select jsonb_agg(jsonb_build_object('file', m.file, 'label', m.label, 'ok', to_regclass(m.marker) is not null) order by m.file)
      from (values
        ('20261214000001_foundation.sql', 'Foundation', 'public.profiles'),
        ('20261215000001_challenge_engine.sql', 'Challenge engine', 'public.verifications'),
        ('20261216000001_community.sql', 'Squads', 'public.squads'),
        ('20261217000001_dream_builder.sql', 'Dream Builder', 'public.dreams'),
        ('20261218000001_coach.sql', 'Coach and notifications', 'public.notifications'),
        ('20261219000001_spec_gaps.sql', 'Duels and templates', 'public.template_uses'),
        ('20261220000001_admin.sql', 'Admin dashboard', 'public.platform_admins'),
        ('20261221000001_integrations.sql', 'Connected apps', 'public.integrations'),
        ('20261222000001_public_community.sql', 'Public community', 'public.community_posts'),
        ('20261223000001_push.sql', 'Push notifications', 'public.push_subscriptions'),
        ('20261224000001_launch.sql', 'Launch readiness', 'public.job_runs')
      ) as m(file, label, marker)),
    'seed', jsonb_build_object(
      'levels', (select count(*) from public.levels),
      'badges', (select count(*) from public.badges),
      'templates', (select count(*) from public.challenges where is_template and author_id is null and retired_at is null)),
    'buckets', (
      select jsonb_agg(jsonb_build_object('id', b.id, 'ok', exists (select 1 from storage.buckets s where s.id = b.id)) order by b.id)
      from (values ('avatars'), ('proofs'), ('dreams')) as b(id)),
    -- The check that locks suspended accounts out of every request.
    'request_check', exists (
      select 1 from pg_catalog.pg_db_role_setting s join pg_catalog.pg_roles r on r.oid = s.setrole
      where r.rolname = 'authenticator' and exists (select 1 from unnest(s.setconfig) c where c like 'pgrst.db_pre_request=%check_request%')),
    'tables_without_rls', coalesce((
      select jsonb_agg(c.relname order by c.relname) from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), '[]'::jsonb),
    'visitor_table_access', coalesce((
      select jsonb_agg(distinct g.table_name) from information_schema.role_table_grants g
      where g.grantee = 'anon' and g.table_schema = 'public' and g.table_name <> 'levels'), '[]'::jsonb),
    'admins', (select count(*) from public.platform_admins),
    'people', (select count(*) from public.profiles where onboarding_completed_at is not null),
    'job', jsonb_build_object(
      'last', (select jsonb_build_object('ran_at', j.ran_at, 'ok', j.ok, 'trigger', j.trigger, 'summary', j.summary)
               from public.job_runs j where j.job = 'daily' order by j.ran_at desc limit 1),
      'last_scheduled', (select max(ran_at) from public.job_runs where job = 'daily' and trigger = 'schedule'),
      'runs_7d', (select count(*) from public.job_runs where job = 'daily' and ran_at > now() - interval '7 days'),
      'failed_7d', (select count(*) from public.job_runs where job = 'daily' and not ok and ran_at > now() - interval '7 days')),
    'email', jsonb_build_object(
      'pending', (select count(*) from public.notifications where email_status = 'pending' and created_at > now() - interval '3 days'),
      'sent_7d', (select count(*) from public.notifications where email_status = 'sent' and created_at > now() - interval '7 days'),
      'failed_7d', (select count(*) from public.notifications where email_status = 'failed' and created_at > now() - interval '7 days')),
    'push', jsonb_build_object(
      'devices', (select count(*) from public.push_subscriptions),
      'pending', (select count(*) from public.notifications where push_status = 'pending' and created_at > now() - interval '1 day'),
      'sent_7d', (select count(*) from public.notifications where push_status = 'sent' and created_at > now() - interval '7 days')));
end;
$$;
revoke execute on function public.admin_launch_check() from public, anon;
grant execute on function public.admin_launch_check() to authenticated;
