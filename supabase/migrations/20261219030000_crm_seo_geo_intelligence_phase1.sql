-- SEO & GEO Intelligence Phase 1: provider-neutral search, indexing and AI visibility storage.
-- OAuth/API secrets are deliberately NOT stored in these tables.
create table if not exists public.crm_seo_integrations (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('google_search_console','bing_webmaster','google_analytics','yandex_webmaster')),
  property_url text,
  property_id text,
  connection_status text not null default 'not_connected' check (connection_status in ('not_connected','connected','needs_authorization','error','paused')),
  last_synced_at timestamptz,
  last_sync_status text check (last_sync_status in ('success','partial','error')),
  last_error text,
  settings jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider, property_url, property_id)
);

create table if not exists public.crm_seo_sync_logs (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  sync_type text not null,
  status text not null check (status in ('running','success','partial','error','skipped')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  rows_read integer not null default 0 check (rows_read >= 0),
  rows_written integer not null default 0 check (rows_written >= 0),
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_seo_search_performance (
  id bigint generated always as identity primary key,
  provider text not null check (provider in ('google_search_console','bing_webmaster','yandex_webmaster')),
  property_url text not null,
  data_date date not null,
  query text,
  page_url text,
  country text,
  device text,
  clicks bigint not null default 0 check (clicks >= 0),
  impressions bigint not null default 0 check (impressions >= 0),
  ctr numeric(10,6),
  average_position numeric(10,3),
  source_row_hash text not null unique,
  fetched_at timestamptz not null default now(),
  raw_dimensions jsonb not null default '{}'::jsonb
);
create index if not exists crm_seo_perf_date_provider_idx on public.crm_seo_search_performance(provider, data_date desc);
create index if not exists crm_seo_perf_query_idx on public.crm_seo_search_performance(query) where query is not null;
create index if not exists crm_seo_perf_page_idx on public.crm_seo_search_performance(page_url) where page_url is not null;

create table if not exists public.crm_seo_url_index_status (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('google_search_console','bing_webmaster','yandex_webmaster')),
  property_url text not null,
  inspected_url text not null,
  index_status text not null default 'unknown',
  verdict text,
  coverage_state text,
  last_crawl_at timestamptz,
  referring_urls jsonb not null default '[]'::jsonb,
  checked_at timestamptz not null default now(),
  raw_result jsonb not null default '{}'::jsonb,
  unique(provider, inspected_url)
);
create index if not exists crm_seo_index_checked_idx on public.crm_seo_url_index_status(provider, checked_at desc);

create table if not exists public.crm_seo_keyword_targets (
  id uuid primary key default gen_random_uuid(),
  keyword text not null,
  locale text not null default 'en',
  target_market text not null default 'Global',
  intent text,
  target_url text,
  product_category text,
  priority text not null default 'medium' check (priority in ('high','medium','low')),
  is_active boolean not null default true,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(keyword, locale, target_market)
);
create index if not exists crm_seo_keyword_active_idx on public.crm_seo_keyword_targets(is_active, priority);

create table if not exists public.crm_geo_prompt_library (
  id uuid primary key default gen_random_uuid(),
  prompt text not null,
  platform text not null check (platform in ('chatgpt','gemini','perplexity','google_ai_overview','bing_copilot','other')),
  locale text not null default 'en',
  target_market text not null default 'Global',
  topic text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_geo_prompt_active_idx on public.crm_geo_prompt_library(platform, is_active);

create table if not exists public.crm_geo_visibility_checks (
  id uuid primary key default gen_random_uuid(),
  prompt_id uuid references public.crm_geo_prompt_library(id) on delete set null,
  platform text not null check (platform in ('chatgpt','gemini','perplexity','google_ai_overview','bing_copilot','other')),
  prompt text not null,
  locale text not null default 'en',
  target_market text not null default 'Global',
  monitoring_method text not null default 'manual_sample' check (monitoring_method in ('manual_sample','provider_api','approved_external_monitor')),
  brand_mentioned boolean not null default false,
  domain_cited boolean not null default false,
  cited_urls jsonb not null default '[]'::jsonb,
  competitor_names jsonb not null default '[]'::jsonb,
  response_excerpt text,
  evidence_url text,
  checked_at timestamptz not null default now(),
  checked_by uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists crm_geo_visibility_platform_date_idx on public.crm_geo_visibility_checks(platform, checked_at desc);

create table if not exists public.crm_seo_optimization_tasks (
  id uuid primary key default gen_random_uuid(),
  task_type text not null check (task_type in ('technical_seo','keyword','product_page','blog','faq','geo_visibility','conversion')),
  priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
  status text not null default 'open' check (status in ('open','in_progress','review','completed','dismissed')),
  page_url text,
  title text not null,
  issue_description text,
  recommendation text,
  evidence jsonb not null default '{}'::jsonb,
  assigned_to uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  due_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_seo_tasks_status_priority_idx on public.crm_seo_optimization_tasks(status, priority, created_at desc);

-- Admin-only access for the SEO/GEO control center.
do $$
declare t text;
begin
  foreach t in array array[
    'crm_seo_integrations','crm_seo_sync_logs','crm_seo_search_performance',
    'crm_seo_url_index_status','crm_seo_keyword_targets','crm_geo_prompt_library',
    'crm_geo_visibility_checks','crm_seo_optimization_tasks'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (coalesce(private.crm_current_role(), '''') = ''admin'') with check (coalesce(private.crm_current_role(), '''') = ''admin'')',
      t || '_admin_all', t
    );
  end loop;
end $$;
grant usage, select on sequence public.crm_seo_search_performance_id_seq to authenticated;


-- Allow active CRM administrators to read first-party site analytics from this control center.
-- Preserve access for legacy CMS administrators.
drop policy if exists "CMS admins can read website analytics" on public.site_analytics_events;
drop policy if exists "CRM admins can read website analytics" on public.site_analytics_events;
create policy "CRM admins can read website analytics"
on public.site_analytics_events for select to authenticated
using (public.is_cms_admin() or coalesce(private.crm_current_role(), '') = 'admin');
