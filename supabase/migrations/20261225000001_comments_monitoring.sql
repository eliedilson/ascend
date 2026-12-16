-- Comments on public community posts, error monitoring, and backup tracking.
-- Run after 20261224000001_launch.sql.

-- ───────────────────────────── Comments on community posts ─────────────────────────────
create table public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index community_comments_post_idx on public.community_comments (post_id, created_at);
create index community_comments_author_idx on public.community_comments (author_id, created_at desc);
-- No client access: everything goes through the functions below.
alter table public.community_comments enable row level security;
revoke all on public.community_comments from anon, authenticated;

create or replace function public.community_comment(p_post uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_body text := btrim(coalesce(p_body, ''));
  v_author uuid;
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not public.is_public_member(uid) then raise exception 'join the community to comment in it' using errcode = 'P0001'; end if;
  if char_length(v_body) not between 1 and 500 then raise exception 'write between 1 and 500 characters' using errcode = 'P0001'; end if;
  select author_id into v_author from public.community_posts where id = p_post;
  if v_author is null or not public.can_see_member(v_author) or not public.is_public_member(v_author) then
    raise exception 'that post was not found' using errcode = 'P0001';
  end if;
  if (select count(*) from public.community_comments where author_id = uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'you are commenting very fast; try again in a little while' using errcode = 'P0001';
  end if;
  insert into public.community_comments (post_id, author_id, body) values (p_post, uid, v_body) returning id into v_id;
  if v_author <> uid then
    perform public.notify(v_author, 'squad_activity', 'New comment on your post',
      public.display_name_of(uid) || ': ' || left(v_body, 140), '/community', 'community-comment:' || v_id);
  end if;
  return v_id;
end;
$$;

-- The comment's author can delete it, and so can the author of the post it is on.
create or replace function public.delete_community_comment(p_comment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.community_comments c
  where c.id = p_comment
    and (c.author_id = uid or exists (select 1 from public.community_posts cp where cp.id = c.post_id and cp.author_id = uid));
  if not found then raise exception 'that comment was not found' using errcode = 'P0001'; end if;
end;
$$;

create or replace function public.community_comments_of(p_post uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_author uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select author_id into v_author from public.community_posts where id = p_post;
  if v_author is null or not public.can_see_member(v_author) or not public.is_public_member(v_author) then
    raise exception 'that post was not found' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at)
    from (
      select c.id, c.body, c.created_at, c.author_id,
             p.username, p.display_name, p.avatar_url, p.frame, p.level,
             c.author_id = uid as mine,
             (c.author_id = uid or v_author = uid) as can_delete
      from public.community_comments c join public.profiles p on p.id = c.author_id
      where c.post_id = p_post and public.can_see_member(c.author_id) and public.is_public_member(c.author_id)
      order by c.created_at limit 200
    ) x), '[]'::jsonb);
end;
$$;

-- The feed now also carries how many comments each post has.
create or replace function public.community_feed(p_scope text default 'all', p_before timestamptz default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select cp.id, cp.kind, cp.body, cp.meta, cp.created_at, cp.author_id,
             p.username, p.display_name, p.avatar_url, p.frame, p.level,
             (select count(*) from public.community_respects r where r.post_id = cp.id) as respects,
             exists (select 1 from public.community_respects r where r.post_id = cp.id and r.user_id = uid) as respected,
             (select count(*) from public.community_comments c
              where c.post_id = cp.id and public.can_see_member(c.author_id) and public.is_public_member(c.author_id)) as comments,
             cp.author_id = uid as mine
      from public.community_posts cp join public.profiles p on p.id = cp.author_id
      where public.can_see_member(cp.author_id) and public.is_public_member(cp.author_id)
        and (p_before is null or cp.created_at < p_before)
        and (coalesce(p_scope, 'all') <> 'following'
             or exists (select 1 from public.follows f where f.follower_id = uid and f.followed_id = cp.author_id))
      order by cp.created_at desc limit least(greatest(coalesce(p_limit, 30), 1), 50)
    ) x), '[]'::jsonb);
end;
$$;

-- Comments can be reported to the platform admins, like posts.
alter table public.reports_moderation drop constraint reports_moderation_target_type_check;
alter table public.reports_moderation add constraint reports_moderation_target_type_check
  check (target_type in ('post', 'comment', 'message', 'member', 'template', 'community_post', 'community_comment', 'profile'));

