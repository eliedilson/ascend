-- ASCEND: how many books people have added, for the admin overview.
-- Run after 20270107000001_book_details.sql.
--
-- A count only: how many books, and how many people have at least one. An admin never
-- sees a title, an author, a cover or a word of anyone's book. Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270108000001_admin_books_count.sql', 'Count of people''s own books', 'public.user_books_created_idx')
on conflict (file) do nothing;

create index if not exists user_books_created_idx on public.user_books (created_at desc);

create or replace function public.admin_books_count()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := public.require_admin();
begin
  return jsonb_build_object(
    'books', (select count(*) from public.user_books),
    'people', (select count(distinct b.user_id) from public.user_books b),
    'new_7d', (select count(*) from public.user_books b where b.created_at > now() - interval '7 days')
  );
end;
$$;
revoke execute on function public.admin_books_count() from public, anon;
grant execute on function public.admin_books_count() to authenticated;
