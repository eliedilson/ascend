-- ASCEND: lighter proof, part two. A voice note as proof.
-- Run after 20270119000001_light_proof.sql.
--
--   * A recording of up to a minute counts as proof, like a photo or a written reflection.
--   * It is private in the same way: the owner, and squad mates while a request is open.
--   * The recording is deleted 30 days after its challenge is closed. The proof row stays, so
--     the verified challenge still shows that a voice note was given.
--
-- Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270120000001_voice_proof.sql', 'Voice notes as proof', 'public.proofs_file_removed_idx')
on conflict (file) do update set marker = excluded.marker;

alter type public.proof_type add value if not exists 'voice';

-- The proofs bucket also takes short recordings.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg']
where id = 'proofs';

-- A file proof whose file was removed on purpose is still a proof.
alter table public.proofs add column if not exists file_removed_at timestamptz;
create index if not exists proofs_file_removed_idx on public.proofs (file_removed_at) where file_removed_at is not null;
alter table public.proofs drop constraint if exists proof_has_evidence;
alter table public.proofs add constraint proof_has_evidence check (
  case kind::text
    when 'reflection' then char_length(btrim(coalesce(body, ''))) >= 50
    when 'book_summary' then char_length(btrim(coalesce(body, ''))) >= 100 and cardinality(lessons) = 3
    when 'quiz' then char_length(btrim(coalesce(body, ''))) >= 100 and cardinality(lessons) = 3
    when 'link' then link_url is not null
    else file_path is not null or file_removed_at is not null
  end
);

-- Recordings whose challenge was closed more than 30 days ago. For the scheduled job only.
create or replace function public.expired_voice_proofs(p_limit integer default 200)
returns table (id uuid, file_path text) language sql stable security definer set search_path = '' as $$
  select p.id, p.file_path
  from public.proofs p
  join public.user_challenges uc on uc.id = p.user_challenge_id
  where p.kind::text = 'voice' and p.file_path is not null
    and uc.status in ('completed', 'failed', 'abandoned')
    and coalesce(uc.completed_at, uc.updated_at) < now() - interval '30 days'
  order by p.created_at
  limit greatest(1, least(coalesce(p_limit, 200), 1000));
$$;

-- Called once the files are gone from storage.
create or replace function public.mark_voice_proofs_removed(p_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update public.proofs set file_path = null, file_removed_at = now()
  where id = any(p_ids) and kind::text = 'voice' and file_path is not null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.expired_voice_proofs(integer), public.mark_voice_proofs_removed(uuid[]) from public, anon, authenticated;
grant execute on function public.expired_voice_proofs(integer), public.mark_voice_proofs_removed(uuid[]) to service_role;
