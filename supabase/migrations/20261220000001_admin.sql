-- ASCEND — Admin dashboard
-- Platform admins (distinct from squad admins) see how the platform is doing, handle reports
-- from every squad, suspend accounts, curate the challenge library and send announcements.
--
-- Privacy: nothing here exposes money amounts, proofs, journals, chat or coach conversations.
-- Admins see counts, account details and the short excerpt a reporter chose to flag.
--
-- The first admin is granted by hand, once, in the SQL editor:
--   insert into public.platform_admins (user_id)
--   select id from auth.users where email = 'you@example.com';

-- ───────────────────────────── Who is an admin ─────────────────────────────
create table public.platform_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.require_admin()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.platform_admins where user_id = uid) then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return uid;
end;
$$;
revoke execute on function public.require_admin() from public, anon, authenticated;

-- Everything an admin changes is written down.
create table public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles (id) on delete set null,
  action text not null check (char_length(action) between 1 and 60),
  target_type text check (target_type in ('user', 'report', 'template', 'announcement')),
  target_id uuid,
  detail text not null default '' check (char_length(detail) <= 600),
  created_at timestamptz not null default now()
);
create index admin_actions_created_idx on public.admin_actions (created_at desc);
create index admin_actions_target_idx on public.admin_actions (target_type, target_id);
alter table public.admin_actions enable row level security;
revoke all on public.admin_actions from anon, authenticated;

create or replace function public.log_admin(p_admin uuid, p_action text, p_type text, p_target uuid, p_detail text)
returns uuid language sql security definer set search_path = '' as $$
  insert into public.admin_actions (admin_id, action, target_type, target_id, detail)
  values (p_admin, p_action, p_type, p_target, left(coalesce(p_detail, ''), 600))
  returning id;
$$;
revoke execute on function public.log_admin(uuid, text, text, uuid, text) from public, anon, authenticated;

-- ───────────────────────────── Suspension ─────────────────────────────
alter table public.profiles
  add column suspended_at timestamptz,
  add column suspended_reason text check (char_length(suspended_reason) <= 300);

create or replace function public.is_suspended()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and suspended_at is not null);
$$;
revoke execute on function public.is_suspended() from public, anon;
grant execute on function public.is_suspended() to authenticated;

-- A suspended account can read its own profile (to see why) and nothing else, and can write nothing.
do $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    if t.relname = 'profiles' then
      execute 'create policy "suspended accounts cannot write" on public.profiles as restrictive for update to authenticated using (not (select public.is_suspended()))';
    else
      execute format('create policy "suspended accounts are locked" on public.%I as restrictive for all to authenticated using (not (select public.is_suspended()))', t.relname);
    end if;
  end loop;
end;
$$;

do $$
begin
  create policy "suspended accounts are locked" on storage.objects as restrictive for all to authenticated
    using (not (select public.is_suspended()));
exception when insufficient_privilege then
  raise notice 'storage policy for suspended accounts was not created';
end;
$$;

-- The API checks every request before running it, so database functions are closed to a
-- suspended account as well. The one thing it may still do is read its own profile.
create or replace function public.check_request()
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then return; end if;
  if exists (select 1 from public.profiles where id = uid and suspended_at is not null)
     and not (coalesce(current_setting('request.method', true), '') in ('GET', 'HEAD')
              and coalesce(current_setting('request.path', true), '') = '/profiles') then
    raise exception 'this account is suspended' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.check_request() from public;
grant execute on function public.check_request() to anon, authenticated, service_role;
do $$
begin
  alter role authenticator set pgrst.db_pre_request = 'public.check_request';
  notify pgrst, 'reload config';
exception when others then
  raise notice 'the request check was not installed: %', sqlerrm;
end;
$$;

