-- CRM website inquiry inbox, assignment, and AI anti-spam review fields.
alter table public.inquiries
  add column if not exists assigned_to uuid references auth.users(id) on delete set null,
  add column if not exists ai_review_status text not null default 'pending'
    check (ai_review_status in ('pending','clean','suspicious','blocked','error')),
  add column if not exists ai_risk_score smallint not null default 0
    check (ai_risk_score between 0 and 100),
  add column if not exists ai_risk_reasons jsonb not null default '[]'::jsonb,
  add column if not exists is_spam boolean not null default false,
  add column if not exists reviewed_at timestamptz,
  add column if not exists ip_hash text,
  add column if not exists user_agent text;

create index if not exists inquiries_assigned_created_idx
  on public.inquiries (assigned_to, created_at desc);
create index if not exists inquiries_ai_review_status_idx
  on public.inquiries (ai_review_status, created_at desc);
create index if not exists inquiries_spam_created_idx
  on public.inquiries (is_spam, created_at desc);

-- Replace the legacy CMS-only policy with explicit CRM role policies.
drop policy if exists "CMS admins manage inquiries" on public.inquiries;
drop policy if exists "CRM admins manage inquiries" on public.inquiries;
drop policy if exists "CRM sales read assigned inquiries" on public.inquiries;
drop policy if exists "CRM sales update assigned inquiries" on public.inquiries;

create policy "CRM admins manage inquiries"
  on public.inquiries for all to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

create policy "CRM sales read assigned inquiries"
  on public.inquiries for select to authenticated
  using (
    (select private.crm_current_role()) = 'sales'
    and assigned_to = (select auth.uid())
  );

create policy "CRM sales update assigned inquiries"
  on public.inquiries for update to authenticated
  using (
    (select private.crm_current_role()) = 'sales'
    and assigned_to = (select auth.uid())
  )
  with check (
    (select private.crm_current_role()) = 'sales'
    and assigned_to = (select auth.uid())
  );

comment on column public.inquiries.assigned_to is 'CRM sales owner assigned by an administrator.';
comment on column public.inquiries.ai_review_status is 'Server-side AI and heuristic anti-spam review status; never treated as proof of identity.';
comment on column public.inquiries.ai_risk_score is 'Anti-spam risk score from 0 to 100.';
comment on column public.inquiries.ip_hash is 'One-way hash used for abuse-rate analysis; raw IP is not stored.';
