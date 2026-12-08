-- YOUJIU Track Order + unified Commercial Invoice No.
-- Additive migration. Apply only after code review and a controlled deployment window.
begin;

alter table public.crm_orders
  add column if not exists commercial_invoice_no text;

-- Preserve existing CI numbers where available; otherwise derive the established INV-<order_no> format.
update public.crm_orders o
set commercial_invoice_no = coalesce(
  nullif(ci.document_no, ''),
  'INV-' || o.order_no
)
from lateral (
  select d.document_no
  from public.crm_trade_documents d
  where d.order_id = o.id
    and upper(d.document_type) = 'CI'
  order by d.created_at desc
  limit 1
) ci
where o.commercial_invoice_no is null;

update public.crm_orders
set commercial_invoice_no = 'INV-' || order_no
where commercial_invoice_no is null or btrim(commercial_invoice_no) = '';

create unique index if not exists crm_orders_commercial_invoice_no_key
  on public.crm_orders (upper(commercial_invoice_no));

alter table public.crm_orders
  alter column commercial_invoice_no set not null;

comment on column public.crm_orders.commercial_invoice_no is
  'Canonical external order identifier. Shared by all trade documents and customer Track Order lookup.';

-- Align existing CI / PI / PL documents to the order-level canonical identifier.
update public.crm_trade_documents d
set document_no = o.commercial_invoice_no,
    updated_at = now()
from public.crm_orders o
where o.id = d.order_id
  and upper(d.document_type) in ('CI', 'PI', 'PL')
  and d.document_no is distinct from o.commercial_invoice_no;

create table if not exists public.crm_order_portal_credentials (
  order_id uuid primary key references public.crm_orders(id) on delete cascade,
  password_hash text not null,
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 3),
  locked_until timestamptz,
  password_changed_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_order_portal_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.crm_orders(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  requested_at timestamptz not null default now(),
  request_ip_hash text
);

create index if not exists crm_order_portal_reset_tokens_order_idx
  on public.crm_order_portal_reset_tokens(order_id, requested_at desc);

create table if not exists public.crm_order_security_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.crm_orders(id) on delete cascade,
  event_type text not null check (event_type in (
    'login_locked','password_reset_requested','password_reset_completed','login_succeeded'
  )),
  actor_type text not null default 'customer' check (actor_type in ('customer','system','admin')),
  details jsonb not null default '{}'::jsonb,
  notified_owner_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists crm_order_security_events_order_idx
  on public.crm_order_security_events(order_id, created_at desc);

-- These tables must be accessed only by trusted server-side code using the service role.
alter table public.crm_order_portal_credentials enable row level security;
alter table public.crm_order_portal_reset_tokens enable row level security;
alter table public.crm_order_security_events enable row level security;

revoke all on public.crm_order_portal_credentials from anon, authenticated;
revoke all on public.crm_order_portal_reset_tokens from anon, authenticated;
revoke all on public.crm_order_security_events from anon, authenticated;

commit;
