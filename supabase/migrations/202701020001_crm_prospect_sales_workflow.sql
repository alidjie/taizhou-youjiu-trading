-- AI prospect sales workflow: claim-linked analysis, product matching, reviewed drafts and follow-up tracking.
create table if not exists public.crm_prospect_workflows (
  id uuid primary key default gen_random_uuid(),
  prospect_lead_id uuid not null unique references public.ai_prospect_leads(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  stage text not null default 'claimed' check (stage in (
    'claimed','analyzing','draft_review','no_product_match','email_sent','replied',
    'product_recommendation','product_info_sent','inquiry','quoting','following_up',
    'paused','converted','closed'
  )),
  company_profile jsonb not null default '{}'::jsonb,
  buying_needs jsonb not null default '{}'::jsonb,
  product_matches jsonb not null default '[]'::jsonb,
  match_status text not null default 'not_run' check (match_status in ('not_run','matched','no_match','blocked')),
  draft_subject text,
  draft_body text,
  draft_language text not null default 'en',
  draft_type text check (draft_type in ('product_specific','company_introduction')),
  draft_status text not null default 'none' check (draft_status in ('none','draft','approved','sent','rejected')),
  next_action text,
  next_followup_at timestamptz,
  last_contacted_at timestamptz,
  last_replied_at timestamptz,
  last_ai_analysis_at timestamptz,
  ai_provider text,
  ai_error text,
  converted_customer_id uuid references public.crm_customers(id) on delete set null,
  closed_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_prospect_workflows_owner_stage_idx on public.crm_prospect_workflows(owner_id,stage,next_followup_at);
create index if not exists crm_prospect_workflows_followup_idx on public.crm_prospect_workflows(next_followup_at) where next_followup_at is not null;

create table if not exists public.crm_prospect_workflow_events (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.crm_prospect_workflows(id) on delete cascade,
  prospect_lead_id uuid not null references public.ai_prospect_leads(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  from_stage text,
  to_stage text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists crm_prospect_workflow_events_workflow_idx on public.crm_prospect_workflow_events(workflow_id,created_at desc);

alter table public.crm_prospect_workflows enable row level security;
alter table public.crm_prospect_workflow_events enable row level security;
drop policy if exists "CRM users read own prospect workflows" on public.crm_prospect_workflows;
create policy "CRM users read own prospect workflows" on public.crm_prospect_workflows for select to authenticated
using ((select private.crm_current_role())='admin' or owner_id=(select auth.uid()));
drop policy if exists "CRM users read own prospect workflow events" on public.crm_prospect_workflow_events;
create policy "CRM users read own prospect workflow events" on public.crm_prospect_workflow_events for select to authenticated
using ((select private.crm_current_role())='admin' or exists (
 select 1 from public.crm_prospect_workflows w where w.id=workflow_id and w.owner_id=(select auth.uid())
));
revoke all on public.crm_prospect_workflows,public.crm_prospect_workflow_events from anon,authenticated;
grant select on public.crm_prospect_workflows,public.crm_prospect_workflow_events to authenticated;
comment on table public.crm_prospect_workflows is 'Sales workflow for claimed AI prospects. AI output is a draft; external messages require explicit human approval.';

-- Inbound email replies and AI response drafts (Resend inbound webhook adapter).
create table if not exists public.crm_prospect_email_inbox (
 id uuid primary key default gen_random_uuid(),
 provider_message_id text not null unique,
 prospect_lead_id uuid not null references public.ai_prospect_leads(id) on delete cascade,
 workflow_id uuid not null references public.crm_prospect_workflows(id) on delete cascade,
 sender text not null,
 recipient text not null,
 subject text,
 body_text text not null default '',
 received_at timestamptz not null default now(),
 intent text,
 intent_confidence text,
 suggested_product_ids jsonb not null default '[]'::jsonb,
 reply_subject text,
 reply_body text,
 reply_status text not null default 'none' check(reply_status in ('none','draft','approved','sent','rejected')),
 raw_payload jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists crm_prospect_email_inbox_workflow_idx on public.crm_prospect_email_inbox(workflow_id,received_at desc);
alter table public.crm_prospect_email_inbox enable row level security;
revoke all on public.crm_prospect_email_inbox from anon,authenticated;
comment on table public.crm_prospect_email_inbox is 'Inbound B2B email replies linked to an actively claimed prospect; webhook/service-role only.';
