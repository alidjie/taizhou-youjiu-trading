-- YOUJIU CRM omnichannel communication foundation (Phase 1).
-- Provider credentials are intentionally NOT stored in these tables. Keep tokens/secrets in Vercel
-- environment variables or Supabase Vault and only expose them to server-side dispatch code.

create table if not exists public.crm_channel_accounts (
  channel text primary key check (channel = any (array['wecom','whatsapp','email'])),
  account_label text not null,
  account_identifier text,
  connection_status text not null default 'disconnected'
    check (connection_status = any (array['disconnected','pending','connected','manual','error'])),
  is_enabled boolean not null default false,
  is_default boolean not null default true,
  last_verified_at timestamptz,
  last_error text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.crm_channel_accounts(channel,account_label,connection_status,is_enabled,is_default,metadata)
values
 ('wecom','YOUJIU 企业微信','disconnected',false,true,'{"provider":"wecom","integration":"official_api"}'::jsonb),
 ('whatsapp','YOUJIU WhatsApp Business','disconnected',false,true,'{"provider":"meta_whatsapp_cloud_api","integration":"official_cloud_api"}'::jsonb),
 ('email','现有业务邮件账号','manual',false,true,'{"provider":"existing_email_client","mode":"manual_draft"}'::jsonb)
on conflict(channel) do nothing;

create table if not exists public.crm_message_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null,
  channel text not null check (channel = any (array['wecom','whatsapp','email'])),
  event_type text not null default 'manual',
  language text not null default 'en',
  display_name text not null,
  body_text text not null,
  provider_template_name text,
  approval_status text not null default 'draft'
    check (approval_status = any (array['draft','approved','disabled'])),
  is_active boolean not null default false,
  variables jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(channel,template_key,language)
);

create table if not exists public.crm_message_logs (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel = any (array['wecom','whatsapp','email'])),
  direction text not null default 'outbound' check (direction = any (array['inbound','outbound'])),
  customer_id uuid references public.crm_customers(id) on delete set null,
  prospect_lead_id uuid references public.ai_prospect_leads(id) on delete set null,
  order_id uuid references public.crm_orders(id) on delete set null,
  template_id uuid references public.crm_message_templates(id) on delete set null,
  recipient text not null,
  subject text,
  body_text text not null default '',
  status text not null default 'draft'
    check (status = any (array['draft','queued','sending','sent','delivered','read','failed','blocked'])),
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  provider_message_id text,
  error_code text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint crm_message_logs_one_recipient_target check (
    num_nonnulls(customer_id,prospect_lead_id,order_id) = 1
  )
);

create index if not exists crm_message_logs_customer_created_idx
  on public.crm_message_logs(customer_id,created_at desc);
create index if not exists crm_message_logs_prospect_created_idx
  on public.crm_message_logs(prospect_lead_id,created_at desc);
create index if not exists crm_message_logs_order_created_idx
  on public.crm_message_logs(order_id,created_at desc);
create index if not exists crm_message_logs_status_created_idx
  on public.crm_message_logs(status,created_at desc);

alter table public.crm_channel_accounts enable row level security;
alter table public.crm_message_templates enable row level security;
alter table public.crm_message_logs enable row level security;

drop policy if exists "CRM users can read channel account status" on public.crm_channel_accounts;
create policy "CRM users can read channel account status"
  on public.crm_channel_accounts for select to authenticated
  using ((select private.crm_current_role()) is not null);

drop policy if exists "CRM admins manage channel accounts" on public.crm_channel_accounts;
create policy "CRM admins manage channel accounts"
  on public.crm_channel_accounts for all to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

drop policy if exists "CRM users read approved message templates" on public.crm_message_templates;
create policy "CRM users read approved message templates"
  on public.crm_message_templates for select to authenticated
  using (
    (select private.crm_current_role()) = 'admin'
    or (approval_status = 'approved' and is_active = true)
  );

drop policy if exists "CRM admins manage message templates" on public.crm_message_templates;
create policy "CRM admins manage message templates"
  on public.crm_message_templates for all to authenticated
  using ((select private.crm_current_role()) = 'admin')
  with check ((select private.crm_current_role()) = 'admin');

drop policy if exists "CRM users read permitted message logs" on public.crm_message_logs;
create policy "CRM users read permitted message logs"
  on public.crm_message_logs for select to authenticated
  using (
    (select private.crm_current_role()) = 'admin'
    or created_by = (select auth.uid())
    or (
      customer_id is not null and exists (
        select 1 from public.crm_customers c
        where c.id = crm_message_logs.customer_id and c.owner_id = (select auth.uid())
      )
    )
    or (
      prospect_lead_id is not null and exists (
        select 1 from public.ai_prospect_leads p
        where p.id = crm_message_logs.prospect_lead_id
          and p.status = 'claimed'
          and p.verification_status = 'approved'
          and p.evidence_confidence in ('high','medium')
          and p.claimed_by = (select auth.uid())
          and (p.claim_expires_at is null or p.claim_expires_at > now())
      )
    )
  );

-- Only trusted server-side dispatch code may create/update message records. Authenticated clients
-- receive read-only access subject to RLS; no browser can mark a message as sent.
revoke all on public.crm_message_logs from anon, authenticated;
grant select on public.crm_message_logs to authenticated;
grant select on public.crm_channel_accounts, public.crm_message_templates to authenticated;
-- Channel connection state is changed only by trusted OAuth/webhook/server-side handlers.
revoke insert, update, delete on public.crm_channel_accounts from anon, authenticated;
grant insert, update, delete on public.crm_message_templates to authenticated;

comment on table public.crm_channel_accounts is 'Public connection metadata only. Never store provider access tokens, app secrets, private keys, or webhook secrets here.';
comment on table public.crm_message_logs is 'Append-oriented omnichannel audit log. Authenticated CRM users are read-only; trusted server dispatch owns writes.';
comment on table public.crm_message_templates is 'Admin-managed channel templates; WhatsApp provider templates require Meta approval before activation.';