create or replace function public.admin_set_suspended(p_user uuid, p_suspend boolean, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if p_user = uid then raise exception 'you cannot suspend your own account' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'that account was not found' using errcode = 'P0001'; end if;
  if p_suspend then
    if exists (select 1 from public.platform_admins where user_id = p_user) then
      raise exception 'remove their admin access before suspending them' using errcode = 'P0001';
    end if;
    if char_length(v_reason) not between 5 and 300 then
      raise exception 'give a reason of 5 to 300 characters; the person will see it' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.profiles where id = p_user and suspended_at is not null) then
      raise exception 'that account is already suspended' using errcode = 'P0001';
    end if;
    update public.profiles set suspended_at = now(), suspended_reason = v_reason where id = p_user;
  else
    update public.profiles set suspended_at = null, suspended_reason = null where id = p_user and suspended_at is not null;
    if not found then raise exception 'that account is not suspended' using errcode = 'P0001'; end if;
  end if;
  perform public.log_admin(uid, case when p_suspend then 'suspend' else 'unsuspend' end, 'user', p_user, v_reason);
end;
$$;

create or replace function public.admin_set_admin(p_user uuid, p_grant boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  if p_user = uid then raise exception 'you cannot change your own admin access' using errcode = 'P0001'; end if;
  if p_grant then
    if not exists (select 1 from public.profiles where id = p_user and onboarding_completed_at is not null and suspended_at is null) then
      raise exception 'only an active account that has finished onboarding can be made an admin' using errcode = 'P0001';
    end if;
    insert into public.platform_admins (user_id, granted_by) values (p_user, uid) on conflict do nothing;
    if not found then raise exception 'they are already an admin' using errcode = 'P0001'; end if;
  else
    delete from public.platform_admins where user_id = p_user;
    if not found then raise exception 'they are not an admin' using errcode = 'P0001'; end if;
  end if;
  perform public.log_admin(uid, case when p_grant then 'grant_admin' else 'revoke_admin' end, 'user', p_user, '');
end;
$$;

-- ───────────────────────────── Overview ─────────────────────────────
create or replace function public.last_active_at(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select greatest(
    (select max(created_at) from public.progress_logs where user_id = p_user),
    (select max(created_at) from public.proofs where user_id = p_user),
    (select max(created_at) from public.posts where author_id = p_user),
    (select max(created_at) from public.messages where author_id = p_user),
    (select max(created_at) from public.user_challenges where user_id = p_user),
    (select last_sign_in_at from auth.users where id = p_user)
  );
$$;
revoke execute on function public.last_active_at(uuid) from public, anon, authenticated;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v jsonb;
begin
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'onboarded', (select count(*) from public.profiles where onboarding_completed_at is not null),
    'new_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'new_30d', (select count(*) from public.profiles where created_at > now() - interval '30 days'),
    'active_7d', (select count(*) from public.profiles p where public.last_active_at(p.id) > now() - interval '7 days'),
    'suspended', (select count(*) from public.profiles where suspended_at is not null),
    'admins', (select count(*) from public.platform_admins),
    'squads', (select count(*) from public.squads),
    'in_squads', (select count(*) from public.squad_members),
    'challenges', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                   from (select status::text, count(*) n from public.user_challenges group by status) s),
    'completed_30d', (select count(*) from public.user_challenges where status = 'completed' and completed_at > now() - interval '30 days'),
    'proofs_30d', (select count(*) from public.proofs where created_at > now() - interval '30 days'),
    'dreams', (select count(*) from public.dreams),
    'duels_active', (select count(*) from public.duels where status = 'active'),
    'reports_open', (select count(*) from public.reports_moderation where status = 'open'),
    'reports_stale', (select count(*) from public.reports_moderation where status = 'open' and created_at < now() - interval '3 days'),
    'templates_official', (select count(*) from public.challenges where is_template and author_id is null and retired_at is null),
    'templates_retired', (select count(*) from public.challenges where is_template and author_id is null and retired_at is not null),
    'templates_community', (select count(*) from public.challenges where is_template and author_id is not null),
    'emails', (select coalesce(jsonb_object_agg(email_status, n), '{}'::jsonb)
               from (select email_status, count(*) n from public.notifications
                     where email_status <> 'none' and created_at > now() - interval '7 days' group by email_status) e),
    'ai_7d', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb)
              from (select kind, count(*) n from public.ai_requests where created_at > now() - interval '7 days' group by kind) a),
    'pillars', (select coalesce(jsonb_object_agg(pillar, n), '{}'::jsonb)
                from (select p::text as pillar, count(*) n
                      from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id, unnest(c.pillars) p
                      where uc.status in ('active', 'completed') group by p) x),
    'levels', (select coalesce(jsonb_object_agg(level, n), '{}'::jsonb)
               from (select level, count(*) n from public.profiles where onboarding_completed_at is not null group by level) l),
    'daily', (select jsonb_agg(jsonb_build_object(
                'day', d::date,
                'signups', (select count(*) from public.profiles where created_at::date = d::date),
                'completed', (select count(*) from public.user_challenges where status = 'completed' and completed_at::date = d::date)
              ) order by d)
              from generate_series(current_date - 29, current_date, interval '1 day') d)
  ) into v;
  return v;
