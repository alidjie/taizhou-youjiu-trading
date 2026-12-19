-- Persist daily GA4 landing-page metrics separately from Search Console query data.
create table if not exists public.crm_seo_ga4_daily (
  id uuid primary key default gen_random_uuid(),
  property_id text not null,
  data_date date not null,
  landing_page text not null default '(not set)',
  sessions bigint not null default 0 check (sessions >= 0),
  total_users bigint not null default 0 check (total_users >= 0),
  page_views bigint not null default 0 check (page_views >= 0),
  conversions numeric(18,4) not null default 0 check (conversions >= 0),
  fetched_at timestamptz not null default now(),
  raw_metrics jsonb not null default '{}'::jsonb,
  unique(property_id, data_date, landing_page)
);
create index if not exists crm_seo_ga4_daily_date_idx on public.crm_seo_ga4_daily(property_id, data_date desc);
alter table public.crm_seo_ga4_daily enable row level security;
revoke all on public.crm_seo_ga4_daily from anon, authenticated;
grant select, insert, update, delete on public.crm_seo_ga4_daily to authenticated;
drop policy if exists crm_seo_ga4_daily_admin_all on public.crm_seo_ga4_daily;
create policy crm_seo_ga4_daily_admin_all on public.crm_seo_ga4_daily for all to authenticated
using (coalesce(private.crm_current_role(), '') = 'admin')
with check (coalesce(private.crm_current_role(), '') = 'admin');