create or replace function public.report_public(p_type text, p_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_author uuid;
  v_excerpt text;
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    raise exception 'say briefly what is wrong (5 to 500 characters)' using errcode = 'P0001';
  end if;
  if p_type = 'community_post' then
    select author_id, left(coalesce(nullif(body, ''), meta ->> 'title', meta ->> 'name', kind), 300) into v_author, v_excerpt
    from public.community_posts where id = p_id;
  elsif p_type = 'community_comment' then
    select author_id, left(body, 300) into v_author, v_excerpt
    from public.community_comments where id = p_id;
  elsif p_type = 'profile' then
    select id, left(coalesce(display_name, username) || coalesce(' — ' || nullif(btrim(coalesce(mission_statement, bio, '')), ''), ''), 300) into v_author, v_excerpt
    from public.profiles where id = p_id and public.is_public_member(id);
  elsif p_type = 'template' then
    select author_id, left(title, 300) into v_author, v_excerpt
    from public.challenges where id = p_id and is_template and author_id is not null and share_scope = 'public';
  else
    raise exception 'that cannot be reported' using errcode = 'P0001';
  end if;
  if v_excerpt is null or not public.can_see_member(v_author) then raise exception 'that was not found; it may already have been removed' using errcode = 'P0001'; end if;
  if v_author = uid then raise exception 'you cannot report your own content' using errcode = 'P0001'; end if;
  if exists (select 1 from public.reports_moderation where reporter_id = uid and target_type = p_type and target_id = p_id and status = 'open') then
    raise exception 'you have already reported this; the ASCEND admins can see it' using errcode = 'P0001';
  end if;
  if (select count(*) from public.reports_moderation where reporter_id = uid and squad_id is null and created_at > now() - interval '1 day') >= 10 then
    raise exception 'you have sent many reports today; try again tomorrow' using errcode = 'P0001';
  end if;
  insert into public.reports_moderation (squad_id, reporter_id, target_type, target_id, reason, excerpt, target_user_id)
  values (null, uid, p_type, p_id, btrim(p_reason), v_excerpt, v_author)
  returning id into v_id;
  return v_id;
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
    elsif r.target_type = 'community_post' then delete from public.community_posts where id = r.target_id;
    elsif r.target_type = 'community_comment' then delete from public.community_comments where id = r.target_id;
    elsif r.target_type = 'template' then delete from public.challenges where id = r.target_id and is_template and author_id is not null;
    elsif r.target_type = 'profile' then
      raise exception 'a profile cannot be removed from here; open the account and hide it from the community, or suspend it' using errcode = 'P0001';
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
    case when r.squad_id is null then '/community' else '/squad' end, 'report-closed:' || r.id);
end;
$$;

-- ───────────────────────────── Error monitoring ─────────────────────────────
-- One row per distinct error; repeats raise the count instead of adding rows.
create table public.error_events (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  source text not null check (source in ('server', 'client')),
  message text not null,
  stack text not null default '',
  path text not null default '',
  digest text not null default '',
  user_agent text not null default '',
  last_user_id uuid references public.profiles (id) on delete set null,
  count integer not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  alerted_at timestamptz,
  resolved_at timestamptz
);
create index error_events_last_seen_idx on public.error_events (last_seen desc);
alter table public.error_events enable row level security;
revoke all on public.error_events from anon, authenticated;

-- Called by the server only. Returns whether the admins should be alerted:
-- true for a new or re-opened error, at most five alerts an hour.
create or replace function public.record_error(
  p_source text, p_message text, p_stack text, p_path text, p_digest text, p_user uuid, p_agent text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_source text := case when p_source = 'client' then 'client' else 'server' end;
  v_message text := left(btrim(coalesce(p_message, '')), 500);
  v_stack text := left(coalesce(p_stack, ''), 4000);
  v_print text;
  v_row public.error_events%rowtype;
  v_fresh boolean := false;
begin
  if v_message = '' then return false; end if;
  -- Same source, message and first line of the stack count as the same error.
  v_print := md5(v_source || '|' || v_message || '|' || split_part(regexp_replace(v_stack, '^[^\n]*\n', ''), E'\n', 1));
  select * into v_row from public.error_events where fingerprint = v_print for update;
  if found then
    v_fresh := v_row.resolved_at is not null;
    update public.error_events
    set count = count + 1, last_seen = now(), resolved_at = null,
        path = left(coalesce(nullif(p_path, ''), path), 300),
        last_user_id = coalesce(p_user, last_user_id)
    where id = v_row.id;
  else
    -- Anyone can reach the browser reporter, so cap how many new browser errors an hour are kept.
    if v_source = 'client'
       and (select count(*) from public.error_events where source = 'client' and first_seen > now() - interval '1 hour') >= 50 then
      return false;
    end if;
    insert into public.error_events (fingerprint, source, message, stack, path, digest, user_agent, last_user_id)
    values (v_print, v_source, v_message, v_stack, left(coalesce(p_path, ''), 300), left(coalesce(p_digest, ''), 100),
            left(coalesce(p_agent, ''), 300), (select id from public.profiles where id = p_user))
    returning * into v_row;
    v_fresh := true;
  end if;
  delete from public.error_events where last_seen < now() - interval '90 days';
  if v_fresh and (select count(*) from public.error_events where alerted_at > now() - interval '1 hour') < 5 then
    update public.error_events set alerted_at = now() where id = v_row.id;
    return true;
  end if;
  return false;
end;
$$;

-- Where alerts go: the email addresses of the platform admins. Server only.
create or replace function public.admin_alert_emails()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(u.email::text), '{}')
  from public.platform_admins a join auth.users u on u.id = a.user_id
  where u.email is not null;