end;
$$;

-- ───────────────────────────── Users ─────────────────────────────
create or replace function public.admin_users(p_query text default '', p_filter text default 'all', p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  q text := lower(btrim(coalesce(p_query, '')));
  v jsonb;
begin
  with base as (
    select p.id, p.username, p.display_name, p.avatar_url, p.level, p.xp, p.frame, p.created_at,
           p.onboarding_completed_at is not null as onboarded, p.suspended_at,
           u.email::text as email,
           exists (select 1 from public.platform_admins a where a.user_id = p.id) as is_admin,
           (select s.name from public.squad_members m join public.squads s on s.id = m.squad_id where m.user_id = p.id) as squad,
           (select count(*) from public.reports_moderation r where r.target_user_id = p.id and r.status = 'open') as open_reports
    from public.profiles p join auth.users u on u.id = p.id
    where (q = '' or p.username like '%' || q || '%' or lower(coalesce(p.display_name, '')) like '%' || q || '%' or lower(u.email::text) like '%' || q || '%')
  ), filtered as (
    select * from base b
    where case coalesce(p_filter, 'all')
      when 'suspended' then b.suspended_at is not null
      when 'admins' then b.is_admin
      when 'reported' then b.open_reports > 0
      when 'not_onboarded' then not b.onboarded
      else true end
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'rows', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('last_active', public.last_active_at(x.id)))
                      from (select * from filtered order by created_at desc, id
                            limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;

create or replace function public.admin_user(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v jsonb;
begin
  select jsonb_build_object(
    'id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
    'level', p.level, 'xp', p.xp, 'frame', p.frame, 'created_at', p.created_at,
    'onboarded', p.onboarding_completed_at is not null,
    'suspended_at', p.suspended_at, 'suspended_reason', p.suspended_reason,
    'email', (select u.email::text from auth.users u where u.id = p.id),
    'is_admin', exists (select 1 from public.platform_admins a where a.user_id = p.id),
    'is_self', p.id = uid,
    'last_active', public.last_active_at(p.id),
    'squad', (select jsonb_build_object('name', s.name, 'role', m.role, 'joined_at', m.joined_at)
              from public.squad_members m join public.squads s on s.id = m.squad_id where m.user_id = p.id),
    'challenges', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                   from (select status::text, count(*) n from public.user_challenges where user_id = p.id group by status) s),
    'badges', (select count(*) from public.user_badges where user_id = p.id),
    'posts', (select count(*) from public.posts where author_id = p.id),
    'templates', (select count(*) from public.challenges where is_template and author_id = p.id),
    'reports_filed', (select count(*) from public.reports_moderation where reporter_id = p.id),
    'reports_about', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'target_type', r.target_type, 'reason', r.reason, 'excerpt', r.excerpt,
        'status', r.status, 'resolution', r.resolution, 'created_at', r.created_at) order by r.created_at desc)
      from (select * from public.reports_moderation where target_user_id = p.id order by created_at desc limit 20) r), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'action', a.action, 'detail', a.detail, 'created_at', a.created_at,
        'admin', public.display_name_of(a.admin_id)) order by a.created_at desc)
      from (select * from public.admin_actions where target_type = 'user' and target_id = p.id order by created_at desc limit 20) a), '[]'::jsonb)
  ) into v
  from public.profiles p where p.id = p_user;
  return v;
