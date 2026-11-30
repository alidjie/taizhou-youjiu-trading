-- Product AI review workflow. Tables already applied to live project during implementation.
create table if not exists public.product_content_workflow (
 product_id text primary key references public.products(id) on delete cascade,
 status text not null default 'generated' check(status in ('generated','reviewing','needs_revision','approved','published')),
 score_total integer not null default 0 check(score_total between 0 and 100),
 score_breakdown jsonb not null default '{}'::jsonb,
 risk_flags jsonb not null default '[]'::jsonb,
 keyword_targets text[] not null default '{}',
 content_snapshot jsonb not null default '{}'::jsonb,
 approved_snapshot jsonb,
 approved_by uuid,
 approved_at timestamptz,
 published_snapshot_hash text,
 published_at timestamptz,
 updated_by uuid,
 updated_at timestamptz not null default now()
);
create table if not exists public.product_content_review_log (
 id uuid primary key default gen_random_uuid(),
 product_id text not null references public.products(id) on delete cascade,
 action text not null,
 from_status text,
 to_status text,
 actor_id uuid,
 score_total integer,
 score_breakdown jsonb not null default '{}'::jsonb,
 risk_flags jsonb not null default '[]'::jsonb,
 content_snapshot jsonb not null default '{}'::jsonb,
 notes text,
 created_at timestamptz not null default now()
);
alter table public.product_content_workflow enable row level security;
alter table public.product_content_review_log enable row level security;
create policy "cms admins workflow access" on public.product_content_workflow for all to authenticated using (exists(select 1 from public.cms_admins a where a.user_id=auth.uid())) with check (exists(select 1 from public.cms_admins a where a.user_id=auth.uid()));
create policy "cms admins review log access" on public.product_content_review_log for all to authenticated using (exists(select 1 from public.cms_admins a where a.user_id=auth.uid())) with check (exists(select 1 from public.cms_admins a where a.user_id=auth.uid()));
grant select,insert,update,delete on public.product_content_workflow, public.product_content_review_log to authenticated;
