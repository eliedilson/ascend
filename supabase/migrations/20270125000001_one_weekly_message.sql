-- ASCEND: one message about the week, not two.
-- Run after 20270124000001_offline.sql.
--
-- "Your week in ASCEND" goes out on Sunday evening. The older "Your weekly report is ready"
-- notice, which followed on Monday morning about the same week, is no longer sent. The weekly
-- report is still built, and the recap page links to it. Monthly reports are announced as before.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270125000001_one_weekly_message.sql', 'One weekly message', 'public.notifications_report_idx')
on conflict (file) do update set marker = excluded.marker;

-- The Sunday job asks, person by person, whether this week's message already went out.
create index if not exists notifications_report_idx on public.notifications (user_id, created_at desc) where type = 'report_ready';

create or replace function public.generate_due_notifications(p_user uuid, p_today date default current_date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_today date := p_today;
  v_week date := date_trunc('week', p_today)::date;
  v_streak integer := public.weekly_streak(p_user, p_today::timestamp at time zone 'UTC' + interval '12 hours');
  v_partner uuid;
  v_started timestamptz;
  v_break boolean;
begin
  perform public.settle_break(p_user, p_today);
  v_break := public.on_break(p_user);
  -- Deadlines: three days before, one day before, and on the day.
  for r in
    select uc.id, c.title, (uc.deadline - v_today) as days_left
    from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
    where uc.user_id = p_user and uc.status = 'active' and uc.deadline is not null and (uc.deadline - v_today) in (0, 1, 3)
      and uc.paused_at is null and not v_break
  loop
    perform public.notify(p_user, 'deadline',
      case r.days_left when 0 then 'Due today: ' when 1 then 'Due tomorrow: ' else 'Due in 3 days: ' end || r.title,
      'Log your progress and add your proof before the deadline.', '/challenges/' || r.id, 'deadline:' || r.id || ':' || r.days_left);
  end loop;

  -- Streak at risk: a running streak, nothing verified this week, and the week is nearly over.
  if not v_break and extract(isodow from v_today) >= 5 and v_streak >= 1
     and not exists (select 1 from public.verifications v where v.user_id = p_user and v.verified_at >= v_week) then
    perform public.notify(p_user, 'streak_risk', 'Your ' || v_streak || '-week streak is at risk',
      'Verify one challenge before Sunday night to keep your XP bonus.', '/challenges', 'streak:' || v_week);
  end if;

  -- Accountability partner: a missed check-in yesterday, or a missed deadline.
  select case when user_a = p_user then user_b else user_a end, started_at into v_partner, v_started
  from public.accountability_pairs where status = 'active' and p_user in (user_a, user_b) limit 1;
  -- A partner who is on a break has not missed anything.
  if v_partner is not null and not public.on_break(v_partner) then
    if v_started < (v_today - 1)::timestamptz
       and not exists (select 1 from public.check_ins ci where ci.user_id = v_partner and ci.day = v_today - 1) then
      perform public.notify(p_user, 'partner', public.display_name_of(v_partner) || ' missed yesterday’s check-in',
        'A short message from you can make the difference.', '/squad?tab=partner', 'partner-checkin:' || (v_today - 1));
    end if;
    for r in
      select uc.id, c.title from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
      where uc.user_id = v_partner and uc.status = 'active' and uc.visibility <> 'private'
        and uc.deadline < v_today and uc.deadline >= v_today - 3 and uc.paused_at is null
    loop
      perform public.notify(p_user, 'partner', public.display_name_of(v_partner) || ' missed a deadline',
        r.title, '/squad?tab=partner', 'partner-deadline:' || r.id);
    end loop;
  end if;

  -- The week is told once, by "Your week in ASCEND" on Sunday evening (recap_notices); the
  -- weekly report itself is still built and is one tap from that page. Only last month's
  -- report is announced here, from the 1st, once there is something to report.
  if exists (select 1 from public.user_challenges where user_id = p_user and status <> 'draft' and created_at < v_week) then
    if exists (select 1 from public.user_challenges where user_id = p_user and status <> 'draft'
               and created_at < date_trunc('month', v_today)) then
      perform public.notify(p_user, 'report_ready', 'Your monthly report is ready',
        'A pillar-by-pillar look at last month.', '/coach?tab=reports',
        'monthly:' || (date_trunc('month', v_today) - interval '1 month')::date);
    end if;
  end if;
end;
$$;