end;
$$;

-- ───────────────────────────── Reports from every squad ─────────────────────────────
create or replace function public.admin_reports(p_status text default 'open')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select r.id, r.target_type, r.target_id, r.reason, r.excerpt, r.status, r.resolution, r.created_at, r.resolved_at,
             s.name as squad,
             public.display_name_of(r.reporter_id) as reporter,
             r.target_user_id, public.display_name_of(r.target_user_id) as target_user,
             -- Nobody in the squad can close it: the only squad admins are the reporter or the person reported.
             not exists (select 1 from public.squad_members m
                         where m.squad_id = r.squad_id and m.role = 'admin'
                           and m.user_id is distinct from r.target_user_id and m.user_id <> r.reporter_id) as needs_platform,
             r.created_at < now() - interval '3 days' as stale
      from public.reports_moderation r join public.squads s on s.id = r.squad_id
      where r.status = case when p_status = 'resolved' then 'resolved' else 'open' end
      order by r.created_at desc limit 200
    ) x), '[]'::jsonb);
end;
$$;

create or replace function public.admin_resolve_report(p_report uuid, p_remove boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  r public.reports_moderation%rowtype;
begin
  select * into r from public.reports_moderation where id = p_report and status = 'open' for update;
  if not found then raise exception 'that report is already closed' using errcode = 'P0001'; end if;
  if p_remove then
    if r.target_type = 'post' then delete from public.posts where id = r.target_id;
    elsif r.target_type = 'comment' then delete from public.comments where id = r.target_id;
    elsif r.target_type = 'message' then delete from public.messages where id = r.target_id;
    elsif r.target_type = 'template' then delete from public.challenges where id = r.target_id and is_template and author_id is not null;
    else raise exception 'a member cannot be removed from here; suspend the account from Users if that is warranted' using errcode = 'P0001';
    end if;
  end if;
  update public.reports_moderation
  set status = 'resolved', resolved_at = now(), resolution = case when p_remove then 'removed' else 'dismissed' end
  where target_type = r.target_type and target_id = r.target_id and status = 'open';
  perform public.log_admin(uid, case when p_remove then 'report_removed' else 'report_dismissed' end, 'report', r.id,
                           r.target_type || ': ' || coalesce(r.excerpt, ''));
  perform public.notify(r.reporter_id, 'squad_activity', 'Your report was reviewed',
    case when p_remove then 'ASCEND removed what you reported.' else 'ASCEND reviewed it and left it in place.' end,
    '/squad', 'report-closed:' || r.id);
end;
$$;

-- ───────────────────────────── Library ─────────────────────────────
-- A retired ASCEND template leaves the library but can be restored; copies people already made are untouched.
alter table public.challenges add column retired_at timestamptz;

drop policy "users read their own challenges and templates" on public.challenges;
create policy "users read their own challenges and templates" on public.challenges
  for select to authenticated
  using (
    creator_id = (select auth.uid())
    or (is_template and (
      (author_id is null and retired_at is null)
      or author_id = (select auth.uid())
      or (public.is_squad_mate(author_id)
          and not exists (select 1 from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = author_id))
    ))
  );

-- A retired template cannot be started, even by someone who kept its id.
create or replace function public.use_template(p_template uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  t public.challenges%rowtype;
  v_level smallint;
  v_challenge uuid;
  v_row uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into t from public.challenges where id = p_template and is_template and retired_at is null;
  if not found
     or (t.author_id is not null and t.author_id <> uid
         and (not public.is_squad_mate(t.author_id)
              or exists (select 1 from public.blocks b where b.blocker_id = uid and b.blocked_id = t.author_id))) then
    raise exception 'that template was not found' using errcode = 'P0001';
  end if;
  select level into v_level from public.profiles where id = uid;
  if t.min_level > v_level then
    raise exception 'this special mission unlocks at level %', t.min_level using errcode = 'P0001';
  end if;

  insert into public.challenges (creator_id, title, description, pillars, difficulty, cadence, target_value, unit, duration_days,
                                 proof_type, verification_level, source, tag)
  values (uid, t.title, t.description, t.pillars, t.difficulty, t.cadence, t.target_value, t.unit, t.duration_days,
          t.proof_type, t.verification_level, 'template', coalesce(t.tag, 'none'))
  returning id into v_challenge;
  insert into public.user_challenges (user_id, challenge_id, status) values (uid, v_challenge, 'draft') returning id into v_row;

  if t.author_id is not null and t.author_id <> uid then
    insert into public.template_uses (template_id, user_id) values (t.id, uid) on conflict do nothing;
    if found then
      perform public.notify(t.author_id, 'squad_activity', public.display_name_of(uid) || ' is using your template',
        t.title, '/challenges?tab=library', 'template-use:' || t.id || ':' || uid);
    end if;
  end if;
  return v_row;
end;
$$;

create or replace function public.admin_templates()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.official desc, x.min_level, x.title)
    from (
      select c.id, c.title, c.description, c.pillars::text[] as pillars, c.difficulty, c.cadence::text as cadence,
             c.target_value, c.unit, c.duration_days, c.proof_type::text as proof_type,
             c.verification_level::text as verification_level, c.xp_reward, c.min_level, c.tag, c.retired_at, c.created_at,
             c.author_id is null as official, c.author_id, public.display_name_of(c.author_id) as author,
             (select s.name from public.squad_members m join public.squads s on s.id = m.squad_id where m.user_id = c.author_id) as squad,
             case when c.author_id is null
               then (select count(*) from public.challenges k
                     where not k.is_template and k.source = 'template' and k.title = c.title and k.unit = c.unit)
               else (select count(*) from public.template_uses u where u.template_id = c.id) end as uses,
             (select count(*) from public.reports_moderation r where r.target_type = 'template' and r.target_id = c.id and r.status = 'open') as open_reports
      from public.challenges c where c.is_template
    ) x), '[]'::jsonb);
