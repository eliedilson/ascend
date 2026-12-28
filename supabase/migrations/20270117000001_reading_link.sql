-- ASCEND: books chosen for a reading challenge, read in the library.
-- Run after 20270116000001_money.sql.
--
-- On a running challenge that counts toward "Reading" and is measured in books or chapters,
-- a person chooses books from the library (the suggested ones, one they are already reading,
-- or one they added themselves). From then on, reading a chosen book moves the challenge:
--
--   * measured in books: a chosen book counts once, when it is finished;
--   * measured in chapters: each chapter read after the book was chosen counts once.
--
-- What counts is what was read, never the time spent with the book open. Only reading done
-- after the book was chosen counts, so choosing a book again never counts it twice. Nothing
-- here gives XP: the challenge still needs its proof and its verification.
--
-- Private: a row belongs to one person and only that person can read it.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270117000001_reading_link.sql', 'Books for reading challenges', 'public.challenge_books')
on conflict (file) do nothing;

create table if not exists public.challenge_books (
  user_challenge_id uuid not null references public.user_challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id text not null check (char_length(book_id) between 3 and 300),
  title text not null check (char_length(title) between 1 and 300),
  author text check (author is null or char_length(author) between 1 and 200),
  cover text check (cover is null or (char_length(cover) <= 500 and cover ~ '^https?://[^[:space:]]+$')),
  source text not null check (source in ('gutenberg', 'archive', 'openlibrary', 'wikisource', 'upload')),
  -- The chapter the person was on when they chose the book: chapters before it were not read for this challenge.
  chapter_base integer not null default 0 check (chapter_base between 0 and 10000),
  chapters_counted integer not null default 0 check (chapters_counted between 0 and 10001),
  finish_counted boolean not null default false,
  added_at timestamptz not null default now(),
  primary key (user_challenge_id, book_id),
  check (book_id like source || ':_%')
);
create index if not exists challenge_books_user_book_idx on public.challenge_books (user_id, book_id);

alter table public.challenge_books enable row level security;
revoke all on public.challenge_books from anon, authenticated;
grant select on public.challenge_books to authenticated;
drop policy if exists "a person reads the books of their own challenges" on public.challenge_books;
create policy "a person reads the books of their own challenges" on public.challenge_books
  for select to authenticated using (user_id = (select auth.uid()));

-- Progress written by the library is marked as such, like progress from a connected app.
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
  check (source in ('manual', 'strava', 'fitbit', 'openlibrary', 'money', 'library'));

-- A reading challenge written in Portuguese ("livros") counts toward "Reading" as well.
create or replace function public.suggest_challenge_tag(p_title text, p_description text, p_unit text, p_pillars public.pillar[])
returns text language sql immutable set search_path = '' as $$
  select case
    when 'wealth' = any (p_pillars) and (lower(p_title) ~ '(revenue|first sale|paying customer|first client|first customer)'
         or lower(p_unit) ~ '(revenue|sale|customer|client)') then 'revenue'
    when 'wealth' = any (p_pillars) and lower(p_title) ~ '(budget|expense|spending|orçamento|orcamento|despesa|gasto)' then 'budget'
    when 'body' = any (p_pillars) and lower(p_title) ~ 'sleep' then 'sleep'
    when 'body' = any (p_pillars) and lower(p_unit) ~ '(workout|session|run|training|gym|swim|ride)' then 'workout'
    when lower(p_unit) ~ '^(books?|livros?)$' then 'book'
    when lower(p_title) ~ '(serve|volunteer|help |mentor|donat)' or lower(p_description) ~ '(volunteer|serve others|serving|mentor)' then 'service'
    when lower(p_title) ~ '(gratitude|grateful|reflect|journal|pray|meditat)' then 'gratitude'
    else null
  end;
$$;

