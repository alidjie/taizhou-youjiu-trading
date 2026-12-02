-- YOUJIU CRM image SEO metadata
-- Separate migration: the base media-library schema may already exist in live Supabase.
alter table public.crm_media_assets
  add column if not exists image_title text,
  add column if not exists caption text,
  add column if not exists description text,
  add column if not exists seo_keywords text[] not null default '{}',
  add column if not exists is_decorative boolean not null default false,
  add column if not exists focal_point_x numeric(5,2),
  add column if not exists focal_point_y numeric(5,2),
  add column if not exists seo_review_status text not null default 'needs_review'
    check (seo_review_status in ('needs_review','optimized','not_applicable')),
  add column if not exists seo_reviewed_at timestamptz,
  add column if not exists seo_reviewed_by uuid references auth.users(id) on delete set null;

alter table public.crm_media_assets
  drop constraint if exists crm_media_assets_focal_point_x_check,
  add constraint crm_media_assets_focal_point_x_check
    check (focal_point_x is null or (focal_point_x >= 0 and focal_point_x <= 100)),
  drop constraint if exists crm_media_assets_focal_point_y_check,
  add constraint crm_media_assets_focal_point_y_check
    check (focal_point_y is null or (focal_point_y >= 0 and focal_point_y <= 100));

create index if not exists crm_media_assets_seo_status_idx
  on public.crm_media_assets(seo_review_status, collection, created_at desc);
create index if not exists crm_media_assets_seo_keywords_idx
  on public.crm_media_assets using gin(seo_keywords);

comment on column public.crm_media_assets.alt_text is 'Accessible, descriptive alternative text; blank only for decorative images.';
comment on column public.crm_media_assets.image_title is 'Human-readable image title; not a substitute for alt text.';
comment on column public.crm_media_assets.seo_keywords is 'Editorial keyword hints; avoid keyword stuffing.';
comment on column public.crm_media_assets.is_decorative is 'When true, image is decorative and alt text should be empty.';
comment on column public.crm_media_assets.focal_point_x is 'Horizontal focal point as percentage from left, 0-100.';
comment on column public.crm_media_assets.focal_point_y is 'Vertical focal point as percentage from top, 0-100.';
