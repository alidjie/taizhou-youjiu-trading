-- YOUJIU CRM inquiry AI knowledge base and controlled auto-reply.
alter table public.inquiries
  add column if not exists ai_reply_status text not null default 'not_started'
    check (ai_reply_status in ('not_started','drafted','sent','skipped','failed','needs_human')),
  add column if not exists ai_reply_subject text,
  add column if not exists ai_reply_body text,
  add column if not exists ai_reply_sent_at timestamptz,
  add column if not exists ai_reply_error text;

create table if not exists public.crm_inquiry_ai_knowledge (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  category text not null default 'general',
  product_categories text[] not null default '{}',
  keywords text[] not null default '{}',
  locale text not null default 'en',
  source_type text not null default 'manual' check (source_type in ('manual','faq','product','policy')),
  source_ref text,
  status text not null default 'draft' check (status in ('draft','approved','archived')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_inquiry_ai_knowledge_status_idx
  on public.crm_inquiry_ai_knowledge(status, category, updated_at desc);
create index if not exists crm_inquiry_ai_knowledge_products_idx
  on public.crm_inquiry_ai_knowledge using gin(product_categories);
create index if not exists crm_inquiry_ai_knowledge_keywords_idx
  on public.crm_inquiry_ai_knowledge using gin(keywords);

create table if not exists public.crm_inquiry_ai_settings (
  id boolean primary key default true check (id),
  auto_reply_enabled boolean not null default false,
  min_confidence smallint not null default 75 check (min_confidence between 50 and 100),
  acknowledgement_enabled boolean not null default true,
  allowed_locales text[] not null default array['en']::text[],
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.crm_inquiry_ai_settings(id) values (true) on conflict (id) do nothing;

alter table public.crm_inquiry_ai_knowledge enable row level security;
alter table public.crm_inquiry_ai_settings enable row level security;

drop policy if exists "CRM admins manage inquiry AI knowledge" on public.crm_inquiry_ai_knowledge;
create policy "CRM admins manage inquiry AI knowledge"
  on public.crm_inquiry_ai_knowledge for all to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

drop policy if exists "CRM admins manage inquiry AI settings" on public.crm_inquiry_ai_settings;
create policy "CRM admins manage inquiry AI settings"
  on public.crm_inquiry_ai_settings for all to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

grant select, insert, update, delete on public.crm_inquiry_ai_knowledge to authenticated;
grant select, insert, update, delete on public.crm_inquiry_ai_settings to authenticated;
grant all on public.crm_inquiry_ai_knowledge, public.crm_inquiry_ai_settings to service_role;

create index if not exists inquiries_ai_reply_status_created_idx
  on public.inquiries(ai_reply_status, created_at desc);
