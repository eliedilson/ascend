-- ASCEND: the library and reader.
-- Run after 20270104000001_squad_seasons.sql.
--
-- People read free books (Project Gutenberg, Wikisource, the Internet Archive, Open
-- Library) inside ASCEND. The books themselves are not stored: only where each person is
-- in each book they opened, so they can pick it up again on any device.
--
--   * Reading is private. A row is visible to the person it belongs to and to nobody
--     else: not their squad, not the community, not an admin. Nothing here feeds a
--     leaderboard, a feed or a count.
--   * Reading inside the app earns no XP and no pillar points. XP still comes only from
--     proof of real-world progress (a book summary, a quiz), exactly as before.
--   * Rows are written only through the two functions below, which check every value.
--   * The rows go with the account: deleting the account deletes them.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270105000001_library.sql', 'Library and reader', 'public.reading_positions')
on conflict (file) do nothing;

create table if not exists public.reading_positions (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- '<source>:<the book's id at that source>', e.g. 'gutenberg:1342'.
  book_id text not null check (char_length(book_id) between 3 and 300),
  title text not null check (char_length(title) between 1 and 300),
  author text check (author is null or char_length(author) between 1 and 200),
  cover text check (cover is null or (char_length(cover) <= 500 and cover ~ '^https?://[^[:space:]]+$')),
  source text not null check (source in ('gutenberg', 'archive', 'openlibrary', 'wikisource')),
  chapter integer not null default 0 check (chapter between 0 and 10000),
  block_offset integer not null default 0 check (block_offset between 0 and 100000),
  percent numeric(5, 2) not null default 0 check (percent between 0 and 100),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (user_id, book_id),
  check (book_id like source || ':_%')
);
create index if not exists reading_positions_user_recent_idx on public.reading_positions (user_id, updated_at desc);

alter table public.reading_positions enable row level security;
revoke all on public.reading_positions from anon, authenticated;
grant select on public.reading_positions to authenticated;

drop policy if exists "reading_positions: own rows only" on public.reading_positions;
create policy "reading_positions: own rows only" on public.reading_positions
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Saves (or moves) the caller's place in a book. A book marked finished stays finished.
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
  if p_source is null or p_source not in ('gutenberg', 'archive', 'openlibrary', 'wikisource')
     or char_length(v_book) > 300 or v_book not like p_source || ':_%' then
    raise exception 'that is not a book from the library' using errcode = 'P0001';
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

-- Takes a book off the caller's reading list. Removing a book that is not there is not an error.
create or replace function public.remove_reading_position(p_book text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.reading_positions r where r.user_id = uid and r.book_id = btrim(coalesce(p_book, ''));
end;
$$;
revoke execute on function public.remove_reading_position(text) from public, anon;
grant execute on function public.remove_reading_position(text) to authenticated;
