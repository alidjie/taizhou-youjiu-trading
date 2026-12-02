-- YOUJIU model-based media folders
-- One logical folder per product model; image files remain in the shared R2 bucket.
create table if not exists public.crm_media_folders (
  id uuid primary key default gen_random_uuid(),
  product_id text unique references public.products(id) on delete set null,
  folder_name text not null,
  model_code text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.crm_media_assets
  add column if not exists folder_id uuid references public.crm_media_folders(id) on delete set null,
  add column if not exists image_role text not null default 'other'
    check (image_role in ('hero','front','left','right','rear','detail','other')),
  add column if not exists sort_order integer not null default 0;

create index if not exists crm_media_assets_folder_sort_idx
  on public.crm_media_assets(folder_id, sort_order, created_at);

alter table public.crm_media_folders enable row level security;
drop policy if exists "media folders admin sales access" on public.crm_media_folders;
create policy "media folders admin sales access" on public.crm_media_folders
  for all to authenticated
  using (exists (
    select 1 from public.crm_user_profiles p
    where p.user_id = auth.uid() and p.is_active and p.role in ('admin','sales')
  ))
  with check (exists (
    select 1 from public.crm_user_profiles p
    where p.user_id = auth.uid() and p.is_active and p.role in ('admin','sales')
  ));

grant select, insert, update, delete on public.crm_media_folders to authenticated;

-- Backfill one folder for each existing product. Existing assets remain untouched
-- until an operator explicitly assigns them to a model folder.
insert into public.crm_media_folders(product_id, folder_name, model_code)
select p.id,
       coalesce(nullif(trim(p.model_code), ''), nullif(trim(p.name), ''), 'Unnamed model'),
       nullif(trim(p.model_code), '')
from public.products p
on conflict (product_id) do nothing;
