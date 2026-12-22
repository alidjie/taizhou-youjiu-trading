-- Extend the existing inquiry knowledge source types for AI-ingested files.
alter table public.crm_inquiry_ai_knowledge
  drop constraint if exists crm_inquiry_ai_knowledge_source_type_check;

alter table public.crm_inquiry_ai_knowledge
  add constraint crm_inquiry_ai_knowledge_source_type_check
  check (source_type = any (array['manual','faq','product','policy','document','image']::text[]));

alter table public.crm_inquiry_ai_knowledge
  add column if not exists source_evidence text,
  add column if not exists extraction_confidence smallint;

alter table public.crm_inquiry_ai_knowledge
  drop constraint if exists crm_inquiry_ai_knowledge_extraction_confidence_check;

alter table public.crm_inquiry_ai_knowledge
  add constraint crm_inquiry_ai_knowledge_extraction_confidence_check
  check (extraction_confidence is null or (extraction_confidence >= 0 and extraction_confidence <= 100));

comment on column public.crm_inquiry_ai_knowledge.source_evidence is
  'Short excerpt or table row supporting an AI-extracted knowledge draft.';
comment on column public.crm_inquiry_ai_knowledge.extraction_confidence is
  'Model-estimated extraction confidence; informational only and never auto-approves knowledge.';
