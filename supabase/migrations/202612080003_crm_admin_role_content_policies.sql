-- Move legacy CMS-only RLS checks onto the active CRM administrator role.
-- The cms_admins table is intentionally retained for rollback and audit history.
-- The public helper is kept for compatibility with existing policies and storage rules.
create or replace function public.is_cms_admin()
returns boolean
language sql
stable
set search_path = ''
as $function$
  select coalesce((select private.crm_current_role()) = 'admin', false)
$function$;

-- CRM media assets already have a separate policy for active admin/sales users.
-- Remove only the legacy cms_admins membership policy.
drop policy if exists "cms admins media asset access" on public.crm_media_assets;

-- Media folders are managed by CRM administrators.
drop policy if exists "cms admins media folder access" on public.crm_media_folders;
-- Remove the older permissive admin/sales policy as well; PostgreSQL combines
-- permissive policies with OR, which would otherwise leave sales with folder writes.
drop policy if exists "media folders admin sales access" on public.crm_media_folders;
create policy "CRM admins manage media folders"
  on public.crm_media_folders
  for all
  to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

-- Product website content workflow and review history.
drop policy if exists "cms admins review log access" on public.product_content_review_log;
create policy "CRM admins review log access"
  on public.product_content_review_log
  for all
  to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

drop policy if exists "cms admins workflow access" on public.product_content_workflow;
create policy "CRM admins workflow access"
  on public.product_content_workflow
  for all
  to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

drop policy if exists "CMS admins insert publication history" on public.product_publication_history;
drop policy if exists "CMS admins read publication history" on public.product_publication_history;
create policy "CRM admins manage publication history"
  on public.product_publication_history
  for all
  to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

drop policy if exists "cms admins publish error access" on public.product_publish_errors;
drop policy if exists "publish_errors_admin_insert" on public.product_publish_errors;
drop policy if exists "publish_errors_admin_select" on public.product_publish_errors;
create policy "CRM admins manage publish errors"
  on public.product_publish_errors
  for all
  to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

-- Translations previously checked cms_admins directly rather than the shared helper.
drop policy if exists "CMS admins delete translations" on public.site_translations;
drop policy if exists "CMS admins insert translations" on public.site_translations;
drop policy if exists "CMS admins update translations" on public.site_translations;
drop policy if exists "Read published translations or own CMS drafts" on public.site_translations;
create policy "CRM admins manage translations"
  on public.site_translations
  for all
  to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');
create policy "Public can read published translations"
  on public.site_translations
  for select
  to anon, authenticated
  using (status = 'published');
