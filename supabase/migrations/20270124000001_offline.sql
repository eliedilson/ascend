-- ASCEND: progress logged without a connection.
-- Run after 20270123000001_angola_fit.sql.
--
-- A phone that was offline sends what was logged once the connection is back. Each entry
-- carries an id made on the phone, so an entry that is sent twice (the answer was lost on a
-- bad connection) is saved once.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270124000001_offline.sql', 'Progress logged offline', 'public.progress_logs_client_idx')
on conflict (file) do update set marker = excluded.marker;

alter table public.progress_logs add column if not exists client_id uuid;
create unique index if not exists progress_logs_client_idx on public.progress_logs (user_id, client_id) where client_id is not null;
grant insert (client_id) on public.progress_logs to authenticated;