$$;

create or replace function public.admin_errors(p_status text default 'open')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.last_seen desc)
    from (
      select e.id, e.source, e.message, e.stack, e.path, e.digest, e.user_agent, e.count,
             e.first_seen, e.last_seen, e.resolved_at,
             public.display_name_of(e.last_user_id) as last_user
      from public.error_events e
      where (e.resolved_at is null) = (coalesce(p_status, 'open') <> 'resolved')
      order by e.last_seen desc limit 200
    ) x), '[]'::jsonb);
end;
$$;

create or replace function public.admin_resolve_error(p_error uuid, p_resolved boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  update public.error_events set resolved_at = case when p_resolved then now() else null end where id = p_error;
  if not found then raise exception 'that error was not found' using errcode = 'P0001'; end if;
end;
$$;

-- ───────────────────────────── Launch check: errors and backups ─────────────────────────────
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
        ('20261224000001_launch.sql', 'Launch readiness', 'public.job_runs'),
        ('20261225000001_comments_monitoring.sql', 'Comments and monitoring', 'public.error_events')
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
      'sent_7d', (select count(*) from public.notifications where push_status = 'sent' and created_at > now() - interval '7 days')),
    'errors', jsonb_build_object(
      'open', (select count(*) from public.error_events where resolved_at is null),
      'new_24h', (select count(*) from public.error_events where first_seen > now() - interval '1 day')),
    -- The backup workflow records each run here.
    'backup', jsonb_build_object(
      'last', (select jsonb_build_object('ran_at', j.ran_at, 'ok', j.ok, 'summary', j.summary)
               from public.job_runs j where j.job = 'backup' order by j.ran_at desc limit 1),
      'last_ok', (select max(ran_at) from public.job_runs where job = 'backup' and ok)));
end;
$$;

-- ───────────────────────────── Who may call what ─────────────────────────────
-- New functions are callable by everyone by default; narrow each one.
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.community_comment(uuid, text)',
    'public.delete_community_comment(uuid)',
    'public.community_comments_of(uuid)',
    'public.community_feed(text, timestamptz, integer)',
    'public.report_public(text, uuid, text)',
    'public.admin_resolve_report(uuid, boolean)',
    'public.admin_errors(text)',
    'public.admin_resolve_error(uuid, boolean)',
    'public.admin_launch_check()'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'public.record_error(text, text, text, text, text, uuid, text)',
    'public.admin_alert_emails()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

-- ───────────────────────────── Deleting your own account ─────────────────────────────
-- Run as the person, just before their sign-in record is removed (which then removes
-- everything else they own). It hands their squad on properly and removes what they
-- wrote in shared spaces, which would otherwise stay behind without a name.
create or replace function public.prepare_account_deletion()
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'sign in first' using errcode = 'P0001'; end if;
  if exists (select 1 from public.platform_admins where user_id = uid)
     and (select count(*) from public.platform_admins) = 1 then
    raise exception 'you are the only ASCEND admin; make someone else an admin first' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.squad_members where user_id = uid) then
    perform public.leave_squad();
  end if;
  delete from public.comments where author_id = uid;
  delete from public.messages where author_id = uid;
  delete from public.posts where author_id = uid;
end;
$$;
revoke execute on function public.prepare_account_deletion() from public, anon;
grant execute on function public.prepare_account_deletion() to authenticated;
