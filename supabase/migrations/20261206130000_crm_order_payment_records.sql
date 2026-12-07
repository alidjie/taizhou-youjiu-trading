-- Order payment receipts and verification workflow.
-- Apply only after review and in a controlled database migration window.

create table if not exists public.crm_order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.crm_orders(id) on delete restrict,
  stage text not null check (stage in ('deposit','balance','other')),
  currency text not null check (currency in ('USD','CNY')),
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('tt','lc','bank_transfer','cash','other')),
  payment_reference text,
  payment_date date not null default current_date,
  proof_url text,
  status text not null default 'pending' check (status in ('pending','received','rejected','reversed')),
  notes text,
  verification_note text,
  created_by uuid not null references auth.users(id) on delete restrict,
  verified_by uuid references auth.users(id) on delete restrict,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crm_order_payments_proof_https check (proof_url is null or proof_url ~ '^https://')
);

create table if not exists public.crm_order_payment_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.crm_order_payments(id) on delete restrict,
  order_id uuid not null references public.crm_orders(id) on delete restrict,
  event_type text not null check (event_type in ('submitted','received','rejected','reversed')),
  previous_status text,
  new_status text not null check (new_status in ('pending','received','rejected','reversed')),
  actor_id uuid references auth.users(id) on delete restrict,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists crm_order_payment_events_payment_created_idx
  on public.crm_order_payment_events(payment_id, created_at desc);
create index if not exists crm_order_payment_events_order_created_idx
  on public.crm_order_payment_events(order_id, created_at desc);

create index if not exists crm_order_payments_order_created_idx
  on public.crm_order_payments(order_id, created_at desc);
create index if not exists crm_order_payments_order_status_idx
  on public.crm_order_payments(order_id, status, currency);

alter table public.crm_order_payments enable row level security;
alter table public.crm_order_payment_events enable row level security;

drop policy if exists crm_order_payment_events_read on public.crm_order_payment_events;
create policy crm_order_payment_events_read on public.crm_order_payment_events
for select to authenticated
using (
  exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payment_events.order_id
      and (
        (select private.crm_current_role()) = 'admin'
        or (o.owner_id = (select auth.uid()) and (select private.crm_current_role()) = 'sales')
      )
  )
);

drop policy if exists crm_order_payments_read on public.crm_order_payments;
create policy crm_order_payments_read on public.crm_order_payments
for select to authenticated
using (
  exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payments.order_id
      and (
        (select private.crm_current_role()) = 'admin'
        or (o.owner_id = (select auth.uid()) and (select private.crm_current_role()) = 'sales')
      )
  )
);

drop policy if exists crm_order_payments_insert on public.crm_order_payments;
create policy crm_order_payments_insert on public.crm_order_payments
for insert to authenticated
with check (
  created_by = (select auth.uid())
  and status = 'pending'
  and verified_by is null
  and verified_at is null
  and exists (
    select 1 from public.crm_orders o
    where o.id = crm_order_payments.order_id
      and (
        (select private.crm_current_role()) = 'admin'
        or (o.owner_id = (select auth.uid()) and (select private.crm_current_role()) = 'sales')
      )
  )
);

drop policy if exists crm_order_payments_update on public.crm_order_payments;

revoke all on public.crm_order_payments from public, anon;
grant select, insert on public.crm_order_payments to authenticated;

revoke all on public.crm_order_payment_events from public, anon, authenticated;
grant select on public.crm_order_payment_events to authenticated;

-- The trigger writes immutable audit events for payment submission and every status transition.
-- Its function is not exposed through the Data API.
create or replace function private.crm_log_order_payment_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_type text;
  v_previous_status text;
begin
  if tg_op = 'INSERT' then
    v_event_type := 'submitted';
    v_previous_status := null;
  else
    if new.status is not distinct from old.status then
      return new;
    end if;
    v_event_type := new.status;
    v_previous_status := old.status;
  end if;

  insert into public.crm_order_payment_events(
    payment_id, order_id, event_type, previous_status, new_status, actor_id, note
  )
  values (
    new.id,
    new.order_id,
    v_event_type,
    v_previous_status,
    new.status,
    (select auth.uid()),
    coalesce(nullif(trim(new.verification_note), ''), nullif(trim(new.notes), ''))
  );

  return new;