-- How a reading challenge is counted from the library: 'book', 'chapter', or null when it is not.
create or replace function public.reading_counts_as(p_tag text, p_unit text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_tag is distinct from 'book' then null
    when lower(p_unit) ~ '(chapter|cap[ií]tulo)' then 'chapter'
    when lower(p_unit) ~ '(page|página|pagina|hour|hora|min)' then null
    when lower(p_unit) ~ '(book|livro)' then 'book'
    else null
  end;
$$;

-- Brings a person's running reading challenges in line with what they read of the books they chose.
create or replace function public.sync_reading_challenges(p_user uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_new integer;
  v_count integer := 0;
begin
  if p_user is null then return 0; end if;
  for r in
    select b.user_challenge_id, b.book_id, b.title, b.chapter_base, b.chapters_counted, b.finish_counted, b.added_at,
           public.reading_counts_as(c.tag, c.unit) as counts, p.chapter, p.finished_at
    from public.challenge_books b
    join public.user_challenges uc on uc.id = b.user_challenge_id
    join public.challenges c on c.id = uc.challenge_id
    join public.reading_positions p on p.user_id = b.user_id and p.book_id = b.book_id
    where b.user_id = p_user and uc.status = 'active' and uc.verification_requested_at is null
  loop
    if r.counts = 'book' then
      if not r.finish_counted and r.finished_at is not null and r.finished_at >= r.added_at then
        insert into public.progress_logs (user_challenge_id, user_id, amount, note, logged_on, source)
        values (r.user_challenge_id, p_user, 1, left(r.title, 500), current_date, 'library');
        update public.challenge_books set finish_counted = true where user_challenge_id = r.user_challenge_id and book_id = r.book_id;
        v_count := v_count + 1;
      end if;
    elsif r.counts = 'chapter' then
      -- Being on chapter N means N chapters lie behind; a finished book adds its last one.
      v_new := greatest(r.chapter - r.chapter_base, 0)
               + case when r.finished_at is not null and r.finished_at >= r.added_at then 1 else 0 end
               - r.chapters_counted;
      if v_new > 0 then
        insert into public.progress_logs (user_challenge_id, user_id, amount, note, logged_on, source)
        values (r.user_challenge_id, p_user, v_new, left(r.title, 500), current_date, 'library');
        update public.challenge_books set chapters_counted = chapters_counted + v_new
        where user_challenge_id = r.user_challenge_id and book_id = r.book_id;
        v_count := v_count + 1;
      end if;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.sync_reading_challenges(uuid) from public, anon, authenticated;

-- Reading moves the challenge. Most saves of a place change nothing that counts, and most readers
-- have chosen no book: both are checked before any work is done.
create or replace function public.reading_position_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.chapter is distinct from old.chapter or new.finished_at is distinct from old.finished_at)
     and exists (select 1 from public.challenge_books b where b.user_id = new.user_id and b.book_id = new.book_id) then
    perform public.sync_reading_challenges(new.user_id);
  end if;
  return null;
end;
$$;
drop trigger if exists reading_positions_challenges on public.reading_positions;
create trigger reading_positions_challenges after insert or update on public.reading_positions
  for each row execute function public.reading_position_changed();

-- Chooses a book for one of the person's own running reading challenges.
create or replace function public.choose_challenge_book(
  p_user_challenge_id uuid, p_book text, p_title text, p_author text, p_cover text, p_source text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_book text := btrim(coalesce(p_book, ''));
  v_title text := btrim(coalesce(p_title, ''));
  v_author text := nullif(btrim(coalesce(p_author, '')), '');
  v_cover text := nullif(btrim(coalesce(p_cover, '')), '');
  v_counts text;
  v_chapter integer;
  v_finished timestamptz;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select public.reading_counts_as(c.tag, c.unit) into v_counts
  from public.user_challenges uc join public.challenges c on c.id = uc.challenge_id
  where uc.id = p_user_challenge_id and uc.user_id = uid and uc.status = 'active' and uc.verification_requested_at is null;
  if v_counts is null then
    raise exception 'books can be chosen on a running challenge measured in books or chapters' using errcode = 'P0001';
  end if;
  if p_source is null or p_source not in ('gutenberg', 'archive', 'openlibrary', 'wikisource', 'upload')
     or char_length(v_book) > 300 or v_book not like p_source || ':_%' then
    raise exception 'that is not a book from the library' using errcode = 'P0001';
  end if;
  if p_source = 'upload' then
    if v_book !~ '^upload:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.user_books ub where ub.user_id = uid and ub.id = substr(v_book, 8)::uuid) then
      raise exception 'that is not a book from the library' using errcode = 'P0001';
    end if;
    v_cover := null; -- the cover of a person's own book is a private picture behind a link that expires
  end if;
  if char_length(v_title) not between 1 and 300 or char_length(coalesce(v_author, '')) > 200 then
    raise exception 'a book needs a title of up to 300 characters' using errcode = 'P0001';
  end if;
  if v_cover is not null and (char_length(v_cover) > 500 or v_cover !~ '^https?://[^[:space:]]+$') then v_cover := null; end if;
  if exists (select 1 from public.challenge_books b where b.user_challenge_id = p_user_challenge_id and b.book_id = v_book) then return; end if;
  if (select count(*) from public.challenge_books b where b.user_challenge_id = p_user_challenge_id) >= 12 then
    raise exception 'a challenge holds up to 12 books; remove one to add another' using errcode = 'P0001';
  end if;
  select p.chapter, p.finished_at into v_chapter, v_finished
  from public.reading_positions p where p.user_id = uid and p.book_id = v_book;
  insert into public.challenge_books (user_challenge_id, user_id, book_id, title, author, cover, source, chapter_base)
  values (p_user_challenge_id, uid, v_book, v_title, v_author, v_cover, p_source,
          -- A book already read to the end starts over for this challenge only if it is read again; its chapters are behind it.
          coalesce(v_chapter, 0));
end;
$$;
revoke execute on function public.choose_challenge_book(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.choose_challenge_book(uuid, text, text, text, text, text) to authenticated;

-- Takes a book off a challenge. What was already counted stays: it was read.
create or replace function public.remove_challenge_book(p_user_challenge_id uuid, p_book text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.challenge_books b
  where b.user_challenge_id = p_user_challenge_id and b.user_id = uid and b.book_id = btrim(coalesce(p_book, ''));
end;
$$;
revoke execute on function public.remove_challenge_book(uuid, text) from public, anon;
grant execute on function public.remove_challenge_book(uuid, text) to authenticated;
