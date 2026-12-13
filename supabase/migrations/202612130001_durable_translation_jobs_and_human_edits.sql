-- Durable AI localization queue and protection for manually edited translations.
-- Apply through Supabase migrations before deploying the queue worker.

alter table public.site_translations
  add column if not exists is_human_edited boolean not null default false,
  add column if not exists human_edited_at timestamptz,
  add column if not exists translation_origin text not null default 'ai';

alter table public.site_translations
  drop constraint if exists site_translations_translation_origin_check;
alter table public.site_translations
  add constraint site_translations_translation_origin_check
  check (translation_origin in ('ai', 'human'));

-- Preserve every pre-existing translation during rollout; historical authorship cannot be
-- reliably inferred, so legacy rows are treated as protected from automatic replacement.
update public.site_translations
set is_human_edited = true,
    translation_origin = 'human',
    human_edited_at = coalesce(human_edited_at, updated_at, now())
where is_human_edited = false;

-- Permit all content types that the CRM batch translator can enqueue.
alter table public.site_translations
  drop constraint if exists site_translations_entity_type_check;
alter table public.site_translations
  add constraint site_translations_entity_type_check
  check (entity_type in ('site_content', 'product', 'category', 'blog', 'faq', 'blog_category'));

-- Only the six requested target languages are supported; English remains the source.
alter table public.site_translations
  drop constraint if exists site_translations_locale_check;
alter table public.site_translations
  add constraint site_translations_locale_check
  check (locale in ('fr', 'de', 'es', 'ar', 'ru', 'pt'));

create table if not exists public.crm_translation_jobs (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id),
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'completed_with_errors', 'failed', 'cancelled')),
  total_items integer not null default 0 check (total_items >= 0),
  completed_items integer not null default 0 check (completed_items >= 0),
  failed_items integer not null default 0 check (failed_items >= 0),
  skipped_items integer not null default 0 check (skipped_items >= 0),
  payload_version integer not null default 1,
  last_error text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_translation_job_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.crm_translation_jobs(id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  label text not null default '',
  locale text not null check (locale in ('fr', 'de', 'es', 'ar', 'ru', 'pt')),
  source_content jsonb not null,
  should_publish boolean not null default true,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'published', 'draft', 'skipped', 'retry', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 10),
  last_error text,
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, entity_type, entity_id, locale)
);

create index if not exists crm_translation_jobs_status_created_idx
  on public.crm_translation_jobs(status, created_at);
create index if not exists crm_translation_job_items_claim_idx
  on public.crm_translation_job_items(status, available_at, created_at);
create index if not exists crm_translation_job_items_job_status_idx
  on public.crm_translation_job_items(job_id, status);

alter table public.crm_translation_jobs enable row level security;
alter table public.crm_translation_job_items enable row level security;

-- Atomic claim: multiple worker invocations cannot claim the same item.
create or replace function public.claim_translation_job_item(p_job_id uuid default null)
returns setof public.crm_translation_job_items
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed_id uuid;
begin
  select id into claimed_id
  from public.crm_translation_job_items
  where (p_job_id is null or job_id = p_job_id)
    and status in ('queued', 'retry')
    and available_at <= now()
    and attempts < max_attempts
  order by created_at
  for update skip locked
  limit 1;

  if claimed_id is null then
    return;
  end if;

  return query
  update public.crm_translation_job_items
  set status = 'processing',
      attempts = attempts + 1,
      locked_at = now(),
      started_at = coalesce(started_at, now()),
      updated_at = now()
  where id = claimed_id
  returning *;
end;
$$;

revoke all on function public.claim_translation_job_item(uuid) from public, anon, authenticated;
grant execute on function public.claim_translation_job_item(uuid) to service_role;


-- Recompute durable job counters from item rows; called by each worker batch.
create or replace function public.refresh_translation_job_totals()
returns void
language sql
security invoker
set search_path = public
as $$
  with totals as (
    select
      job_id,
      count(*)::integer as total_items,
      count(*) filter (where status in ('published','draft','skipped','failed'))::integer as completed_items,
      count(*) filter (where status = 'failed')::integer as failed_items,
      count(*) filter (where status = 'skipped')::integer as skipped_items,
      count(*) filter (where status in ('queued','retry','processing'))::integer as pending_items
    from public.crm_translation_job_items
    group by job_id
  )
  update public.crm_translation_jobs j
  set total_items = t.total_items,
      completed_items = t.completed_items,
      failed_items = t.failed_items,
      skipped_items = t.skipped_items,
      status = case
        when t.pending_items > 0 then 'processing'
        when t.failed_items > 0 then 'completed_with_errors'
        else 'completed'
      end,
      started_at = coalesce(j.started_at, now()),
      finished_at = case when t.pending_items = 0 then now() else null end,
      updated_at = now()
  from totals t
  where j.id = t.job_id;
$$;

revoke all on function public.refresh_translation_job_totals() from public, anon, authenticated;
grant execute on function public.refresh_translation_job_totals() to service_role;