end;
$$;

-- Creates (p_id null) or edits an ASCEND template.
create or replace function public.admin_save_template(
  p_id uuid, p_title text, p_description text, p_pillars text[], p_difficulty integer, p_cadence text,
  p_target numeric, p_unit text, p_days integer, p_proof text, p_verification text, p_min_level integer, p_tag text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_unit text := btrim(coalesce(p_unit, ''));
begin
  if char_length(v_title) not between 3 and 120 then raise exception 'the title needs 3 to 120 characters' using errcode = 'P0001'; end if;
  if char_length(coalesce(p_description, '')) > 2000 then raise exception 'keep the description under 2000 characters' using errcode = 'P0001'; end if;
  if coalesce(cardinality(p_pillars), 0) not between 1 and 3 then raise exception 'pick one to three pillars' using errcode = 'P0001'; end if;
  if (select count(distinct x) from unnest(p_pillars) x) <> cardinality(p_pillars)
     or exists (select 1 from unnest(p_pillars) x where x not in ('wealth', 'body', 'mind', 'spirit', 'heart', 'freedom')) then
    raise exception 'those pillars are not valid' using errcode = 'P0001';
  end if;
  if p_difficulty is null or p_difficulty not between 1 and 5 then raise exception 'difficulty is 1 to 5' using errcode = 'P0001'; end if;
  if p_target is null or p_target <= 0 or p_target > 1000000000 then raise exception 'the target must be greater than zero' using errcode = 'P0001'; end if;
  if char_length(v_unit) not between 1 and 40 then raise exception 'add a unit of up to 40 characters' using errcode = 'P0001'; end if;
  if p_days is null or p_days not between 1 and 3650 then raise exception 'the duration is 1 to 3650 days' using errcode = 'P0001'; end if;
  if p_cadence is null or p_cadence not in ('daily', 'weekly', 'monthly', 'quarterly', 'annual', 'life') then raise exception 'that cadence is not valid' using errcode = 'P0001'; end if;
  if p_proof is null or p_proof not in ('reflection', 'photo', 'document', 'screenshot', 'book_summary', 'quiz', 'link') then raise exception 'that proof type is not valid' using errcode = 'P0001'; end if;
  if p_verification is null or p_verification not in ('self', 'proof', 'peer') then raise exception 'that verification level is not valid' using errcode = 'P0001'; end if;
  if p_verification = 'self' and p_difficulty > 2 then raise exception 'self-verification is only available up to difficulty 2' using errcode = 'P0001'; end if;
  if p_min_level is null or not exists (select 1 from public.levels where level = p_min_level) then raise exception 'that level does not exist' using errcode = 'P0001'; end if;
  if p_tag is not null and p_tag not in ('revenue', 'budget', 'workout', 'sleep', 'gratitude', 'service', 'book', 'none') then
    raise exception 'that category is not valid' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.challenges where is_template and author_id is null and lower(title) = lower(v_title) and id is distinct from p_id) then
    raise exception 'another ASCEND template already has that title' using errcode = 'P0001';
  end if;

  if p_id is null then
    insert into public.challenges (title, description, pillars, difficulty, cadence, target_value, unit, duration_days,
                                   proof_type, verification_level, source, is_template, min_level, tag)
    values (v_title, btrim(coalesce(p_description, '')), p_pillars::public.pillar[], p_difficulty::smallint, p_cadence::public.challenge_cadence,
            p_target, v_unit, p_days, p_proof::public.proof_type, p_verification::public.verification_level, 'template', true,
            p_min_level::smallint, p_tag)
    returning id into v_id;
    perform public.log_admin(uid, 'template_created', 'template', v_id, v_title);
  else
    update public.challenges
    set title = v_title, description = btrim(coalesce(p_description, '')), pillars = p_pillars::public.pillar[],
        difficulty = p_difficulty::smallint, cadence = p_cadence::public.challenge_cadence, target_value = p_target, unit = v_unit,
        duration_days = p_days, proof_type = p_proof::public.proof_type, verification_level = p_verification::public.verification_level,
        min_level = p_min_level::smallint, tag = coalesce(p_tag, public.suggest_challenge_tag(v_title, coalesce(p_description, ''), v_unit, p_pillars::public.pillar[]))
    where id = p_id and is_template and author_id is null
    returning id into v_id;
    if v_id is null then raise exception 'only ASCEND templates can be edited here' using errcode = 'P0001'; end if;
    perform public.log_admin(uid, 'template_edited', 'template', v_id, v_title);
  end if;
  return v_id;
