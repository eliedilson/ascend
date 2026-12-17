-- ASCEND: attachments on messages to ASCEND AI.
-- Run after 20270109000001_gemini_provider.sql.
--
-- A message to the coach can carry up to four attachments. What is kept with the message:
-- the name of each one and, for a document, the text that was read from it on the person's
-- device (so a follow-up question can still be answered). A picture itself is never kept:
-- it is sent to the AI provider for that one answer only. Private to the person like the
-- rest of the conversation, and deleted with it. Safe to run twice.

insert into public.migration_files (file, label, marker) values
  ('20270110000001_coach_attachments.sql', 'Attachments for ASCEND AI', 'public.ai_messages_attachments_idx')
on conflict (file) do nothing;

alter table public.ai_messages add column if not exists attachments jsonb
  check (attachments is null or (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) between 1 and 4 and octet_length(attachments::text) <= 200000));

create index if not exists ai_messages_attachments_idx on public.ai_messages (conversation_id) where attachments is not null;
