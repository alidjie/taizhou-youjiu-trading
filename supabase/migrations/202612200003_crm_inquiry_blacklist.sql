-- YOUJIU inquiry spam classification, administrator-managed blacklist, and block audit.
alter table public.inquiries
  add column if not exists spam_category text not null default 'none'
    check (spam_category in ('none','advertising','fraud_risk','invalid_contact','duplicate','gibberish','other'));

create table if not exists public.crm_inquiry_blacklist (
  id uuid primary key default gen_random_uuid(),
  entry_type text not null check (entry_type in ('email','phone','domain')),
  normalized_value text not null,
  is_active boolean not null default true,
  is_permanent boolean not null default true,
  expires_at timestamptz,
  reason text not null,
  source_inquiry_id uuid references public.inquiries(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crm_inquiry_blacklist_value_nonempty check (length(normalized_value) between 3 and 320)
);
create unique index if not exists crm_inquiry_blacklist_active_unique
  on public.crm_inquiry_blacklist(entry_type, normalized_value) where is_active = true;
create index if not exists crm_inquiry_blacklist_lookup_idx
  on public.crm_inquiry_blacklist(entry_type, normalized_value, is_active);

create table if not exists public.crm_inquiry_spam_events (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid references public.inquiries(id) on delete set null,
  category text not null check (category in ('advertising','fraud_risk','invalid_contact','duplicate','gibberish','other')),
  decision text not null check (decision in ('ai_suggested','admin_confirmed','admin_cleared')),
  risk_score smallint not null default 0 check (risk_score between 0 and 100),
  reasons jsonb not null default '[]'::jsonb,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists crm_inquiry_spam_events_created_idx
  on public.crm_inquiry_spam_events(created_at desc);

create table if not exists public.crm_inquiry_block_events (
  id uuid primary key default gen_random_uuid(),
  entry_type text not null check (entry_type in ('email','phone','domain')),
  value_hash text not null,
  matched_blacklist_id uuid references public.crm_inquiry_blacklist(id) on delete set null,
  ip_hash text,
  blocked_at timestamptz not null default now()
);
create index if not exists crm_inquiry_block_events_created_idx
  on public.crm_inquiry_block_events(blocked_at desc);

alter table public.crm_inquiry_blacklist enable row level security;
alter table public.crm_inquiry_spam_events enable row level security;
alter table public.crm_inquiry_block_events enable row level security;

drop policy if exists "CRM admins manage inquiry blacklist" on public.crm_inquiry_blacklist;
create policy "CRM admins manage inquiry blacklist"
  on public.crm_inquiry_blacklist for all to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

drop policy if exists "CRM admins manage inquiry spam events" on public.crm_inquiry_spam_events;
create policy "CRM admins manage inquiry spam events"
  on public.crm_inquiry_spam_events for all to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

drop policy if exists "CRM admins read inquiry block events" on public.crm_inquiry_block_events;
create policy "CRM admins read inquiry block events"
  on public.crm_inquiry_block_events for select to authenticated
  using ((select private.crm_current_role()) = 'admin');

grant select, insert, update, delete on public.crm_inquiry_blacklist, public.crm_inquiry_spam_events to authenticated;
grant select on public.crm_inquiry_block_events to authenticated;
grant all on public.crm_inquiry_blacklist, public.crm_inquiry_spam_events, public.crm_inquiry_block_events to service_role;
