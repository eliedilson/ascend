-- ASCEND: your own books in the library.
-- Run after 20270105000001_library.sql.
--
-- A person can add a book of their own (an EPUB, a PDF with text, a plain-text file) and
-- read it in the same reader as the free books. The file itself is never sent anywhere:
-- it is read in the person's browser, and only its text (as JSON, chapters of plain-text
-- blocks) and a small cover picture are stored, in a private bucket.
--
--   * A person's books are theirs alone. A row and its files are visible to the person
--     they belong to and to nobody else: not their squad, not the community, not an
--     admin page. Nothing here feeds a leaderboard, a feed, a count or an export.
--   * Files live under '<the person's id>/<the book's id>/' in the private bucket
--     'books'. A signed-in person can read, add, replace and delete only inside their own
--     folder; a visitor who is not signed in can do nothing.
--   * Rows are written only through the two functions below, which check every value.
--     A person may keep 50 books of their own.
--   * The place in a book is saved like any other book's (reading_positions), with the
--     source 'upload' and the book id 'upload:<the book's id>', and only for a book that
--     belongs to the person saving it.
--   * Reading earns no XP, exactly as before.
--   * Rows go with the account; the app removes the files when a book or the account is
--     deleted.
--
-- Safe to run twice. (If 20270105000001_library.sql is ever run again after this file, run
-- this file again after it: that file puts back its own, earlier, save function.)

insert into public.migration_files (file, label, marker) values
  ('20270106000001_book_uploads.sql', 'Your own books', 'public.user_books')
on conflict (file) do nothing;

-- ───────────────────────────── The private bucket ─────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('books', 'books', false, 8388608, array['application/json', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "users read their own book files" on storage.objects;
create policy "users read their own book files" on storage.objects
  for select to authenticated
  using (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users upload their own book files" on storage.objects;
create policy "users upload their own book files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users replace their own book files" on storage.objects;
create policy "users replace their own book files" on storage.objects
  for update to authenticated
  using (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "users delete their own book files" on storage.objects;
create policy "users delete their own book files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ───────────────────────────── The books ─────────────────────────────
create table if not exists public.user_books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  author text check (author is null or char_length(author) between 1 and 120),
  language text check (language is null or language ~ '^[a-z]{2}$'),
  format text not null check (format in ('epub', 'pdf', 'txt')),
  chapters integer not null check (chapters between 1 and 10000),
  -- Characters of reading text: the same limit as a free book, with room for the note that a long book was cut.
  length integer not null check (length between 1 and 6008000),
  text_path text not null,
  cover_path text,
  created_at timestamptz not null default now(),
  -- The files are in the owner's own folder, and nowhere else.
  check (text_path = user_id::text || '/' || id::text || '/text.json'),
  check (cover_path is null or cover_path = user_id::text || '/' || id::text || '/cover.jpg')
);
create index if not exists user_books_user_recent_idx on public.user_books (user_id, created_at desc);

alter table public.user_books enable row level security;
revoke all on public.user_books from anon, authenticated;
grant select on public.user_books to authenticated;

drop policy if exists "user_books: own rows only" on public.user_books;
create policy "user_books: own rows only" on public.user_books
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Records a book whose text the caller has already put in their own folder.
create or replace function public.add_user_book(
  p_id uuid,
  p_title text,
  p_author text,
  p_language text,
  p_format text,
  p_chapters integer,
  p_length integer,
  p_text_path text,
  p_cover_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_title text := btrim(coalesce(p_title, ''));
  v_author text := nullif(btrim(coalesce(p_author, '')), '');
  v_language text := lower(nullif(btrim(coalesce(p_language, '')), ''));
  v_cover text := nullif(btrim(coalesce(p_cover_path, '')), '');
  v_folder text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_id is null or p_format is null or p_format not in ('epub', 'pdf', 'txt')
     or p_chapters is null or p_length is null or p_chapters not between 1 and 10000 or p_length not between 1 and 6008000 then
    raise exception 'that book could not be added' using errcode = 'P0001';
  end if;
  if char_length(v_title) not between 1 and 200 then
    raise exception 'a book needs a title of up to 200 characters' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_author, '')) > 120 then
    raise exception 'the name of the author can be up to 120 characters' using errcode = 'P0001';
  end if;
  if v_language is not null and v_language !~ '^[a-z]{2}$' then v_language := null; end if;

  -- The files must be in the caller's own folder for this book, under the agreed names.
  v_folder := uid::text || '/' || p_id::text || '/';
  if p_text_path is null or p_text_path <> v_folder || 'text.json' or (v_cover is not null and v_cover <> v_folder || 'cover.jpg') then
    raise exception 'that book could not be added' using errcode = 'P0001';
  end if;

  -- One person's books are counted one at a time, so two additions at once cannot both be the fiftieth.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('user_books:' || uid::text));
  if exists (select 1 from public.user_books b where b.id = p_id) then
    raise exception 'that book is already on your shelf' using errcode = 'P0001';
  end if;
  if (select count(*) from public.user_books b where b.user_id = uid) >= 50 then
    raise exception 'you already have 50 books of your own; remove one to add another' using errcode = 'P0001';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'books' and o.name = p_text_path) then
    raise exception 'the text of that book did not arrive; try again' using errcode = 'P0001';
  end if;
  if v_cover is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'books' and o.name = v_cover) then
    v_cover := null;
  end if;

  insert into public.user_books (id, user_id, title, author, language, format, chapters, length, text_path, cover_path)
  values (p_id, uid, v_title, v_author, v_language, p_format, p_chapters, p_length, p_text_path, v_cover);
