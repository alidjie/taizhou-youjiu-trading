-- YOUJIU product publication lifecycle foundation
alter table public.products
  add column if not exists publication_status text not null default 'draft',
  add column if not exists scheduled_publish_at timestamptz,
  add column if not exists scheduled_unpublish_at timestamptz;

alter table public.products
  add constraint products_publication_status_check
  check (publication_status in ('draft','scheduled','published','unpublished','publish_failed'))
  not valid;

create table if not exists public.product_publication_history (
  id uuid primary key default gen_random_uuid(),
  product_id text not null,
  action text not null check (action in ('publish','unpublish','schedule','reschedule','update','republish','publish_failed')),
  status text not null default 'success' check (status in ('success','failed','pending')),
  scheduled_for timestamptz,
  performed_by uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists product_publication_history_product_id_created_at_idx
  on public.product_publication_history(product_id, created_at desc);
create index if not exists products_scheduled_publish_at_idx
  on public.products(scheduled_publish_at)
  where publication_status='scheduled';

alter table public.product_publication_history enable row level security;

-- Access to publication history is limited to authenticated CMS administrators.
create policy "CMS admins read publication history"
on public.product_publication_history for select to authenticated
using (exists (select 1 from public.cms_admins a where a.user_id=auth.uid()));

create policy "CMS admins insert publication history"
on public.product_publication_history for insert to authenticated
with check (exists (select 1 from public.cms_admins a where a.user_id=auth.uid()));

alter table public.products validate constraint products_publication_status_check;
