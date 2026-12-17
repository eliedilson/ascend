-- ASCEND: correcting the title and author of one's own book.
-- Run after 20270106000001_book_uploads.sql.
--
-- A person can change the title and the author of a book they added. Nothing else about
-- the book changes, and it stays private to them. Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270107000001_book_details.sql', 'Editing your own books', 'public.user_books_user_title_idx')
on conflict (file) do nothing;

-- "My books" can be listed by title.
create index if not exists user_books_user_title_idx on public.user_books (user_id, title);

create or replace function public.update_user_book(p_id uuid, p_title text, p_author text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_title text := btrim(coalesce(p_title, ''));
  v_author text := nullif(btrim(coalesce(p_author, '')), '');
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if char_length(v_title) not between 1 and 200 then
    raise exception 'a book needs a title of up to 200 characters' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_author, '')) > 120 then
    raise exception 'the name of the author can be up to 120 characters' using errcode = 'P0001';
  end if;
  update public.user_books b set title = v_title, author = v_author where b.user_id = uid and b.id = p_id;
  if not found then
    raise exception 'that book is not on your shelf' using errcode = 'P0001';
  end if;
  -- The saved place carries the book's name too.
  update public.reading_positions r set title = v_title, author = v_author
  where r.user_id = uid and r.book_id = 'upload:' || p_id::text;
end;
$$;
revoke execute on function public.update_user_book(uuid, text, text) from public, anon;
grant execute on function public.update_user_book(uuid, text, text) to authenticated;