end;
$$;
revoke execute on function public.add_user_book(uuid, text, text, text, text, integer, integer, text, text) from public, anon;
grant execute on function public.add_user_book(uuid, text, text, text, text, integer, integer, text, text) to authenticated;

-- Removes one of the caller's own books and their place in it. The app then deletes its
-- files. Removing a book that is not there is not an error.
create or replace function public.remove_user_book(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_id is null then return; end if;
  delete from public.reading_positions r where r.user_id = uid and r.book_id = 'upload:' || p_id::text;
  delete from public.user_books b where b.user_id = uid and b.id = p_id;
end;
$$;
revoke execute on function public.remove_user_book(uuid) from public, anon;
grant execute on function public.remove_user_book(uuid) to authenticated;

-- ───────────────────────────── The place in one's own book ─────────────────────────────
-- reading_positions accepts one more source. The rule is found by what it says, whatever
-- it was named, so this can be run again.
do $$
declare
  c record;
begin
  for c in
    select conname from pg_catalog.pg_constraint
    where conrelid = 'public.reading_positions'::regclass and contype = 'c'
      and pg_catalog.pg_get_constraintdef(oid) like '%gutenberg%'
  loop
    execute pg_catalog.format('alter table public.reading_positions drop constraint %I', c.conname);
  end loop;
end;
$$;
alter table public.reading_positions add constraint reading_positions_source_check
  check (source in ('gutenberg', 'archive', 'openlibrary', 'wikisource', 'upload'));

-- The same function as in 20270105000001_library.sql, with the person's own books added:
-- for the source 'upload' the book must be one of the caller's, and no cover address is
-- kept with the place (the cover is a private file, shown through a link that expires).
create or replace function public.save_reading_position(
  p_book text,
  p_title text,
  p_author text,
  p_cover text,
  p_source text,
  p_chapter integer,
  p_offset integer,
  p_percent numeric,
  p_finished boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_book text := btrim(coalesce(p_book, ''));
  v_title text := btrim(coalesce(p_title, ''));
  v_author text := nullif(btrim(coalesce(p_author, '')), '');
  v_cover text := nullif(btrim(coalesce(p_cover, '')), '');
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_source is null or p_source not in ('gutenberg', 'archive', 'openlibrary', 'wikisource', 'upload')
     or char_length(v_book) > 300 or v_book not like p_source || ':_%' then
    raise exception 'that is not a book from the library' using errcode = 'P0001';
  end if;
  if p_source = 'upload' then
    if v_book !~ '^upload:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'that is not a book from the library' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.user_books b where b.user_id = uid and b.id = substr(v_book, 8)::uuid) then
      raise exception 'that is not a book from the library' using errcode = 'P0001';
    end if;
    v_cover := null;
  end if;
  if char_length(v_title) not between 1 and 300 or char_length(coalesce(v_author, '')) > 200 then
    raise exception 'a book needs a title of up to 300 characters' using errcode = 'P0001';
  end if;
  if v_cover is not null and (char_length(v_cover) > 500 or v_cover !~ '^https?://[^[:space:]]+$') then
    v_cover := null;
  end if;
  if p_chapter is null or p_offset is null or p_percent is null
     or p_chapter not between 0 and 10000 or p_offset not between 0 and 100000 or p_percent not between 0 and 100 then
    raise exception 'that is not a place in the book' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.reading_positions r where r.user_id = uid and r.book_id = v_book)
     and (select count(*) from public.reading_positions r where r.user_id = uid) >= 200 then
    raise exception 'your reading list is full; remove a book to add another' using errcode = 'P0001';
  end if;

  insert into public.reading_positions as r (user_id, book_id, title, author, cover, source, chapter, block_offset, percent, updated_at, finished_at)
  values (uid, v_book, v_title, v_author, v_cover, p_source, p_chapter, p_offset, round(p_percent, 2), now(),
          case when coalesce(p_finished, false) then now() end)
  on conflict (user_id, book_id) do update set
    title = excluded.title,
    author = excluded.author,
    cover = excluded.cover,
    chapter = excluded.chapter,
    block_offset = excluded.block_offset,
    percent = excluded.percent,
    updated_at = now(),
    finished_at = coalesce(r.finished_at, excluded.finished_at);
end;
$$;
revoke execute on function public.save_reading_position(text, text, text, text, text, integer, integer, numeric, boolean) from public, anon;
grant execute on function public.save_reading_position(text, text, text, text, text, integer, integer, numeric, boolean) to authenticated;
