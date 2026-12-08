-- YOUJIU Track Order + unified Commercial Invoice No.
-- Additive migration. Apply only after code review and a controlled deployment window.
begin;

alter table public.crm_orders
  add column if not exists commercial_invoice_no text;

-- Preserve an existing CI number; otherwise derive the established INV-<order_no> format.
update public.crm_orders o
set commercial_invoice_no = coalesce(
  nullif((
    select d.document_no
    from public.crm_trade_documents d
    where d.order_id = o.id and upper(d.document_type) = 'CI'
    order by d.created_at desc
    limit 1
  ), ''),
  'INV-' || o.order_no
)
where o.commercial_invoice_no is null or btrim(o.commercial_invoice_no) = '';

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
  initial_password_sent_at timestamptz,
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
    'login_locked','password_reset_requested','password_reset_completed','login_succeeded','initial_password_issued'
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


-- Keep a single canonical invoice number on the order. Existing values remain
-- editable by authorized CRM users; uniqueness is enforced case-insensitively.
create or replace function public.crm_set_order_commercial_invoice_no()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.commercial_invoice_no is null or btrim(new.commercial_invoice_no) = '' then
    new.commercial_invoice_no := 'INV-' || new.order_no;
  end if;
  new.commercial_invoice_no := upper(btrim(new.commercial_invoice_no));
  return new;
end;
$function$;

drop trigger if exists trg_crm_orders_commercial_invoice_no on public.crm_orders;
create trigger trg_crm_orders_commercial_invoice_no
before insert or update of order_no, commercial_invoice_no
on public.crm_orders
for each row execute function public.crm_set_order_commercial_invoice_no();

-- CI, PI and PL must all carry the exact same customer-facing invoice number.
create or replace function public.crm_sync_trade_document_invoice_no()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare v_invoice_no text;
begin
  if upper(new.document_type) in ('CI','PI','PL') then
    select o.commercial_invoice_no
      into v_invoice_no
      from public.crm_orders o
     where o.id = new.order_id;
    if v_invoice_no is null then
      raise exception 'Order Commercial Invoice No. is required before creating trade documents';
    end if;
    new.document_no := v_invoice_no;
    new.document_type := upper(new.document_type);
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_crm_trade_documents_invoice_no on public.crm_trade_documents;
create trigger trg_crm_trade_documents_invoice_no
before insert or update of order_id, document_type, document_no
on public.crm_trade_documents
for each row execute function public.crm_sync_trade_document_invoice_no();

-- Atomic failed-login counter. Only trusted server-side code may invoke it.
create or replace function public.crm_track_order_failed_login(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v_row public.crm_order_portal_credentials%rowtype;
begin
  select * into v_row
    from public.crm_order_portal_credentials
   where order_id = p_order_id
   for update;

  if not found then
    return jsonb_build_object('attempts', 0, 'locked', false, 'locked_until', null);
  end if;

  if v_row.locked_until is not null and v_row.locked_until > now() then
    return jsonb_build_object('attempts', 3, 'locked', true, 'locked_until', v_row.locked_until);
  end if;

  update public.crm_order_portal_credentials
     set failed_attempts = case when locked_until is not null and locked_until <= now() then 1 else least(failed_attempts + 1, 3) end,
         locked_until = case
           when (case when locked_until is not null and locked_until <= now() then 1 else least(failed_attempts + 1, 3) end) >= 3
             then now() + interval '30 minutes'
           else null
         end,
         updated_at = now()
   where order_id = p_order_id
   returning * into v_row;

  if v_row.failed_attempts = 3 and (v_row.locked_until is not null) then
    insert into public.crm_order_security_events(order_id, event_type, actor_type, details)
    values (p_order_id, 'login_locked', 'system',
      jsonb_build_object('lockout_minutes', 30, 'failed_attempts', 3));
  end if;

  return jsonb_build_object(
    'attempts', v_row.failed_attempts,
    'locked', v_row.locked_until is not null and v_row.locked_until > now(),
    'locked_until', v_row.locked_until
  );
end;
$function$;

revoke all on function public.crm_track_order_failed_login(uuid) from public, anon, authenticated;
grant execute on function public.crm_track_order_failed_login(uuid) to service_role;

commit;