end;
$$;

create or replace function public.admin_retire_template(p_id uuid, p_retire boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_title text;
begin
  update public.challenges set retired_at = case when p_retire then now() else null end
  where id = p_id and is_template and author_id is null and (retired_at is null) = p_retire
  returning title into v_title;
  if v_title is null then raise exception 'that template was not found in that state' using errcode = 'P0001'; end if;
  perform public.log_admin(uid, case when p_retire then 'template_retired' else 'template_restored' end, 'template', p_id, v_title);
end;
$$;

-- Removes a template a member published. Copies people already made keep running.
create or replace function public.admin_remove_template(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_title text;
  v_author uuid;
begin
  delete from public.challenges where id = p_id and is_template and author_id is not null returning title, author_id into v_title, v_author;
  if v_title is null then raise exception 'that template was not found' using errcode = 'P0001'; end if;
  update public.reports_moderation set status = 'resolved', resolved_at = now(), resolution = 'removed'
  where target_type = 'template' and target_id = p_id and status = 'open';
  perform public.log_admin(uid, 'template_removed', 'template', p_id, v_title);
  perform public.notify(v_author, 'squad_activity', 'A template you published was removed',
    '“' || v_title || '” was removed from the library by ASCEND. Your own challenge is not affected.',
    '/challenges?tab=library', 'template-removed:' || p_id);
end;
$$;

-- ───────────────────────────── Squads ─────────────────────────────
create or replace function public.admin_squads()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select s.id, s.name, s.created_at,
             (select count(*) from public.squad_members m where m.squad_id = s.id) as members,
             (select count(*) from public.squad_members m where m.squad_id = s.id and m.role = 'admin') as admins,
             (select count(*) from public.posts p where p.squad_id = s.id and p.created_at > now() - interval '7 days') as posts_7d,
             (select count(*) from public.messages g where g.squad_id = s.id and g.created_at > now() - interval '7 days') as messages_7d,
             (select count(*) from public.squad_missions q where q.squad_id = s.id and q.status = 'active') as missions,
             (select count(*) from public.reports_moderation r where r.squad_id = s.id and r.status = 'open') as open_reports
      from public.squads s order by s.created_at desc limit 500
    ) x), '[]'::jsonb);
