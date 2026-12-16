-- YOUJIU social publishing foundation: public profile links, admin-only account metadata and review queue.
create table if not exists public.site_social_links (
  platform text primary key check (platform in ('facebook','instagram','linkedin')),
  url text,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.site_social_links(platform,url,enabled) values
 ('facebook',null,false),('instagram',null,false),('linkedin',null,false)
on conflict (platform) do nothing;

alter table public.site_social_links enable row level security;
drop policy if exists "Public can read enabled social links" on public.site_social_links;
create policy "Public can read enabled social links" on public.site_social_links
 for select to anon,authenticated using (enabled = true and url is not null);
drop policy if exists "CRM admins manage social links" on public.site_social_links;
create policy "CRM admins manage social links" on public.site_social_links
 for all to authenticated
 using (exists (select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.role='admin' and p.is_active=true))
 with check (exists (select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.role='admin' and p.is_active=true));
grant select on public.site_social_links to anon,authenticated;
grant insert,update,delete on public.site_social_links to authenticated;

create table if not exists public.crm_social_accounts (
 id uuid primary key default gen_random_uuid(),
 platform text not null unique check (platform in ('facebook','instagram','linkedin')),
 display_name text,
 external_account_id text,
 profile_url text,
 connection_status text not null default 'not_connected'
   check (connection_status in ('not_connected','pending','connected','needs_reauth','restricted')),
 granted_scopes text[] not null default '{}',
 token_secret_ref text,
 token_expires_at timestamptz,
 last_checked_at timestamptz,
 last_error text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.crm_social_accounts enable row level security;
drop policy if exists "CRM admins manage social accounts" on public.crm_social_accounts;
create policy "CRM admins manage social accounts" on public.crm_social_accounts
 for all to authenticated
 using (exists (select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.role='admin' and p.is_active=true))
 with check (exists (select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.role='admin' and p.is_active=true));
grant select,insert,update,delete on public.crm_social_accounts to authenticated;

create table if not exists public.crm_social_publications (
 id uuid primary key default gen_random_uuid(),
 platform text not null check (platform in ('facebook','instagram','linkedin')),
 source_type text not null check (source_type in ('blog','product','brand','industry')),
 source_id text,
 source_title text not null,
 source_url text,
 copy_text text not null default '',
 image_urls text[] not null default '{}',
 status text not null default 'draft'
   check (status in ('draft','pending_review','approved','scheduled','publishing','published','failed','cancelled')),
 scheduled_at timestamptz,
 approved_by uuid,
 approved_at timestamptz,
 published_at timestamptz,
 platform_post_id text,
 published_url text,
 attempt_count integer not null default 0,
 last_error text,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists crm_social_publications_queue_idx
 on public.crm_social_publications(status,scheduled_at);
create index if not exists crm_social_publications_source_idx
 on public.crm_social_publications(source_type,source_id,created_at desc);
alter table public.crm_social_publications enable row level security;
drop policy if exists "CRM admins manage social publications" on public.crm_social_publications;
create policy "CRM admins manage social publications" on public.crm_social_publications
 for all to authenticated
 using (exists (select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.role='admin' and p.is_active=true))
 with check (exists (select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.role='admin' and p.is_active=true));
grant select,insert,update,delete on public.crm_social_publications to authenticated;
