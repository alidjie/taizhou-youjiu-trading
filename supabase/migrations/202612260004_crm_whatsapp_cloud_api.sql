-- WhatsApp Cloud API integration: inbound inbox, webhook idempotency, and opt-in evidence.
-- Secrets remain in server environment variables; never store Meta tokens in public tables.

create table if not exists public.crm_whatsapp_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  event_type text not null,
  provider_message_id text,
  payload jsonb not null default '{}'::jsonb,
  processing_status text not null default 'received'
    check (processing_status = any (array['received','processed','ignored','failed'])),
  processing_error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists crm_whatsapp_webhook_events_received_idx
  on public.crm_whatsapp_webhook_events(received_at desc);

create table if not exists public.crm_whatsapp_inbox (
  id uuid primary key default gen_random_uuid(),
  provider_message_id text not null unique,
  phone_number_id text not null,
  display_phone_number text,
  wa_id text not null,
  customer_phone text not null,
  profile_name text,
  message_type text not null,
  body_text text not null default '',
  provider_timestamp timestamptz not null,
  delivery_status text not null default 'received'
    check (delivery_status = any (array['received','sent','delivered','read','failed'])),
  customer_id uuid references public.crm_customers(id) on delete set null,
  raw_message jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

create index if not exists crm_whatsapp_inbox_customer_received_idx
  on public.crm_whatsapp_inbox(customer_id,received_at desc);
create index if not exists crm_whatsapp_inbox_phone_received_idx
  on public.crm_whatsapp_inbox(customer_phone,received_at desc);

create table if not exists public.crm_channel_consents (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel = any (array['whatsapp'])),
  customer_id uuid references public.crm_customers(id) on delete cascade,
  prospect_lead_id uuid references public.ai_prospect_leads(id) on delete cascade,
  consent_status text not null check (consent_status = any (array['granted','revoked'])),
  evidence_source text not null,
  evidence_reference text,
  consent_text text,
  granted_at timestamptz,
  revoked_at timestamptz,
  captured_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint crm_channel_consents_one_target check (num_nonnulls(customer_id,prospect_lead_id) = 1)
);

create index if not exists crm_channel_consents_customer_idx
  on public.crm_channel_consents(customer_id,channel,created_at desc);
create index if not exists crm_channel_consents_prospect_idx
  on public.crm_channel_consents(prospect_lead_id,channel,created_at desc);

alter table public.crm_whatsapp_webhook_events enable row level security;
alter table public.crm_whatsapp_inbox enable row level security;
alter table public.crm_channel_consents enable row level security;

revoke all on public.crm_whatsapp_webhook_events, public.crm_whatsapp_inbox, public.crm_channel_consents from anon, authenticated;

comment on table public.crm_whatsapp_webhook_events is 'Idempotent Meta WhatsApp Cloud API webhook event ledger. Server-side service role only.';
comment on table public.crm_whatsapp_inbox is 'Inbound WhatsApp Cloud API messages, including unmatched contacts awaiting CRM assignment. Server-side service role only.';
comment on table public.crm_channel_consents is 'Evidence-backed WhatsApp opt-in/opt-out records. Sending requires current granted consent; server-side service role only.';

-- Inbound messages use an explicit received state in the shared audit log.
alter table public.crm_message_logs
  drop constraint if exists crm_message_logs_status_check;
alter table public.crm_message_logs
  add constraint crm_message_logs_status_check
  check (status = any (array['draft','queued','sending','sent','delivered','read','failed','blocked','received']));

create unique index if not exists crm_message_logs_provider_message_id_uidx
  on public.crm_message_logs(provider_message_id)
  where provider_message_id is not null;
