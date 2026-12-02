alter table public.crm_media_assets
  add column if not exists original_object_key text,
  add column if not exists original_file_size bigint,
  add column if not exists optimization_status text not null default 'optimized',
  add column if not exists optimization_quality integer,
  add column if not exists width integer,
  add column if not exists height integer;

create index if not exists crm_media_assets_original_object_key_idx
  on public.crm_media_assets(original_object_key)
  where original_object_key is not null;