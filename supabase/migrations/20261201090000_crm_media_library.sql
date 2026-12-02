-- YOUJIU CRM media library metadata and asset associations
create table if not exists public.crm_media_assets (
 id uuid primary key default gen_random_uuid(),
 object_key text not null unique,
 public_url text not null,
 original_name text not null,
 mime_type text not null default 'image/webp',
 file_size bigint not null default 0 check(file_size>=0),
 width integer, height integer,
 alt_text text,
 tags text[] not null default '{}',
 collection text not null check(collection in ('products','content','seo','ai-generated','misc')),
 source text not null default 'upload',
 uploaded_by uuid references auth.users(id) on delete set null,
 status text not null default 'active' check(status in ('active','archived')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.crm_media_asset_links (
 id uuid primary key default gen_random_uuid(),
 asset_id uuid not null references public.crm_media_assets(id) on delete restrict,
 link_type text not null check(link_type in ('product','blog','seo')),
 linked_record_id uuid not null,
 link_label text,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 unique(asset_id,link_type,linked_record_id)
);
create index if not exists crm_media_assets_collection_idx on public.crm_media_assets(collection,created_at desc);
create index if not exists crm_media_assets_tags_idx on public.crm_media_assets using gin(tags);
create index if not exists crm_media_asset_links_record_idx on public.crm_media_asset_links(link_type,linked_record_id);
alter table public.crm_media_assets enable row level security;
alter table public.crm_media_asset_links enable row level security;
drop policy if exists "media admin sales access" on public.crm_media_assets;
create policy "media admin sales access" on public.crm_media_assets for all to authenticated
using (exists(select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.is_active and p.role in ('admin','sales')))
with check (exists(select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.is_active and p.role in ('admin','sales')));
drop policy if exists "media links admin sales access" on public.crm_media_asset_links;
create policy "media links admin sales access" on public.crm_media_asset_links for all to authenticated
using (exists(select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.is_active and p.role in ('admin','sales')))
with check (exists(select 1 from public.crm_user_profiles p where p.user_id=auth.uid() and p.is_active and p.role in ('admin','sales')));
grant select,insert,update,delete on public.crm_media_assets to authenticated;
grant select,insert,update,delete on public.crm_media_asset_links to authenticated;