end;
$$;

-- ───────────────────────────── Announcements ─────────────────────────────
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'deadline', 'streak_risk', 'verification_request', 'verification_result',
  'partner', 'ai_suggestion', 'squad_activity', 'report_ready', 'achievement', 'announcement'));
alter table public.notification_prefs drop constraint notification_prefs_type_check;
alter table public.notification_prefs add constraint notification_prefs_type_check check (type in (
  'deadline', 'streak_risk', 'verification_request', 'verification_result',
  'partner', 'ai_suggestion', 'squad_activity', 'report_ready', 'achievement', 'announcement'));

create or replace function public.admin_announce(p_title text, p_body text, p_link text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
  v_id uuid;
  v_count integer := 0;
  r record;
begin
  if char_length(v_title) not between 3 and 120 then raise exception 'the title needs 3 to 120 characters' using errcode = 'P0001'; end if;
  if char_length(v_body) not between 10 and 500 then raise exception 'the message needs 10 to 500 characters' using errcode = 'P0001'; end if;
  if v_link is not null and (v_link !~ '^/[a-z0-9/?=&_#-]*$' or char_length(v_link) > 200) then
    raise exception 'the link must be a page inside ASCEND, such as /challenges' using errcode = 'P0001';
  end if;
  if (select count(*) from public.admin_actions where action = 'announcement' and created_at > now() - interval '1 day') >= 3 then
    raise exception 'three announcements have already gone out in the last 24 hours' using errcode = 'P0001';
  end if;
  v_id := public.log_admin(uid, 'announcement', 'announcement', null, v_title || ' — ' || v_body);
  for r in select id from public.profiles where onboarding_completed_at is not null and suspended_at is null loop
    perform public.notify(r.id, 'announcement', v_title, v_body, v_link, 'announcement:' || v_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ───────────────────────────── Audit log ─────────────────────────────
create or replace function public.admin_log(p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select a.id, a.action, a.target_type, a.target_id, a.detail, a.created_at,
             public.display_name_of(a.admin_id) as admin,
             case when a.target_type = 'user' then public.display_name_of(a.target_id) end as target_name
      from public.admin_actions a order by a.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)
    ) x), '[]'::jsonb);
end;
$$;

-- ───────────────────────────── Function privileges ─────────────────────────────
revoke execute on function
  public.admin_set_suspended(uuid, boolean, text), public.admin_set_admin(uuid, boolean), public.admin_overview(),
  public.admin_users(text, text, integer, integer), public.admin_user(uuid), public.admin_reports(text),
  public.admin_resolve_report(uuid, boolean), public.admin_templates(),
  public.admin_save_template(uuid, text, text, text[], integer, text, numeric, text, integer, text, text, integer, text),
  public.admin_retire_template(uuid, boolean), public.admin_remove_template(uuid), public.admin_squads(),
  public.admin_announce(text, text, text), public.admin_log(integer)
from public, anon;
-- Signed-in people may call these; each one refuses anyone who is not a platform admin.
grant execute on function
  public.admin_set_suspended(uuid, boolean, text), public.admin_set_admin(uuid, boolean), public.admin_overview(),
  public.admin_users(text, text, integer, integer), public.admin_user(uuid), public.admin_reports(text),
  public.admin_resolve_report(uuid, boolean), public.admin_templates(),
  public.admin_save_template(uuid, text, text, text[], integer, text, numeric, text, integer, text, text, integer, text),
  public.admin_retire_template(uuid, boolean), public.admin_remove_template(uuid), public.admin_squads(),
  public.admin_announce(text, text, text), public.admin_log(integer)
to authenticated;