end;
$function$;

revoke all on function private.crm_log_order_payment_event() from public, anon, authenticated;

drop trigger if exists crm_order_payment_event_audit on public.crm_order_payments;
create trigger crm_order_payment_event_audit
after insert or update of status on public.crm_order_payments
for each row execute function private.crm_log_order_payment_event();

create or replace function public.crm_record_order_payment(
  p_order_id uuid,
  p_stage text,
  p_currency text,
  p_amount numeric,
  p_payment_method text,
  p_payment_date date default current_date,
  p_payment_reference text default null,
  p_proof_url text default null,
  p_notes text default null
)
returns uuid
language plpgsql
set search_path = ''
as $function$
declare
  v_id uuid;
  v_role text := coalesce((select private.crm_current_role()), '');
begin
  if (select auth.uid()) is null or v_role not in ('admin','sales') then
    raise exception 'Not authorized to record order payments';
  end if;
  if p_stage not in ('deposit','balance','other') then
    raise exception 'Invalid payment stage';
  end if;
  if p_currency not in ('USD','CNY') then
    raise exception 'Currency must be USD or CNY';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;
  if p_payment_method not in ('tt','lc','bank_transfer','cash','other') then
    raise exception 'Invalid payment method';
  end if;
  if p_proof_url is not null and p_proof_url !~ '^https://' then
    raise exception 'Payment proof must use an HTTPS URL';
  end if;

  insert into public.crm_order_payments(
    order_id,stage,currency,amount,payment_method,payment_date,
    payment_reference,proof_url,notes,created_by,status
  ) values (
    p_order_id,p_stage,p_currency,round(p_amount,2),p_payment_method,
    coalesce(p_payment_date,current_date),nullif(trim(p_payment_reference),''),
    nullif(trim(p_proof_url),''),nullif(trim(p_notes),''),(select auth.uid()),'pending'
  )
  returning id into v_id;

  return v_id;
end;
$function$;

create or replace function public.crm_review_order_payment(
  p_payment_id uuid,
  p_decision text,
  p_verification_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.crm_order_payments%rowtype;
  v_order public.crm_orders%rowtype;
  v_paid numeric(14,2);
  v_total numeric(14,2);
begin
  if (select auth.uid()) is null or coalesce((select private.crm_current_role()), '') <> 'admin' then
    raise exception 'Only administrators can verify or reverse order payments';
  end if;
  if p_decision not in ('received','rejected','reversed') then
    raise exception 'Invalid payment decision';
  end if;
  if p_decision = 'reversed' and nullif(trim(p_verification_note),'') is null then
    raise exception 'A reason is required when reversing a payment';
  end if;

  select * into v_payment
  from public.crm_order_payments
  where id = p_payment_id
  for update;
  if not found then raise exception 'Payment record not found'; end if;
  if v_payment.status <> 'pending' and not (v_payment.status = 'received' and p_decision = 'reversed') then
    raise exception 'Only pending payments can be reviewed, and only received payments can be reversed';
  end if;

  select * into v_order from public.crm_orders where id = v_payment.order_id for update;
  if not found then raise exception 'Related order not found'; end if;

  if p_decision = 'received' then
    select coalesce(sum(amount),0) into v_paid
    from public.crm_order_payments
    where order_id = v_payment.order_id
      and currency = v_payment.currency
      and status = 'received'
      and id <> v_payment.id;
    v_total := case when v_payment.currency = 'USD' then v_order.total_usd else v_order.total_cny end;
    if v_paid + v_payment.amount > v_total then
      raise exception 'Verified payments cannot exceed the order total for this currency';
    end if;
  end if;

  update public.crm_order_payments
  set status = p_decision,
      verification_note = nullif(trim(p_verification_note),''),
      verified_by = (select auth.uid()),
      verified_at = now(),
      updated_at = now()
  where id = p_payment_id;

  return p_payment_id;
end;
$function$;

revoke all on function public.crm_record_order_payment(uuid,text,text,numeric,text,date,text,text,text) from public, anon;
revoke all on function public.crm_review_order_payment(uuid,text,text) from public, anon;
grant execute on function public.crm_record_order_payment(uuid,text,text,numeric,text,date,text,text,text) to authenticated;
grant execute on function public.crm_review_order_payment(uuid,text,text) to authenticated;
