-- Align allowed media roles with the R2 upload API and CMS/CRM image workflows.
-- Existing asset rows and object URLs are not modified.
alter table public.crm_media_assets
  drop constraint if exists crm_media_assets_image_role_check;

alter table public.crm_media_assets
  add constraint crm_media_assets_image_role_check
  check (image_role = any (array[
    'hero','front','left','right','rear','detail','other',
    'banner','mobile-banner','blog-cover','factory','logo'
  ]::text[]));
